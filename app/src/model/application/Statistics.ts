import { queryBuilder, type Executor } from "../queryBuilder";

/** A SUM: a decimal string, null when there was nothing to add. */
type Total = string | null;

async function countRows(
  table: "guild" | "user" | "customer_order",
  trx?: Executor | null
): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom(table)
    .select(eb => eb.fn.countAll<number>().as("cnt"))
    .executeTakeFirstOrThrow();
  return row.cnt;
}

/** 所有群組數目 */
export async function countGuilds(trx?: Executor | null): Promise<number> {
  return await countRows("guild", trx);
}

/** 所有會員數 */
export async function countUsers(trx?: Executor | null): Promise<number> {
  return await countRows("user", trx);
}

/** 所有自訂指令數量 */
export async function countCustomerOrders(trx?: Executor | null): Promise<number> {
  return await countRows("customer_order", trx);
}

/** 群組成員的說話次數總和 */
export async function sumSpeakTimes(trx?: Executor | null): Promise<Total> {
  const row = await queryBuilder(trx)
    .selectFrom("guild_members")
    .select(eb => eb.fn.sum<Total>("SpeakTimes").as("times"))
    .executeTakeFirstOrThrow();
  return row.times;
}

/** 歷史文字訊息次數總和 */
export async function sumTextEvents(trx?: Executor | null): Promise<Total> {
  const row = await queryBuilder(trx)
    .selectFrom("total_event_times")
    .select(eb => eb.fn.sum<Total>("TET_TEXT").as("times"))
    .executeTakeFirstOrThrow();
  return row.times;
}

/** 單一用戶在各群組的說話次數總和，以及群組數 */
export async function getMembershipTotals(
  userId: string,
  trx?: Executor | null
): Promise<{ times: Total; cnt: number }> {
  return await queryBuilder(trx)
    .selectFrom("guild_members")
    .select(eb => [eb.fn.sum<Total>("SpeakTimes").as("times"), eb.fn.countAll<number>().as("cnt")])
    .where("UserId", "=", userId)
    .executeTakeFirstOrThrow();
}
