import { sql } from "kysely";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";

/** How many messages of one member in one group used a keyword on one day. */
export interface TopicCount {
  group_id: string;
  user_id: string;
  /** YYYY-MM-DD (UTC+8) */
  stat_date: string;
  keyword: string;
  message_count: number;
}

/** A SUM or COUNT as mysql2 returns it. */
type Total = number | string;

export interface UserKeywordTotal {
  keyword: string;
  count: Total | null;
}

export interface GroupKeywordTotal extends UserKeywordTotal {
  /** How many different members used the keyword. */
  userCount: Total;
}

/** Adds each count to the day's row, creating the row when there is none. */
export async function incrementCounts(
  rows: readonly TopicCount[],
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("topic_daily")
    .values(rows.map(row => ({ ...row, stat_date: dateValue(row.stat_date) })))
    .onDuplicateKeyUpdate({
      message_count: sql<number>`message_count + VALUES(message_count)`,
    })
    .execute();
}

/**
 * Deletes the days before `cutoff` (YYYY-MM-DD).
 * @returns how many rows went
 */
export async function deleteBefore(cutoff: string, trx?: Executor | null): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("topic_daily")
    .where("stat_date", "<", dateValue(cutoff))
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

/**
 * A member's most used keywords from `since` (YYYY-MM-DD, inclusive), most used first; across all
 * groups when `groupId` is null.
 */
export async function sumByUser(
  {
    userId,
    groupId,
    since,
    limit,
  }: { userId: string; groupId: string | null; since: string; limit: number },
  trx?: Executor | null
): Promise<UserKeywordTotal[]> {
  const query = queryBuilder(trx)
    .selectFrom("topic_daily")
    .select(eb => ["keyword", eb.fn.sum<Total | null>("message_count").as("count")])
    .where("user_id", "=", userId)
    .where("stat_date", ">=", dateValue(since))
    .groupBy("keyword")
    .orderBy("count", "desc")
    .limit(limit);
  return await (groupId === null ? query : query.where("group_id", "=", groupId)).execute();
}

/** A group's most used keywords from `since` (YYYY-MM-DD, inclusive), most used first. */
export async function sumByGroup(
  { groupId, since, limit }: { groupId: string; since: string; limit: number },
  trx?: Executor | null
): Promise<GroupKeywordTotal[]> {
  return await queryBuilder(trx)
    .selectFrom("topic_daily")
    .select(eb => [
      "keyword",
      eb.fn.sum<Total | null>("message_count").as("count"),
      eb.fn.count<Total>("user_id").distinct().as("userCount"),
    ])
    .where("group_id", "=", groupId)
    .where("stat_date", ">=", dateValue(since))
    .groupBy("keyword")
    .orderBy("count", "desc")
    .limit(limit)
    .execute();
}
