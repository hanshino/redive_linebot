import type { Insertable, Selectable } from "kysely";
import { canonicalPositiveInteger, canonicalUnsignedInteger } from "../../util/decimalInteger";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type {
  Titles as TitlesTable,
  WorldBossSeason as WorldBossSeasonTable,
  WorldBossSeasonReward as WorldBossSeasonRewardTable,
} from "../schema.generated";

export type SeasonReward = Selectable<WorldBossSeasonRewardTable>;
type Season = Selectable<WorldBossSeasonTable>;

function isDuplicateEntry(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && "code" in error && error.code === "ER_DUP_ENTRY"
  );
}

/** @returns false when this player already has a ledger row for the season */
export async function tryInsert(
  payload: Insertable<WorldBossSeasonRewardTable>,
  trx?: Executor | null
): Promise<boolean> {
  try {
    await queryBuilder(trx).insertInto("world_boss_season_reward").values(payload).execute();
    return true;
  } catch (error) {
    if (isDuplicateEntry(error)) return false;
    throw error;
  }
}

/** Unlike tryInsert, a duplicate throws: the caller decides which unique index it may ignore. */
export async function insert(
  trx: Executor,
  payload: Insertable<WorldBossSeasonRewardTable>
): Promise<void> {
  await queryBuilder(trx).insertInto("world_boss_season_reward").values(payload).execute();
}

/** Marks a ledger row as paid; a row that already is keeps its first paid_at. */
export async function markPaid(trx: Executor, id: Id, paidAt: Date): Promise<void> {
  await queryBuilder(trx)
    .updateTable("world_boss_season_reward")
    .set({ paid_at: paidAt })
    .where("id", "=", id)
    .where("paid_at", "is", null)
    .execute();
}

export async function listBySeason(seasonId: Id, trx?: Executor | null): Promise<SeasonReward[]> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_season_reward")
    .selectAll()
    .where("season_id", "=", seasonId)
    .orderBy("user_id", "asc")
    .execute();
}

export async function findForUpdate(
  seasonId: Id,
  userId: string,
  trx?: Executor | null
): Promise<SeasonReward | undefined> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_season_reward")
    .selectAll()
    .where("season_id", "=", seasonId)
    .where("user_id", "=", userId)
    .forUpdate()
    .executeTakeFirst();
}

export interface SettledReward {
  rewardId: string;
  seasonId: string;
  seasonName: Season["name"];
  ranking: SeasonReward["ranking"];
  totalScore: string | null;
  totalDamage: string;
  stoneAmount: SeasonReward["stone_amount"];
  titleKey: SeasonReward["title_key"];
  titleName: Selectable<TitlesTable>["name"] | null;
  paidAt: SeasonReward["paid_at"];
  settledAt: Season["settled_at"];
}

export async function findLatestSettledByUser(
  userId: string,
  trx?: Executor | null
): Promise<SettledReward | undefined> {
  const row = await queryBuilder(trx)
    .selectFrom("world_boss_season_reward as reward")
    .innerJoin("world_boss_season as season", "reward.season_id", "season.id")
    .leftJoin("titles as title", "reward.title_key", "title.key")
    .select([
      "reward.id as rewardId",
      "reward.season_id as seasonId",
      "season.name as seasonName",
      "reward.ranking as ranking",
      "reward.total_score as totalScore",
      "reward.total_damage as totalDamage",
      "reward.stone_amount as stoneAmount",
      "reward.title_key as titleKey",
      "title.name as titleName",
      "reward.paid_at as paidAt",
      "season.settled_at as settledAt",
    ])
    .where("reward.user_id", "=", userId)
    .where("reward.paid_at", "is not", null)
    .orderBy("season.settled_at", "desc")
    .orderBy("reward.id", "desc")
    .executeTakeFirst();
  if (!row) return undefined;
  return {
    ...row,
    rewardId: canonicalPositiveInteger(row.rewardId),
    seasonId: canonicalPositiveInteger(row.seasonId),
    // v2 之前結算的 ledger 沒有 total_score（欄位是後加的 NULLable），維持 null 表示
    // 「這個賽季不是用分數排的」，不要用 total_damage 冒充。
    totalScore: row.totalScore === null ? null : canonicalUnsignedInteger(row.totalScore),
    totalDamage: canonicalUnsignedInteger(row.totalDamage),
  };
}
