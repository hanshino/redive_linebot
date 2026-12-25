import type { Selectable } from "kysely";
import { errorInfo } from "../../util/errorInfo";
import { dateValue, queryBuilder, type Executor } from "../queryBuilder";
import type { JankenAutoMatchRun as JankenAutoMatchRunTable } from "../schema.generated";

export const ER_DUP_ENTRY = "ER_DUP_ENTRY";

/**
 * 每日自動配對的 durable claim（KTD1）。`run_date` 為 PK，一天一列。
 *
 * 普通 INSERT 搶佔當天的 claim。撞 PK 回 false（當天已在跑或已跑過），其他錯誤原樣 throw。
 * 不用 ON DUPLICATE KEY UPDATE、不看 affected rows。
 * MySQL 的 duplicate-key 只讓該 statement 失敗、不會讓外層交易進入 aborted 狀態，
 * 所以在 trx 內收到 false 後仍可繼續或正常 rollback。
 * @param runDate "YYYY-MM-DD"（Asia/Taipei 曆日）
 * @returns true = 本次搶到
 */
export async function tryClaim(runDate: string, trx?: Executor | null): Promise<boolean> {
  try {
    await queryBuilder(trx)
      .insertInto("janken_auto_match_run")
      .values({ run_date: dateValue(runDate) })
      .execute();
    return true;
  } catch (error) {
    if (errorInfo(error).code === ER_DUP_ENTRY) return false;
    throw error;
  }
}

export async function findByDate(
  runDate: string,
  trx?: Executor | null
): Promise<Selectable<JankenAutoMatchRunTable> | undefined> {
  return await queryBuilder(trx)
    .selectFrom("janken_auto_match_run")
    .selectAll()
    .where("run_date", "=", dateValue(runDate))
    .limit(1)
    .executeTakeFirst();
}
