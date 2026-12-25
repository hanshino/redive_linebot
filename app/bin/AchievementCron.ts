import * as AchievementEngine from "../src/service/achievement/AchievementEngine";
import { DefaultLogger } from "../src/util/Logger";

export async function main(): Promise<void> {
  DefaultLogger.info("Start achievement batch evaluation");
  try {
    await AchievementEngine.batchEvaluate();
    DefaultLogger.info("Achievement batch evaluation complete");
  } catch (err) {
    DefaultLogger.error("Achievement batch evaluation failed:", err);
  }
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
