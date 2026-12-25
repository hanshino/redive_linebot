import type { Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { MinigameLevelUnit as MinigameLevelUnitTable } from "../schema.generated";

export type LevelUnit = Selectable<MinigameLevelUnitTable>;

export async function all(trx?: Executor | null): Promise<LevelUnit[]> {
  return await queryBuilder(trx).selectFrom("minigame_level_unit").selectAll().execute();
}

/** What each level costs, without the row ids. */
export async function listThresholds(
  trx?: Executor | null
): Promise<Pick<LevelUnit, "level" | "max_exp">[]> {
  return await queryBuilder(trx)
    .selectFrom("minigame_level_unit")
    .select(["level", "max_exp"])
    .execute();
}
