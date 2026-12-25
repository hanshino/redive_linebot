import * as SubscriptionService from "../src/service/subscription/SubscriptionService";
import { DefaultLogger } from "../src/util/Logger";

export async function main(): Promise<void> {
  const affectedRows = await SubscriptionService.removeExpired();

  DefaultLogger.info(`[CleanExpiredSubscriber] affectedRows: ${String(affectedRows)}`);
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
