import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { JankenAutoFateLog as JankenAutoFateLogTable } from "../schema.generated";

type JankenAutoFateLogRow = Selectable<JankenAutoFateLogTable>;
export type NewJankenAutoFateLog = Pick<
  Insertable<JankenAutoFateLogTable>,
  "match_id" | "user_id" | "role" | "choice"
>;

export async function create(
  { match_id, user_id, role, choice }: NewJankenAutoFateLog,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("janken_auto_fate_log")
    .values({ match_id, user_id, role, choice })
    .execute();
}

/** The player's latest auto-submitted choices, newest first. */
export async function listRecentByUser(
  userId: string,
  limit: number,
  trx?: Executor | null
): Promise<Pick<JankenAutoFateLogRow, "match_id" | "role" | "choice" | "submitted_at">[]> {
  return await queryBuilder(trx)
    .selectFrom("janken_auto_fate_log")
    .select(["match_id", "role", "choice", "submitted_at"])
    .where("user_id", "=", userId)
    .orderBy("submitted_at", "desc")
    .limit(limit)
    .execute();
}
