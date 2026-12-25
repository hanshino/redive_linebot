import * as DailyQuestService from "../src/service/quest/DailyQuestService";
import type { RunResult } from "../src/service/quest/DailyQuestService";
import { errorCodeText } from "../src/util/errorInfo";
import { DefaultLogger } from "../src/util/Logger";

let running = false;

/** @returns nothing when the previous run is still going */
export async function main(): Promise<RunResult | undefined> {
  if (running) return undefined;
  running = true;
  try {
    DefaultLogger.info("[DailyQuest] Start");
    const result = await DailyQuestService.run();
    DefaultLogger.info(
      [
        `[DailyQuest] End activated=${String(result.activated)}`,
        `processed=${String(result.processed)}`,
        `rewarded=${String(result.rewarded)}`,
        `weekly=${String(result.weeklyRewarded)}`,
        `failed=${String(result.failed)}`,
      ].join(" ")
    );
    return result;
  } finally {
    running = false;
  }
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error: unknown) => {
      DefaultLogger.error(`[DailyQuest] fatal code=${errorCodeText(error)}`);
      process.exit(1);
    });
}
