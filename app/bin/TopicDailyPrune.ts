import * as TopicRetention from "../src/service/topic/retention";
import { DefaultLogger } from "../src/util/Logger";

export async function main(): Promise<void> {
  try {
    const { deleted, cutoff } = await TopicRetention.pruneExpired();
    DefaultLogger.info(
      `[TopicDailyPrune] deleted ${String(deleted)} rows with stat_date < ${cutoff} (retention ${String(TopicRetention.RETENTION_DAYS)}d)`
    );
  } catch (err) {
    DefaultLogger.error("[TopicDailyPrune]", err);
  }
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
