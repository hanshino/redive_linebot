// How many messages of each type a group member sent this month (`message_record`, keyed by the
// guild_members id), and the monthly totals kept of them (`total_event_times`).
import { queryBuilder, type Executor, type Transaction } from "../queryBuilder";

export type MessageCounter = "MR_TEXT" | "MR_IMAGE" | "MR_STICKER" | "MR_VIDEO" | "MR_UNSEND";

/** @returns false when the member has no row yet */
export async function increment(
  memberId: number,
  counter: MessageCounter,
  trx?: Executor | null
): Promise<boolean> {
  const result = await queryBuilder(trx)
    .updateTable("message_record")
    .set({ MR_MODIFYDTM: new Date() })
    .set(counter, eb => eb(counter, "+", 1))
    .where("ID", "=", memberId)
    .executeTakeFirstOrThrow();
  return result.numUpdatedRows > 0n;
}

/** The member's row, with one message of that type. */
export async function insertFirst(
  memberId: number,
  counter: MessageCounter,
  trx?: Executor | null
): Promise<void> {
  await queryBuilder(trx)
    .insertInto("message_record")
    .values({ ID: memberId, MR_MODIFYDTM: new Date(), [counter]: 1 })
    .execute();
}

/** Stores the sum of every counter as the totals of `month` (YYYYMM). */
export async function archiveTotals(month: string, trx?: Executor | null): Promise<void> {
  await queryBuilder(trx)
    .insertInto("total_event_times")
    .columns(["TET_DATE", "TET_TEXT", "TET_IMAGE", "TET_STICKER", "TET_VIDEO", "TET_UNSEND"])
    .expression(qb =>
      qb
        .selectFrom("message_record")
        .select(eb => [
          eb.val(month).as("date"),
          eb.fn.sum<number>("MR_TEXT").as("textCnt"),
          eb.fn.sum<number>("MR_IMAGE").as("imageCnt"),
          eb.fn.sum<number>("MR_STICKER").as("stickerCnt"),
          eb.fn.sum<number>("MR_VIDEO").as("videoCnt"),
          eb.fn.sum<number>("MR_UNSEND").as("unsendCnt"),
        ])
    )
    .execute();
}

/** Sets every counter of every member to zero. */
export async function resetCounters(trx: Transaction): Promise<void> {
  await queryBuilder(trx)
    .updateTable("message_record")
    .set({
      MR_TEXT: 0,
      MR_IMAGE: 0,
      MR_STICKER: 0,
      MR_VIDEO: 0,
      MR_UNSEND: 0,
      MR_MODIFYDTM: new Date(),
    })
    .execute();
}
