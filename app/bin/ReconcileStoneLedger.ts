/**
 * 女神石帳本對帳 — checks that the 帳本 agrees with itself, and (with --legacy) with the
 * `inventory` rows it was migrated from.
 *
 *   node bin/ReconcileStoneLedger.js            every player's 餘額 row = the sum of their 分錄,
 *                                               and every 分錄 carries the right 餘額-after
 *   node bin/ReconcileStoneLedger.js --legacy   also: every player's 餘額 = their old
 *                                               SUM(itemAmount) in inventory (itemId 999)
 *
 * That is the compiled file in the image; from the source tree, run the .ts with `npx tsx`.
 *
 * --legacy only holds until the first 分錄 written after the migration, so run it with the bot
 * and the worker stopped. Exits 1 when anything disagrees. Read-only.
 */
import "../src/util/loadEnv";
import { reconcile, reconcileAndClose } from "../src/service/stone/StoneLedgerReconciliation";
import { DefaultLogger } from "../src/util/Logger";

export { reconcile };

export async function runCli(args: readonly string[]): Promise<void> {
  try {
    const report = await reconcileAndClose({ legacy: args.includes("--legacy") });
    // The report is this command's output, not a log line: whoever runs it reads the last word.
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.stdout.write(`${report.ok ? "RECONCILED" : "MISMATCH"}\n`);
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    DefaultLogger.error("Stone ledger reconciliation failed:", error);
    process.exitCode = 1;
  }
}

if (require.main === module) void runCli(process.argv);
