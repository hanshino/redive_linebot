import type { Insertable, Selectable } from "kysely";
import { canonicalPositiveInteger } from "../../util/decimalInteger";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type {
  WorldBossContribution as WorldBossContributionTable,
  WorldBossRound as WorldBossRoundTable,
  WorldBossRoundEffect as WorldBossRoundEffectTable,
} from "../schema.generated";

export const TABLE = "world_boss_round_effect";

// 只有兩種效果，所以這是一張表加兩個常數，不是一套 buff engine：沒有 DSL、沒有
// handler registry、沒有 stack/duration/priority。要加第三種再說。
export const TYPES = { BANNER: "banner", SEAL: "seal" } as const;
export type EffectType = (typeof TYPES)[keyof typeof TYPES];

export type Effect = Selectable<WorldBossRoundEffectTable>;
type Contribution = Selectable<WorldBossContributionTable>;

export interface EffectPlan {
  effect_type: EffectType;
  value: bigint;
}

// 哪個職業在攻擊後留下什麼效果。swordman / thief 不在表內 = 不留效果。
const EFFECT_BY_JOB = new Map<string, { effect_type: EffectType; percent: bigint }>([
  ["adventurer", { effect_type: TYPES.BANNER, percent: 25n }],
  ["mage", { effect_type: TYPES.SEAL, percent: 50n }],
]);

function fail(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

/**
 * 本次攻擊應該留下的效果，null 代表不留。
 *
 * 回傳 null 有兩種原因，呼叫端不需要分辨：職業本來就不留效果，或算出來的 value 是 0
 * （極低等級玩家真的會發生）—— 後者不能 INSERT，會撞 CHECK(value > 0)。
 */
export function planFor(jobKey: string, rawDamage: unknown): EffectPlan | null {
  const spec = EFFECT_BY_JOB.get(jobKey);
  if (!spec) return null;
  // BigInt 除法向零截斷，rawDamage 恆為正，等同 floor。
  const value = (BigInt(canonicalPositiveInteger(rawDamage)) * spec.percent) / 100n;
  return value > 0n ? { effect_type: spec.effect_type, value } : null;
}

/**
 * 下一筆可被這名玩家消耗的效果（FIFO）。
 *
 * `source_user_id <> ?` 必須留在 SQL：若先取最舊的一筆、再於 application code 發現是
 * 本人然後放棄，攻擊者自己留下的舊效果會永久擋住排在它後面、其他玩家留下的可消耗效果。
 */
export async function findConsumableForUpdate(
  trx: Executor,
  { roundId, userId }: { roundId: Id; userId: string }
): Promise<Effect | undefined> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_round_effect")
    .selectAll()
    .where("round_id", "=", roundId)
    .where("consumed_by_contribution_id", "is", null)
    .where("source_user_id", "<>", userId)
    .orderBy("id", "asc")
    .forUpdate()
    .executeTakeFirst();
}

/** @returns the new effect id */
export async function insert(
  trx: Executor,
  row: Insertable<WorldBossRoundEffectTable>
): Promise<number> {
  const result = await queryBuilder(trx)
    .insertInto("world_boss_round_effect")
    .values(row)
    .executeTakeFirstOrThrow();
  return Number(result.insertId);
}

/**
 * 條件式消耗。affected rows 不等於 1 就丟 error 讓整筆 transaction rollback。
 *
 * 目前每次攻擊都先鎖住 active season，效果的選取與消耗已經被全域序列化，所以這裡永遠
 * 不該踩到 —— 它是 invariant backstop，不是可回復的競態，因此故意不做重試。
 */
export async function consume(
  trx: Executor,
  { effectId, contributionId, now }: { effectId: Id; contributionId: Id; now: Date }
): Promise<void> {
  const result = await queryBuilder(trx)
    .updateTable("world_boss_round_effect")
    .set({ consumed_by_contribution_id: contributionId, updated_at: now })
    .where("id", "=", effectId)
    .where("consumed_by_contribution_id", "is", null)
    .executeTakeFirstOrThrow();
  if (result.numUpdatedRows !== 1n) throw fail("EFFECT_ALREADY_CONSUMED");
}

export interface EffectDto {
  id: string;
  type: string;
  value: string;
  sourceUserId: string;
}

export function toDto(
  effect: Pick<Effect, "id" | "effect_type" | "value" | "source_user_id">
): EffectDto {
  return {
    id: canonicalPositiveInteger(effect.id),
    type: effect.effect_type,
    value: canonicalPositiveInteger(effect.value),
    sourceUserId: effect.source_user_id,
  };
}

export async function listUnconsumedByRound(roundId: Id, trx?: Executor | null): Promise<Effect[]> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_round_effect")
    .selectAll()
    .where("round_id", "=", roundId)
    .where("consumed_by_contribution_id", "is", null)
    .orderBy("id", "asc")
    .execute();
}

interface HistoryQuery {
  seasonId: Id;
  userId: string;
  limit: number;
}

export type SourceHistoryRow = Pick<
  Effect,
  "id" | "round_id" | "effect_type" | "value" | "created_at"
> & {
  cleared_at: Selectable<WorldBossRoundTable>["cleared_at"];
  consumed_by_user_id: Contribution["user_id"] | null;
  consumed_at: Contribution["created_at"] | null;
};

/**
 * 玩家自己留下的效果，以及它最後被誰接走（單一 query，含未被接走的）。
 *
 * `consumed_at` 取消耗方 contribution 的 created_at，而不是 effect.updated_at：後者只是
 * 「這列最後被改動的時間」，任何之後的維護性 UPDATE 都會把它蓋掉。
 *
 * 來源端不 join contribution —— source_user_id 已經反正規化在本表上，join 回去只會拿到
 * 同一個值。過濾條件 (season_id, source_user_id) 正好走 idx_wbre_season_source_user。
 * 顯示名稱刻意不在這裡 join：呼叫端只需要對效果涉及的玩家做一次批次查詢，join 進來
 * 反而會讓每列都帶一份 user 資料。
 */
export async function listSeasonHistoryBySource(
  { seasonId, userId, limit }: HistoryQuery,
  trx?: Executor | null
): Promise<SourceHistoryRow[]> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_round_effect as effect")
    .leftJoin("world_boss_round as round", "effect.round_id", "round.id")
    .leftJoin(
      "world_boss_contribution as consumer",
      "effect.consumed_by_contribution_id",
      "consumer.id"
    )
    .select([
      "effect.id as id",
      "effect.round_id as round_id",
      "effect.effect_type as effect_type",
      "effect.value as value",
      "effect.created_at as created_at",
      "round.cleared_at as cleared_at",
      "consumer.user_id as consumed_by_user_id",
      "consumer.created_at as consumed_at",
    ])
    .where("effect.season_id", "=", seasonId)
    .where("effect.source_user_id", "=", userId)
    .orderBy("effect.id", "desc")
    .limit(limit)
    .execute();
}

export type ConsumerHistoryRow = Pick<
  Effect,
  "id" | "round_id" | "effect_type" | "value" | "source_user_id"
> & { taken_at: Contribution["created_at"] };

/** Effects consumed by this player, with the source user kept on the denormalized effect row. */
export async function listSeasonHistoryByConsumer(
  { seasonId, userId, limit }: HistoryQuery,
  trx?: Executor | null
): Promise<ConsumerHistoryRow[]> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_round_effect as effect")
    .innerJoin(
      "world_boss_contribution as consumer",
      "effect.consumed_by_contribution_id",
      "consumer.id"
    )
    .select([
      "effect.id as id",
      "effect.round_id as round_id",
      "effect.effect_type as effect_type",
      "effect.value as value",
      "effect.source_user_id as source_user_id",
      "consumer.created_at as taken_at",
    ])
    .where("effect.season_id", "=", seasonId)
    .where("consumer.user_id", "=", userId)
    .orderBy("effect.id", "desc")
    .limit(limit)
    .execute();
}

export interface PendingCounts {
  banner: number;
  seal: number;
}

/** Count pending effects for all supplied rounds with one grouped query. */
export async function countPendingByRounds(
  roundIds: Id[],
  trx?: Executor | null
): Promise<Map<string, PendingCounts>> {
  const result = new Map<string, PendingCounts>();
  if (roundIds.length === 0) return result;
  const rows = await queryBuilder(trx)
    .selectFrom("world_boss_round_effect")
    .select(eb => ["round_id", "effect_type", eb.fn.count<number | string>("id").as("count")])
    .where("round_id", "in", roundIds)
    .where("consumed_by_contribution_id", "is", null)
    .groupBy(["round_id", "effect_type"])
    .execute();
  for (const row of rows) {
    const key = String(row.round_id);
    const counts = result.get(key) ?? { banner: 0, seal: 0 };
    if (row.effect_type === TYPES.BANNER || row.effect_type === TYPES.SEAL) {
      counts[row.effect_type] = Number(row.count);
    }
    result.set(key, counts);
  }
  return result;
}
