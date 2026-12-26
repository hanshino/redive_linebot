import * as TrialExpiryService from "../src/service/chatlevel/TrialExpiryService";
import { DefaultLogger } from "../src/util/logger";

export async function main(): Promise<void> {
  try {
    await TrialExpiryService.expireActiveTrials();
  } catch (err) {
    DefaultLogger.error("Trial expiry check failed:", err);
  }
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
