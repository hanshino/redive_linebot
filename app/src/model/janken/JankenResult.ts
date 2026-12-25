import type { Insertable, Selectable } from "kysely";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { JankenResult as JankenResultTable } from "../schema.generated";

export type JankenResultRow = Selectable<JankenResultTable>;
export type NewJankenResult = Pick<
  Insertable<JankenResultTable>,
  "record_id" | "user_id" | "result"
>;

export const resultMap = Object.freeze({ win: 1, lose: 2, draw: 0 } as const);

export interface JankenResultOptions {
  filter?: {
    userId?: string;
    /** both ends included */
    createdAt?: { start?: Date; end?: Date };
  };
}

export async function all({ filter = {} }: JankenResultOptions = {}): Promise<JankenResultRow[]> {
  const { userId, createdAt: { start, end } = {} } = filter;
  let query = queryBuilder().selectFrom("janken_result").selectAll();
  if (userId !== undefined) query = query.where("user_id", "=", userId);
  if (start !== undefined) query = query.where("created_at", ">=", start);
  if (end !== undefined) query = query.where("created_at", "<=", end);
  return await query.execute();
}

export async function create(result: NewJankenResult, trx?: Executor | null): Promise<void> {
  await insert([result], trx);
}

export async function insert(
  results: readonly NewJankenResult[],
  trx?: Executor | null
): Promise<void> {
  if (results.length === 0) return;
  await queryBuilder(trx)
    .insertInto("janken_result")
    .values(results.map(({ record_id, user_id, result }) => ({ record_id, user_id, result })))
    .execute();
}

/** The player's own result of one match, as a value of `resultMap`. */
export async function findResult(
  recordId: string,
  userId: string,
  trx?: Executor | null
): Promise<number | undefined> {
  const row = await queryBuilder(trx)
    .selectFrom("janken_result")
    .select("result")
    .where("record_id", "=", recordId)
    .where("user_id", "=", userId)
    .limit(1)
    .executeTakeFirst();
  return row?.result;
}

/** How many times the player got each result. */
export async function findUserGrade(
  userId: string
): Promise<{ count: number | string; result: number }[]> {
  return await queryBuilder()
    .selectFrom("janken_result")
    .select(({ fn }) => [fn.count<number | string>("result").as("count"), "result"])
    .where("user_id", "=", userId)
    .groupBy("result")
    .execute();
}
