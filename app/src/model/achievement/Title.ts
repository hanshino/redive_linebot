import type { Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { Titles as TitlesTable } from "../schema.generated";

export type Title = Selectable<TitlesTable>;

export async function findByKey(key: string, trx?: Executor | null): Promise<Title | undefined> {
  return await queryBuilder(trx)
    .selectFrom("titles")
    .selectAll()
    .where("key", "=", key)
    .limit(1)
    .executeTakeFirst();
}

/** The display names of the given titles; a key with no title is simply absent. */
export async function listNamesByKeys(
  keys: string[],
  trx?: Executor | null
): Promise<Pick<Title, "key" | "name">[]> {
  if (keys.length === 0) return [];
  return await queryBuilder(trx)
    .selectFrom("titles")
    .select(["key", "name"])
    .where("key", "in", keys)
    .execute();
}
