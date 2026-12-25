import "../src/util/loadEnv";
import * as AutoGachaBackfillService from "../src/service/AutoGachaBackfillService";
import type { BackfillResult } from "../src/service/AutoGachaBackfillService";
import { errorInfo } from "../src/util/errorInfo";
import { CustomLogger } from "../src/util/Logger";

export async function main(): Promise<BackfillResult> {
  return await AutoGachaBackfillService.enableForSubscribers();
}

if (require.main === module) {
  main()
    .then(({ totalErrors }) => process.exit(totalErrors > 0 ? 1 : 0))
    .catch((error: unknown) => {
      CustomLogger.error(
        `[BackfillUserAutoPreference] Fatal error: ${String(errorInfo(error).message)}`,
        error
      );
      process.exit(1);
    });
}
