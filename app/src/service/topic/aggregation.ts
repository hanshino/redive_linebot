// Write side of the chat word cloud (docs/plans/2026-06-22-topic-heat-keywords-concept.md):
// drains the queue bin/EventDequeue fills, runs each text through the jieba analyzer, counts
// keywords in memory by (group, user, UTC+8 date, keyword), then adds the counts to topic_daily.
//
// Only the worker may import this module: loading it builds the analyzer.
import { chunk } from "lodash";
import * as TopicDaily from "../../model/application/TopicDaily";
import type { TopicCount } from "../../model/application/TopicDaily";
import { toUtc8Date } from "../../util/date";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { createAnalyzer, loadStopwords, type Analyzer } from "./analyzer";
import * as seed from "./dictionary.seed";

const MAX_BATCH = 1000;
const INSERT_CHUNK = 500;

// Build the analyzer ONCE at module load. Constructing the Jieba instance and
// loading the user dict is not free, so it must not happen per batch.
const defaultAnalyzer = createAnalyzer({
  aliases: seed.aliases,
  slang: [...seed.slang, ...seed.characters], // character names are kept whole, no normalization
  stopwords: loadStopwords(),
});

interface TopicEvent {
  userId: string;
  groupId: string;
  text: string;
  /** When LINE received the message; without one it counts for today. */
  ts: number | string | undefined;
}

/** The queued event, or null when the payload names no user or group. */
function toTopicEvent(event: unknown): TopicEvent | null {
  if (typeof event !== "object" || event === null) return null;
  if (!("userId" in event) || typeof event.userId !== "string" || event.userId === "") return null;
  if (!("groupId" in event) || typeof event.groupId !== "string" || event.groupId === "") {
    return null;
  }
  const text = "text" in event ? event.text : undefined;
  const ts = "ts" in event ? event.ts : undefined;
  return {
    userId: event.userId,
    groupId: event.groupId,
    text: typeof text === "string" ? text : "",
    ts: typeof ts === "number" || typeof ts === "string" ? ts : undefined,
  };
}

/** Takes up to `max` payloads off the queue. */
export async function popQueue(max = MAX_BATCH): Promise<unknown[]> {
  const events: unknown[] = [];
  for (let i = 0; i < max; i++) {
    const raw = await redis.rPop(redisKeys.topicQueue);
    if (raw === null) break;
    try {
      events.push(JSON.parse(raw));
    } catch {
      // skip malformed payloads — they never re-enter the queue
    }
  }
  return events;
}

// Pure in-memory aggregation: events -> Map keyed "group|user|date|keyword"
// -> message_count. The analyzer already dedupes keywords within a single
// message, so each distinct keyword a message yields contributes +1.
export function aggregate(events: readonly unknown[], analyzer: Analyzer): Map<string, number> {
  const counts = new Map<string, number>();
  for (const queued of events) {
    const event = toTopicEvent(queued);
    if (!event) continue;
    const { userId, groupId, text, ts } = event;

    const keywords = analyzer.extract(text);
    if (keywords.length === 0) continue;

    // Bucket PER EVENT (not "today") because the queue can lag across a day
    // boundary; toUtc8Date derives the UTC+8 calendar date from the event ts.
    const statDate = toUtc8Date(ts);
    for (const keyword of keywords) {
      const key = `${groupId}|${userId}|${statDate}|${keyword}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return counts;
}

// Map -> insert rows. The first three "|"-delimited segments are the fixed
// group/user/date fields; everything after them is the keyword, so keywords
// that themselves contain "|" survive intact.
export function buildRows(counts: ReadonlyMap<string, number>): TopicCount[] {
  return [...counts].map(([key, message_count]) => {
    const [group_id = "", user_id = "", stat_date = "", ...rest] = key.split("|");
    return { group_id, user_id, stat_date, keyword: rest.join("|"), message_count };
  });
}

/** Adds the counts to topic_daily, in batches. */
export async function upsertRows(rows: readonly TopicCount[]): Promise<void> {
  for (const batch of chunk(rows, INSERT_CHUNK)) {
    await TopicDaily.incrementCounts(batch);
  }
}

/** Takes one batch off the queue and adds its keywords to topic_daily. */
export async function processQueued(): Promise<void> {
  const events = await popQueue();
  if (events.length === 0) return;
  await upsertRows(buildRows(aggregate(events, defaultAnalyzer)));
}
