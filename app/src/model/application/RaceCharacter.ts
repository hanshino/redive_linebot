import { sql, type Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { RaceCharacter as RaceCharacterTable } from "../schema.generated";

export type RaceCharacterRow = Selectable<RaceCharacterTable>;

/** Get N random characters from the pool */
export async function getRandomCharacters(
  count = 5,
  trx?: Executor | null
): Promise<RaceCharacterRow[]> {
  return await queryBuilder(trx)
    .selectFrom("race_character")
    .selectAll()
    .orderBy(sql`RAND()`)
    .limit(count)
    .execute();
}
