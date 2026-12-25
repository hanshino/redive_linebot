import * as SubscribeCard from "../../model/subscription/SubscribeCard";
import * as SubscribeUser from "../../model/subscription/SubscribeUser";
import * as UserAutoPreference from "../../model/user/UserAutoPreference";
import { errorInfo } from "../../util/errorInfo";
import { CustomLogger } from "../../util/Logger";

const BATCH_SIZE = 500;

export interface BackfillResult {
  totalProcessed: number;
  totalErrors: number;
  durationMs: number;
}

/**
 * Switches the nightly gacha on for everyone holding a month or season card. A batch that fails is
 * logged and counted; the next one still runs.
 */
export async function enableForSubscribers(): Promise<BackfillResult> {
  const startedAt = Date.now();
  let totalProcessed = 0;
  let totalErrors = 0;

  const holders = await SubscribeUser.listUserIdsNotEnded(
    [SubscribeCard.key.month, SubscribeCard.key.season],
    new Date()
  );
  const userIds = holders.filter(userId => userId !== "");
  const total = String(userIds.length);

  CustomLogger.info(`[BackfillUserAutoPreference] Target: ${total} active subscribers`);

  const batches: string[][] = [];
  for (let i = 0; i < userIds.length; i += BATCH_SIZE) {
    batches.push(userIds.slice(i, i + BATCH_SIZE));
  }

  for (const [index, batch] of batches.entries()) {
    const label = `[BackfillUserAutoPreference] Batch ${String(index + 1)}/${String(batches.length)}`;
    try {
      await UserAutoPreference.enableAutoDailyGacha(batch);
      totalProcessed += batch.length;
      CustomLogger.info(
        `${label}: inserted/updated ${String(batch.length)} rows (total ${String(totalProcessed)}/${total})`
      );
    } catch (error) {
      totalErrors += batch.length;
      CustomLogger.error(`${label} FAILED: ${String(errorInfo(error).message)}`);
    }
  }

  const durationMs = Date.now() - startedAt;
  CustomLogger.info(
    `[BackfillUserAutoPreference] Done. totalProcessed=${String(totalProcessed)} totalErrors=${String(totalErrors)} duration=${String(durationMs)}ms`
  );

  return { totalProcessed, totalErrors, durationMs };
}
