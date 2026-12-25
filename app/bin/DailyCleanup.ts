import { runDailyCleanup } from "../src/service/CleanupService";

export async function main(): Promise<void> {
  await runDailyCleanup();
}

if (require.main === module) {
  void main().then(() => process.exit(0));
}
