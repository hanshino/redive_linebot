import { drainAll } from "../src/service/system/BroadcastDrainService";
import { DefaultLogger } from "../src/util/Logger";

let running = false;

export async function main(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await drainAll();
  } catch (err) {
    DefaultLogger.error("[BroadcastQueueDrainer]", err);
  } finally {
    running = false;
  }
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
