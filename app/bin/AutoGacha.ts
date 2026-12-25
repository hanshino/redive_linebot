import { runNightlyDraws } from "../src/service/gacha/AutoGachaService";
import { errorInfo } from "../src/util/errorInfo";
import { DefaultLogger } from "../src/util/Logger";

export {
  costForMode,
  drawForUser,
  loadTargets,
  optsForMode,
  runBatched,
  summarizeRewards,
} from "../src/service/gacha/AutoGachaService";

let running = false;

export async function main(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await runNightlyDraws();
  } catch (error) {
    DefaultLogger.error(`[AutoGacha] top-level error: ${String(errorInfo(error).message)}`);
  }
  running = false;
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
