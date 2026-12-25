import * as Guild from "../model/application/Guild";
import * as MessageRecord from "../model/application/MessageRecord";
import { transaction } from "../model/queryBuilder";

/** Adds this month's message counts to the history, then starts every counter from zero again. */
export async function resetMonthlyRecords(): Promise<void> {
  const now = new Date();
  const month = `${String(now.getFullYear())}${String(now.getMonth() + 1).padStart(2, "0")}`;
  await MessageRecord.archiveTotals(month);

  await transaction(async trx => {
    await Guild.resetSpeakTimes(trx);
    await MessageRecord.resetCounters(trx);
  });
}
