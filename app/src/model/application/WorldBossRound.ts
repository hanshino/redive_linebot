import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type {
  WorldBossRound as WorldBossRoundTable,
  WorldBossSeasonBoss as WorldBossSeasonBossTable,
} from "../schema.generated";

export const TABLE = "world_boss_round";

export type NewRound = Insertable<WorldBossRoundTable>;

/** A round with the roster entry it was opened for. */
export type RoundWithBoss = Pick<
  Selectable<WorldBossRoundTable>,
  "id" | "season_boss_id" | "cycle_no" | "max_hp" | "current_hp" | "cleared_at"
> &
  Pick<
    Selectable<WorldBossSeasonBossTable>,
    "season_id" | "position" | "world_boss_id" | "name" | "image" | "description" | "hp_weight"
  >;

const ROUND_COLUMNS = [
  "round.id as id",
  "round.season_boss_id as season_boss_id",
  "round.cycle_no as cycle_no",
  "round.max_hp as max_hp",
  "round.current_hp as current_hp",
  "round.cleared_at as cleared_at",
  "roster.season_id as season_id",
  "roster.position as position",
  "roster.world_boss_id as world_boss_id",
  "roster.name as name",
  "roster.image as image",
  "roster.description as description",
  "roster.hp_weight as hp_weight",
] as const;

function joined(trx?: Executor | null) {
  return queryBuilder(trx)
    .selectFrom("world_boss_round as round")
    .innerJoin("world_boss_season_boss as roster", "round.season_boss_id", "roster.id");
}

/**
 * The highest cycle number the season has ever reached. The current cycle is derived
 * rather than stored so there is no second source of truth to keep consistent.
 */
export async function currentCycleNo(seasonId: Id, trx?: Executor | null): Promise<number> {
  const row = await joined(trx)
    .select(eb => eb.fn.max("round.cycle_no").as("cycleNo"))
    .where("roster.season_id", "=", seasonId)
    .executeTakeFirst();
  return row?.cycleNo ?? 0;
}

export async function listCycle(
  seasonId: Id,
  cycleNo: number,
  trx?: Executor | null
): Promise<RoundWithBoss[]> {
  return await joined(trx)
    .select(ROUND_COLUMNS)
    .where("roster.season_id", "=", seasonId)
    .where("round.cycle_no", "=", cycleNo)
    .orderBy("roster.position", "asc")
    .execute();
}

export async function listCycleForUpdate(
  seasonId: Id,
  cycleNo: number,
  trx?: Executor | null
): Promise<RoundWithBoss[]> {
  return await joined(trx)
    .select(ROUND_COLUMNS)
    .where("roster.season_id", "=", seasonId)
    .where("round.cycle_no", "=", cycleNo)
    .orderBy("roster.position", "asc")
    .forUpdate()
    .execute();
}

export async function listCurrentCycle(
  seasonId: Id,
  trx?: Executor | null
): Promise<{ cycleNo: number; rounds: RoundWithBoss[] }> {
  const cycleNo = await currentCycleNo(seasonId, trx);
  if (cycleNo === 0) return { cycleNo: 0, rounds: [] };
  return { cycleNo, rounds: await listCycle(seasonId, cycleNo, trx) };
}

/**
 * Resolves a player-supplied round id back to the season it belongs to. Returns
 * undefined for ids from other seasons so the caller can reject without leaking rows.
 */
export async function findByIdForUpdate(
  roundId: Id,
  seasonId: Id,
  trx?: Executor | null
): Promise<RoundWithBoss | undefined> {
  return await joined(trx)
    .select(ROUND_COLUMNS)
    .where("round.id", "=", roundId)
    .where("roster.season_id", "=", seasonId)
    .forUpdate()
    .executeTakeFirst();
}

export async function insertCycle(trx: Executor, rows: NewRound[]): Promise<void> {
  if (rows.length === 0) return;
  await queryBuilder(trx).insertInto("world_boss_round").values(rows).execute();
}

export async function updateHp(
  trx: Executor,
  roundId: Id,
  { currentHp, clearedAt }: { currentHp: string; clearedAt: Date | null }
): Promise<void> {
  await queryBuilder(trx)
    .updateTable("world_boss_round")
    .set({ current_hp: currentHp, cleared_at: clearedAt })
    .where("id", "=", roundId)
    .execute();
}
