import { consumeAuditQueue } from "../src/service/group/MemberAuditService";
import { DefaultLogger } from "../src/util/Logger";

let running = false;

export async function main(): Promise<void> {
  if (running) return;
  running = true;
  try {
    await consumeAuditQueue();
  } catch (err) {
    DefaultLogger.error("[ConsumeCleanUpMembers]", err);
  } finally {
    running = false;
  }
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
