import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { JankenSeasonSnapshot as JankenSeasonSnapshotTable } from "../schema.generated";

export type JankenSeasonSnapshotRow = Selectable<JankenSeasonSnapshotTable>;
export type NewSnapshotRow = Omit<
  Insertable<JankenSeasonSnapshotTable>,
  "id" | "season_id" | "created_at"
>;

export async function bulkInsert(
  seasonId: number,
  rows: readonly NewSnapshotRow[],
  trx?: Executor | null
): Promise<void> {
  if (rows.length === 0) return;
  await queryBuilder(trx)
    .insertInto("janken_season_snapshot")
    .values(
      rows.map(row => ({
        season_id: seasonId,
        rank: row.rank,
        user_id: row.user_id,
        display_name: row.display_name === "" ? null : (row.display_name ?? null),
        elo: row.elo,
        rank_tier: row.rank_tier,
        win_count: row.win_count ?? 0,
        lose_count: row.lose_count ?? 0,
        draw_count: row.draw_count ?? 0,
        max_streak: row.max_streak ?? 0,
      }))
    )
    .execute();
}

/** The season's final standings, first place first. */
export async function getBySeason(
  seasonId: number,
  trx?: Executor | null
): Promise<JankenSeasonSnapshotRow[]> {
  return await queryBuilder(trx)
    .selectFrom("janken_season_snapshot")
    .selectAll()
    .where("season_id", "=", seasonId)
    .orderBy("rank", "asc")
    .execute();
}
