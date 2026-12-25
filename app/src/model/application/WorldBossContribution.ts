import { sql, type Insertable } from "kysely";
import { canonicalUnsignedInteger } from "../../util/decimalInteger";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { WorldBossContribution as WorldBossContributionTable } from "../schema.generated";

// SUM over a BIGINT column is a DECIMAL, which mysql2 returns as a string; over no rows it is NULL.
type Sum = string | null;

function sumOrZero(value: Sum | undefined): string {
  return value === null || value === undefined ? "0" : canonicalUnsignedInteger(value);
}

/** @returns the new contribution id */
export async function insert(
  trx: Executor,
  row: Insertable<WorldBossContributionTable>
): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("world_boss_contribution")
    .values(row)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

export async function sumCostInRange(
  userId: string,
  startUtc: Date,
  endUtc: Date,
  trx?: Executor | null
): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("world_boss_contribution")
    .select(eb => eb.fn.sum<Sum>("cost").as("total_cost"))
    .where("user_id", "=", userId)
    .where("created_at", ">=", startUtc)
    .where("created_at", "<", endUtc)
    .executeTakeFirst();
  return Number(row?.total_cost) || 0;
}

export async function sumSeasonDamage(
  seasonId: Id,
  userId: string,
  trx?: Executor | null
): Promise<string> {
  const row = await queryBuilder(trx)
    .selectFrom("world_boss_contribution")
    .select(eb => eb.fn.sum<Sum>("damage").as("total"))
    .where("season_id", "=", seasonId)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return sumOrZero(row?.total);
}

/**
 * 整季每位玩家的實際扣血總和，key 為 user_id。
 *
 * 排名已改由 world_boss_score_event 決定（見 WorldBossScoreEvent.seasonRanking），這裡
 * 只剩結算時要寫進 ledger 的統計欄位，所以刻意不回傳名次，避免有人誤用傷害排名。
 */
export async function seasonDamageByUser(
  seasonId: Id,
  trx?: Executor | null
): Promise<Map<string, string>> {
  const rows = await queryBuilder(trx)
    .selectFrom("world_boss_contribution")
    .select(eb => ["user_id", eb.fn.sum<Sum>("damage").as("total_damage")])
    .where("season_id", "=", seasonId)
    .groupBy("user_id")
    .execute();
  return new Map(rows.map(row => [row.user_id, sumOrZero(row.total_damage)]));
}

export interface SeasonDamageStats {
  raw: string;
  effect: string;
  effective: string;
  overkill: string;
}

/**
 * 個人賽季傷害統計（全部為 decimal string）。
 *
 * v1 舊資料的辨識子是 `raw_damage IS NULL`：那時候沒有 raw / effect 的概念，用 damage
 * 代入會讓統計失真，所以 raw / effect / overkill 一律只計 v2 列。effective 是實際扣掉的
 * 血量，對 v1、v2 都成立，因此涵蓋全部列。
 *
 * overkill = Σ(raw + effect) − Σ(v2 的 damage)：逐列都是 raw+effect−min(raw+effect, hp)，
 * 恆為非負，所以聚合後相減不會出現負值，也不必冒 BIGINT UNSIGNED 相減溢位的風險。
 */
export async function seasonDamageStats(
  seasonId: Id,
  userId: string,
  trx?: Executor | null
): Promise<SeasonDamageStats> {
  const row = await queryBuilder(trx)
    .selectFrom("world_boss_contribution")
    .select(eb => [
      eb.fn.sum<Sum>("damage").as("effective"),
      // SUM 略過 NULL，所以 raw 天生只計 v2 列。
      eb.fn.sum<Sum>("raw_damage").as("raw"),
      sql<Sum>`SUM(CASE WHEN ${eb.ref("raw_damage")} IS NULL THEN 0 ELSE ${eb.ref("effect_damage")} END)`.as(
        "effect"
      ),
      sql<Sum>`SUM(CASE WHEN ${eb.ref("raw_damage")} IS NULL THEN 0 ELSE ${eb.ref("damage")} END)`.as(
        "effective_v2"
      ),
    ])
    .where("season_id", "=", seasonId)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  const raw = sumOrZero(row?.raw);
  const effect = sumOrZero(row?.effect);
  return {
    raw,
    effect,
    effective: sumOrZero(row?.effective),
    overkill: (BigInt(raw) + BigInt(effect) - BigInt(sumOrZero(row?.effective_v2))).toString(),
  };
}
