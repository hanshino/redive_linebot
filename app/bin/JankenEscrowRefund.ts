import "../src/util/loadEnv";
import * as JankenService from "../src/service/janken/JankenService";
import { DefaultLogger } from "../src/util/logger";

export async function main(): Promise<void> {
  DefaultLogger.info("[JankenEscrowRefund] running");
  const result = await JankenService.refundStaleEscrows();
  DefaultLogger.info(`[JankenEscrowRefund] done: ${JSON.stringify(result)}`);
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error: unknown) => {
      DefaultLogger.error("[JankenEscrowRefund] failed", error);
      process.exit(1);
    });
}
