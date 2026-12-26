import * as TitleDeliveryService from "../src/service/achievement/TitleDeliveryService";
import { DefaultLogger } from "../src/util/logger";

export async function main(): Promise<void> {
  DefaultLogger.info("Start title delivery");
  try {
    await TitleDeliveryService.deliverTitles();
    DefaultLogger.info("Title delivery complete");
  } catch (err) {
    DefaultLogger.error("Title delivery failed:", err);
    throw err;
  }
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
