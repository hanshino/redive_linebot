import "../src/util/loadEnv";
import { runNightlyStrikes } from "../src/service/worldboss/RaidAutoStrikeService";

export async function main(): Promise<void> {
  await runNightlyStrikes();
}

if (require.main === module) void main().then(() => process.exit(0));
