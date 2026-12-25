// 女神石帳本對帳: checks that the 帳本 agrees with itself, and optionally with the `inventory` rows
// it was migrated from. Read-only. Run by bin/ReconcileStoneLedger.
import * as LedgerModel from "../model/application/StoneLedger";
import type {
  BalanceMismatch,
  LedgerTotals,
  LegacyMismatch,
  Mismatches,
  RunningMismatch,
} from "../model/application/StoneLedger";
import { closePool, type Executor } from "../model/queryBuilder";

interface Report<T> {
  count: number;
  sample: T[];
}

export interface LegacyReport extends Report<LegacyMismatch> {
  players: number;
  entries: number;
  total: string;
  playerMismatches: number;
}

export interface ReconciliationReport {
  players: number;
  entries: number;
  total: string;
  balanceMismatches: Report<BalanceMismatch>;
  runningMismatches: Report<RunningMismatch>;
  legacy: LegacyReport | null;
  ok: boolean;
}

export interface ReconcileOptions {
  /** Also compare with the old `inventory` rows. */
  legacy?: boolean;
  /** How many offending rows to list. */
  sample?: number;
}

function reportOf<T extends object>({ count, sample }: Mismatches<T>): Report<T> {
  return { count: Number(count), sample: sample.map(row => ({ ...row })) };
}

async function reconcileLegacy(
  executor: Executor | null,
  totals: LedgerTotals,
  sample: number
): Promise<LegacyReport> {
  const old = await LedgerModel.legacyTotals(executor);
  const mismatches = reportOf(await LedgerModel.legacyMismatches(sample, executor));
  return {
    players: Number(old.players),
    entries: Number(old.entries),
    total: String(old.total),
    playerMismatches: mismatches.count,
    count:
      mismatches.count +
      (String(old.entries) === String(totals.entries) ? 0 : 1) +
      (String(old.total) === String(totals.total) ? 0 : 1),
    sample: mismatches.sample,
  };
}

/** @param executor what to read through; null for the pool */
export async function reconcile(
  executor: Executor | null,
  { legacy = false, sample = 20 }: ReconcileOptions = {}
): Promise<ReconciliationReport> {
  const totals = await LedgerModel.ledgerTotals(executor);
  const balanceMismatches = reportOf(await LedgerModel.balanceMismatches(sample, executor));
  const runningMismatches = reportOf(await LedgerModel.runningMismatches(sample, executor));
  const legacyReport = legacy ? await reconcileLegacy(executor, totals, sample) : null;

  return {
    players: Number(totals.players),
    entries: Number(totals.entries),
    total: String(totals.total),
    balanceMismatches,
    runningMismatches,
    legacy: legacyReport,
    ok:
      balanceMismatches.count === 0 &&
      runningMismatches.count === 0 &&
      (legacyReport === null || legacyReport.count === 0),
  };
}

/** For a one-off process: reconciles, then closes the database so the process can exit. */
export async function reconcileAndClose(options: ReconcileOptions): Promise<ReconciliationReport> {
  try {
    return await reconcile(null, options);
  } finally {
    await closePool();
  }
}
