import { pruneEvents } from "../src/service/chatlevel/chatXp/retention";
import { DefaultLogger } from "../src/util/Logger";

export async function main(): Promise<void> {
  try {
    const { deleted, days } = await pruneEvents();
    DefaultLogger.info(
      `[ChatExpEventsPrune] deleted ${String(deleted)} rows older than ${String(days)}d`
    );
  } catch (err) {
    DefaultLogger.error("[ChatExpEventsPrune]", err);
  }
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
