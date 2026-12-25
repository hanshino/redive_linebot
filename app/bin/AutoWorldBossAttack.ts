import "../src/util/loadEnv";
import { runNightlyAttacks } from "../src/service/worldboss/WorldBossAutoAttackService";
import { errorInfo } from "../src/util/errorInfo";
import { DefaultLogger } from "../src/util/Logger";

export {
  attackForUser,
  loadTargets,
  pickLowestHpRound,
} from "../src/service/worldboss/WorldBossAutoAttackService";

let running = false;

export async function main(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await runNightlyAttacks();
  } catch (error) {
    DefaultLogger.error(
      `[AutoWorldBossAttack] top-level error: ${String(errorInfo(error).message)}`
    );
  }
  running = false;
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
