import {
  processQueued,
  saveReplyToken,
  tryDrainBroadcast,
} from "../src/service/system/botEvents/dequeue";
import { handleChatExp } from "../src/service/chatlevel/chatXp/ingest";
import { handleTopicAnalysis } from "../src/service/topic/ingest";
import { DefaultLogger } from "../src/util/Logger";

let running = false;

export async function main(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await processQueued();
  } catch (err) {
    DefaultLogger.error("[EventDequeue]", err);
  } finally {
    running = false;
  }
}

export const __testing = {
  handleChatExp,
  handleTopicAnalysis,
  saveReplyToken,
  tryDrainBroadcast,
};

if (require.main === module) {
  void main().then(() => process.exit(0));
}
