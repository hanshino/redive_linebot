// 女神石帳本對帳: checks that the 帳本 agrees with itself. Read-only. Run by bin/ReconcileStoneLedger.
import * as LedgerModel from "../../model/stone/StoneLedger";
import type { BalanceMismatch, Mismatches, RunningMismatch } from "../../model/stone/StoneLedger";
import { closePool, type Executor } from "../../model/queryBuilder";

interface Report<T> {
  count: number;
  sample: T[];
}

export interface ReconciliationReport {
  players: number;
  entries: number;
  total: string;
  balanceMismatches: Report<BalanceMismatch>;
  runningMismatches: Report<RunningMismatch>;
  ok: boolean;
}

export interface ReconcileOptions {
  /** How many offending rows to list. */
  sample?: number;
}

function reportOf<T extends object>({ count, sample }: Mismatches<T>): Report<T> {
  return { count: Number(count), sample: sample.map(row => ({ ...row })) };
}

/** @param executor what to read through; null for the pool */
export async function reconcile(
  executor: Executor | null,
  { sample = 20 }: ReconcileOptions = {}
): Promise<ReconciliationReport> {
  const totals = await LedgerModel.ledgerTotals(executor);
  const balanceMismatches = reportOf(await LedgerModel.balanceMismatches(sample, executor));
  const runningMismatches = reportOf(await LedgerModel.runningMismatches(sample, executor));

  return {
    players: Number(totals.players),
    entries: Number(totals.entries),
    total: String(totals.total),
    balanceMismatches,
    runningMismatches,
    ok: balanceMismatches.count === 0 && runningMismatches.count === 0,
  };
}

/** For a one-off process: reconciles, then closes the database so the process can exit. */
export async function reconcileAndClose(): Promise<ReconciliationReport> {
  try {
    return await reconcile(null);
  } finally {
    await closePool();
  }
}
