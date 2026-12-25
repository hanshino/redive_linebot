import type { Selectable, Updateable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { ChatUserData as ChatUserDataTable } from "../schema.generated";

export const TABLE = "chat_user_data";

export type ChatUserDataRow = Selectable<ChatUserDataTable>;
export type ChatUserDataChanges = Omit<Updateable<ChatUserDataTable>, "user_id">;

/** The player's row. Inside a transaction the row is locked (FOR UPDATE). */
export async function findByUserId(
  userId: string,
  trx?: Executor | null
): Promise<ChatUserDataRow | undefined> {
  const query = queryBuilder(trx)
    .selectFrom(TABLE)
    .selectAll()
    .where("user_id", "=", userId)
    .limit(1);
  return await (trx ? query.forUpdate() : query).executeTakeFirst();
}

/** 建立或更新一列；PK = user_id。 */
export async function upsert(
  userId: string,
  changes: ChatUserDataChanges,
  trx?: Executor | null
): Promise<void> {
  const existing = await findByUserId(userId, trx);
  if (existing) {
    await queryBuilder(trx).updateTable(TABLE).set(changes).where("user_id", "=", userId).execute();
    return;
  }
  await queryBuilder(trx)
    .insertInto(TABLE)
    .values({ user_id: userId, ...changes })
    .execute();
}
