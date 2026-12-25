import { resetMonthlyRecords } from "../src/service/system/MonthlyResetService";
import { CustomLogger, DefaultLogger } from "../src/util/Logger";

export async function main(): Promise<void> {
  try {
    await resetMonthlyRecords();
    CustomLogger.info({ message: "每月次數已重置" });
  } catch (e) {
    DefaultLogger.error("[MonthlyReset]", e);
    CustomLogger.info({ message: e, alert: true });
  }
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
