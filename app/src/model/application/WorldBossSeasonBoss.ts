import type { Selectable } from "kysely";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { WorldBossSeasonBoss as WorldBossSeasonBossTable } from "../schema.generated";

export const TABLE = "world_boss_season_boss";
export const ROSTER_SIZE = 5;

export type RosterEntry = Selectable<WorldBossSeasonBossTable>;

function rosterBossNotFound(): Error & { code: string } {
  return Object.assign(new Error("ROSTER_BOSS_NOT_FOUND"), { code: "ROSTER_BOSS_NOT_FOUND" });
}

export async function listBySeason(seasonId: Id, trx?: Executor | null): Promise<RosterEntry[]> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_season_boss")
    .selectAll()
    .where("season_id", "=", seasonId)
    .orderBy("position", "asc")
    .execute();
}

export async function listBySeasonForUpdate(
  seasonId: Id,
  trx?: Executor | null
): Promise<RosterEntry[]> {
  return await queryBuilder(trx)
    .selectFrom("world_boss_season_boss")
    .selectAll()
    .where("season_id", "=", seasonId)
    .orderBy("position", "asc")
    .forUpdate()
    .execute();
}

async function bossesById(trx: Executor, bossIds: Id[]) {
  if (bossIds.length === 0) return new Map<string, never>();
  const bosses = await queryBuilder(trx)
    .selectFrom("world_boss")
    .selectAll()
    .where("id", "in", bossIds)
    .execute();
  return new Map(bosses.map(boss => [String(boss.id), boss]));
}

/**
 * Draft roster selection. Positions are always 1..ROSTER_SIZE in the given order,
 * and the display/HP columns are snapshotted from the live catalog at write time.
 * Callers must have already validated size/distinctness.
 */
export async function replaceForSeason(
  trx: Executor,
  seasonId: Id,
  bossIds: Id[]
): Promise<number> {
  const byId = await bossesById(trx, bossIds);
  const rows = bossIds.map((bossId, index) => {
    const boss = byId.get(String(bossId));
    if (!boss) throw rosterBossNotFound();
    return {
      season_id: seasonId,
      position: index + 1,
      world_boss_id: boss.id,
      name: boss.name,
      image: boss.image,
      description: boss.description,
      hp_weight: boss.hp_weight,
    };
  });
  const db = queryBuilder(trx);
  await db.deleteFrom("world_boss_season_boss").where("season_id", "=", seasonId).execute();
  if (rows.length > 0) await db.insertInto("world_boss_season_boss").values(rows).execute();
  return rows.length;
}

/**
 * Re-reads the live catalog so the season locks in the values that were true at open time.
 */
export async function refreshSnapshot(trx: Executor, seasonId: Id): Promise<RosterEntry[]> {
  const roster = await listBySeasonForUpdate(seasonId, trx);
  const byId = await bossesById(
    trx,
    roster.map(row => row.world_boss_id)
  );
  for (const row of roster) {
    const boss = byId.get(String(row.world_boss_id));
    if (!boss) throw rosterBossNotFound();
    await queryBuilder(trx)
      .updateTable("world_boss_season_boss")
      .set({
        name: boss.name,
        image: boss.image,
        description: boss.description,
        hp_weight: boss.hp_weight,
      })
      .where("id", "=", row.id)
      .execute();
  }
  return await listBySeason(seasonId, trx);
}
