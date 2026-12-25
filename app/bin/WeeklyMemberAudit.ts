import { queueAudit } from "../src/service/group/MemberAuditService";

export async function main(): Promise<void> {
  await queueAudit();
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
