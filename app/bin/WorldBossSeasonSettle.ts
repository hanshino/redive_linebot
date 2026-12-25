import "../src/util/loadEnv";
import * as service from "../src/service/worldboss/WorldBossSeasonService";
import type { SettlementResult } from "../src/service/worldboss/WorldBossSeasonService";
import { DefaultLogger } from "../src/util/Logger";

export async function main(): Promise<SettlementResult[]> {
  const results = await service.settleExpiredSeasons();
  if (results.length > 0) {
    DefaultLogger.info(`World boss season settle: ${JSON.stringify(results)}`);
  }
  return results;
}

export async function runCli(mainFn: () => Promise<unknown> = main): Promise<void> {
  try {
    await mainFn();
  } catch (error) {
    DefaultLogger.error("World boss season settle failed:", error);
    process.exitCode = 1;
  }
}

if (require.main === module) void runCli();
