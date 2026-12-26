import * as AchievementEngineService from "../src/service/achievement/AchievementEngineService";
import { DefaultLogger } from "../src/util/logger";

export async function main(): Promise<void> {
  DefaultLogger.info("Start achievement batch evaluation");
  try {
    await AchievementEngineService.batchEvaluate();
    DefaultLogger.info("Achievement batch evaluation complete");
  } catch (err) {
    DefaultLogger.error("Achievement batch evaluation failed:", err);
  }
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
