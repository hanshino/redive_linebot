// Producer side of the chat word cloud (docs/plans/2026-06-22-topic-heat-keywords-concept.md);
// aggregation.ts takes the payloads off the queue.
import { DefaultLogger } from "../../util/Logger";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { hasId, type BotEvent } from "../botEvents/event";

// Mirrors src/middleware/statistics.ts — leading /, # or . followed by a
// letter marks a command; those messages never feed the word cloud.
const COMMAND_PREFIX_RE = /^[/#.]\p{L}/u;

/**
 * Pushes the minimal payload for the TopicAnalysisUpdate cron to jieba-cut later. Commands and
 * empty text are filtered here so the heavy CPU work never even sees them.
 *
 * ISOLATION: jieba lives in a separate cron precisely so it can never delay a reply token landing.
 * This producer mirrors that contract — the whole body is wrapped so a redis hiccup (or any throw)
 * is logged and swallowed, never allowed to escape into the reply-token-critical Promise.all of
 * botEvents/dequeue.
 */
export async function handleTopicAnalysis(event: BotEvent): Promise<void> {
  try {
    if (event.source?.type !== "group") return;
    if (event.type !== "message" || event.message?.type !== "text") return;

    const { userId, groupId } = event.source;
    if (!hasId(userId) || !hasId(groupId)) return;

    const text = event.message.text ?? "";
    // Skip commands (sync, no redis) and empty text before touching redis.
    // Single-char messages DO pass: a lone 「哦」/「讚」 is a countable
    // utterance — the analyzer decides whether it becomes a keyword.
    if (COMMAND_PREFIX_RE.test(text)) return;
    if (text.trim() === "") return;

    // TOPIC_ANALYSIS_PAUSED kill-switch — mirrors CHAT_XP_PAUSED. Set during a
    // maintenance window to freeze ingest while the cron drains the backlog.
    const paused = await redis.get(redisKeys.topicPaused);
    if (paused === "1") return;

    await redis.lPush(
      redisKeys.topicQueue,
      JSON.stringify({ userId, groupId, text, ts: event.timestamp })
    );
  } catch (err) {
    DefaultLogger.error("[EventDequeue.handleTopicAnalysis]", err);
  }
}
