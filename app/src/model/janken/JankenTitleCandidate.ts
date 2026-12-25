import { sql } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";

/**
 * The player who comes first in `janken_rating` by `column`.
 *
 * FIXME: `janken_rating` has none of these columns (they are `elo`, `lose_count` and
 * `draw_count`), so this always fails with ER_BAD_FIELD_ERROR and the title delivery it is part of
 * is rolled back. Naming the real columns switches that nightly job on, which deletes and
 * reassigns players' titles: a decision of its own, not part of the move to TypeScript.
 */
export async function findFirstBy(
  column: "rating" | "lose" | "draw",
  direction: "asc" | "desc",
  trx?: Executor | null
): Promise<string | null> {
  const row = await queryBuilder(trx)
    .selectFrom("janken_rating")
    .select("user_id")
    .orderBy(sql.ref(column), direction)
    .limit(1)
    .executeTakeFirst();
  return row?.user_id ?? null;
}
