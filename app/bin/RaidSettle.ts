import "../src/util/loadEnv";
import { openNextEvent } from "../src/service/worldboss/RaidAutoOpenService";
import { settleFinishedBosses } from "../src/service/worldboss/RaidSettlementService";
import { DefaultLogger } from "../src/util/logger";

/** Pays for finished bosses, then opens next month's event when that is switched on. */
export async function main(): Promise<void> {
  const settled = await settleFinishedBosses();
  if (settled.length > 0) DefaultLogger.info(`Raid settle: ${JSON.stringify(settled)}`);
  const eventId = await openNextEvent();
  if (eventId !== null) DefaultLogger.info(`Raid event opened: ${String(eventId)}`);
}

if (require.main === module) void main().then(() => process.exit(0));
