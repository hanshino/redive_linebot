// Topic-analysis aggregation cron: counts the queued chat messages into topic_daily
// (see src/service/topic/aggregation.ts).
//
// Why a separate cron and not inline in EventDequeue: jieba is CPU work and
// EventDequeue's path also lands reply tokens / drains broadcasts — keeping the
// heavy lifting behind its own queue + kill-switch isolates the reply-critical
// path.
import * as TopicAggregation from "../src/service/topic/aggregation";
import { DefaultLogger } from "../src/util/Logger";

let running = false;

export async function main(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await TopicAggregation.processQueued();
  } catch (err) {
    DefaultLogger.error(err);
  } finally {
    running = false;
  }
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
