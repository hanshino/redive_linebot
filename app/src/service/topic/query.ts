// Read side of the chat word cloud: keyword totals from topic_daily over a UTC+8 date window.
// See docs/plans/2026-06-22-topic-heat-keywords-concept.md.
import * as TopicDaily from "../../model/application/TopicDaily";
import { daysAgoUtc8 } from "../../util/date";

export interface KeywordCount {
  keyword: string;
  count: number;
}

export interface GroupKeywordCount extends KeywordCount {
  /** 講過該詞的不同人數，比訊息數更能反映「真的在被討論」。 */
  userCount: number;
}

interface WindowOptions {
  /** 回溯天數（UTC+8 日界線），預設 30 */
  days?: number;
  /** 最多回傳幾個詞（上限 12） */
  limit?: number;
}

// Keywords are open-vocabulary, so the result is always capped: 12 rows keep a single giga bubble
// under ~10KB (≈ 8.5KB).
const LIMIT_CAP = 12;

// First day (inclusive) of an N-day window ending today, on the UTC+8 calendar.
// days=30 -> [today-29 .. today]; days=7 -> [today-6 .. today].
function windowStartDate(days: number): string {
  return daysAgoUtc8(Math.max(1, days) - 1);
}

function capLimit(limit: number): number {
  return Math.min(Math.max(1, limit), LIMIT_CAP);
}

/**
 * 個人文字雲：某使用者近 N 天的高頻用字，次數多的在前。
 * groupId 給定時只看該群（本群個人雲）；省略時跨所有群聚合（1:1 私聊情境）。
 */
export async function topUserKeywords(
  userId: string,
  { groupId = null, days = 30, limit = LIMIT_CAP }: WindowOptions & { groupId?: string | null } = {}
): Promise<KeywordCount[]> {
  const rows = await TopicDaily.sumByUser({
    userId,
    groupId: groupId === "" ? null : groupId,
    since: windowStartDate(days),
    limit: capLimit(limit),
  });
  return rows.map(row => ({ keyword: row.keyword, count: Number(row.count) }));
}

/** 群組文字雲：某群近 N 天的高頻用字（聚合，不掛人名），次數多的在前。 */
export async function topGroupKeywords(
  groupId: string,
  { days = 30, limit = LIMIT_CAP }: WindowOptions = {}
): Promise<GroupKeywordCount[]> {
  const rows = await TopicDaily.sumByGroup({
    groupId,
    since: windowStartDate(days),
    limit: capLimit(limit),
  });
  return rows.map(row => ({
    keyword: row.keyword,
    count: Number(row.count),
    userCount: Number(row.userCount),
  }));
}
