import "../src/util/loadEnv";
import * as JankenRewardService from "../src/service/janken/JankenRewardService";
import { DefaultLogger } from "../src/util/Logger";

export function computeRewardDate(now = new Date()): string {
  // Shift to Asia/Taipei (UTC+8), then subtract one day to get "yesterday in TPE".
  // Uses UTC arithmetic only — independent of the runner's local TZ.
  const tpeMs = now.getTime() + 8 * 60 * 60 * 1000;
  const tpe = new Date(tpeMs);
  tpe.setUTCDate(tpe.getUTCDate() - 1);
  return tpe.toISOString().slice(0, 10);
}

export async function main(): Promise<void> {
  const date = computeRewardDate();
  DefaultLogger.info(`[JankenDailyRewards] running for ${date}`);
  const result = await JankenRewardService.payoutDaily(date);
  DefaultLogger.info(`[JankenDailyRewards] done: ${JSON.stringify(result)}`);
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error: unknown) => {
      DefaultLogger.error("[JankenDailyRewards] failed", error);
      process.exit(1);
    });
}
