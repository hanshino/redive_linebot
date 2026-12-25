import { sql, type Insertable, type SqlBool } from "kysely";
import { canonicalUnsignedInteger } from "../../util/decimalInteger";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { WorldBossScoreEvent as WorldBossScoreEventTable } from "../schema.generated";

export const TABLE = "world_boss_score_event";

export type NewScoreEvent = Insertable<WorldBossScoreEventTable>;

// direct = 自己打出的 raw damage；assist = 留下效果的人；relay = 接棒引爆 banner 的人。
export const KINDS = { DIRECT: "direct", ASSIST: "assist", RELAY: "relay" } as const;

// SUM over a BIGINT column is a DECIMAL, which mysql2 returns as a string; over no rows it is NULL.
type Sum = string | null;

function fail(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

export type Ranked<T> = Omit<T, "total_score"> & { total_score: string; ranking: number };

/**
 * Competition ranking：同分同名次，下一名跳號（1,1,3）。rows 必須已按 `total_score`
 * 遞減、user_id 遞增排好；名次只由分數決定，不受 limit 截斷影響。
 */
export function withCompetitionRank<T extends { total_score: unknown }>(rows: T[]): Ranked<T>[] {
  let previousScore: string | null = null;
  let previousRank = 0;
  return rows.map((row, index) => {
    const totalScore = canonicalUnsignedInteger(row.total_score);
    const ranking = previousScore === totalScore ? previousRank : index + 1;
    previousScore = totalScore;
    previousRank = ranking;
    return { ...row, total_score: totalScore, ranking };
  });
}

export async function insertMany(trx: Executor, rows: NewScoreEvent[]): Promise<void> {
  if (rows.length === 0) return;
  await queryBuilder(trx).insertInto("world_boss_score_event").values(rows).execute();
}

/**
 * 賽季總分。SUM(points) 交給 MySQL 算，回字串 —— BIGINT 加總會超過 Number.MAX_SAFE_INTEGER。
 */
export async function sumSeasonScore(
  seasonId: Id,
  userId: string,
  trx?: Executor | null
): Promise<string> {
  const row = await queryBuilder(trx)
    .selectFrom("world_boss_score_event")
    .select(eb => eb.fn.sum<Sum>("points").as("total"))
    .where("season_id", "=", seasonId)
    .where("beneficiary_user_id", "=", userId)
    .executeTakeFirst();
  const total = row?.total;
  return total === null || total === undefined ? "0" : canonicalUnsignedInteger(total);
}

export type ScoreByKind = Record<string, string> & {
  direct: string;
  assist: string;
  relay: string;
};

/**
 * 個人賽季分數拆帳。缺席的 kind 回 "0" 而不是 null，呼叫端不必判空。
 *
 * v1 舊資料在 migration 被 backfill 成 legacy `direct`（points = contribution.damage），
 * 所以舊玩家的 direct 是混合值：v1 的實際扣血 + v2 的 raw damage。這是刻意的，分數本來
 * 就不該因為改版歸零。
 */
export async function seasonScoreByKind(
  seasonId: Id,
  userId: string,
  trx?: Executor | null
): Promise<ScoreByKind> {
  const rows = await queryBuilder(trx)
    .selectFrom("world_boss_score_event")
    .select(eb => ["kind", eb.fn.sum<Sum>("points").as("total")])
    .where("season_id", "=", seasonId)
    .where("beneficiary_user_id", "=", userId)
    .groupBy("kind")
    .execute();
  const totals: ScoreByKind = { direct: "0", assist: "0", relay: "0" };
  for (const row of rows) totals[row.kind] = canonicalUnsignedInteger(row.total);
  return totals;
}

function rankingQuery(seasonId: Id, trx?: Executor | null) {
  return queryBuilder(trx)
    .selectFrom("world_boss_score_event")
    .select(eb => ["beneficiary_user_id as user_id", eb.fn.sum<Sum>("points").as("total_score")])
    .where("season_id", "=", seasonId)
    .groupBy("beneficiary_user_id")
    .orderBy("total_score", "desc")
    .orderBy("beneficiary_user_id", "asc");
}

export type RankingRow = Ranked<{ user_id: string; total_score: Sum }>;

/**
 * 排行榜。分數來源是 score event，不是 contribution.damage —— 兩者在 v2 之後不再相等
 * （overkill 計分不扣血、assist/relay 的受益者不是出手的人）。
 */
export async function seasonRanking(
  seasonId: Id,
  limit: number,
  trx?: Executor | null
): Promise<RankingRow[]> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw fail("INVALID_RANKING_LIMIT");
  return withCompetitionRank(await rankingQuery(seasonId, trx).limit(limit).execute());
}

/**
 * 某個分數在賽季中的名次（competition ranking，與 seasonRanking 一致）：比它高分的玩家數 + 1。
 * 用 DECIMAL 比較，避免 BIGINT 加總被轉成 double 後失準。
 */
export async function seasonRankOf(
  seasonId: Id,
  totalScore: unknown,
  trx?: Executor | null
): Promise<number> {
  const db = queryBuilder(trx);
  const score = canonicalUnsignedInteger(totalScore);
  const above = db
    .selectFrom("world_boss_score_event")
    .select("beneficiary_user_id")
    .where("season_id", "=", seasonId)
    .groupBy("beneficiary_user_id")
    .having(sql<SqlBool>`SUM(${sql.ref("points")}) > CAST(${score} AS DECIMAL(65, 0))`);
  const row = await db
    .selectFrom(above.as("above"))
    .select(eb => eb.fn.countAll<number | string>().as("count"))
    .executeTakeFirstOrThrow();
  return Number(row.count) + 1;
}

export async function seasonRankingAll(seasonId: Id, trx?: Executor | null): Promise<RankingRow[]> {
  return withCompetitionRank(await rankingQuery(seasonId, trx).execute());
}

/**
 * 一次攻擊產生的分數拆帳，供 DTO 使用。一次攻擊每個 kind 至多一筆，所以直接覆寫即可。
 * 缺席的 kind 是 "0" 而不是 null，呼叫端不必判空。注意 assist 的受益者是留下效果的人，
 * 不是攻擊者本人。
 */
export function breakdown(rows: { kind: string; points: unknown }[]): ScoreByKind {
  const totals: ScoreByKind = { direct: "0", assist: "0", relay: "0" };
  for (const row of rows) totals[row.kind] = canonicalUnsignedInteger(row.points);
  return totals;
}
