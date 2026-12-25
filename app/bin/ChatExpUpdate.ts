import { processQueued } from "../src/service/chatlevel/chatXp/queue";
import { DefaultLogger } from "../src/util/Logger";

let running = false;

export async function main(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await processQueued();
  } catch (err) {
    DefaultLogger.error(err);
  } finally {
    running = false;
  }
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
