import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";
import type { Knex } from "knex";
import { envText } from "./env";
import { DefaultLogger } from "./Logger";

/** What knex's query events carry about a query. */
interface QueryEvent {
  __knexQueryUid?: string;
  sql?: string;
}

interface CompletedQuery {
  sql: string;
  dur: number;
  errored: boolean;
}

interface ProfilerStore {
  pending: Map<string | undefined, { sql: string; start: number }>;
  completed: CompletedQuery[];
}

export const ENABLED = process.env["QUERY_LOG"] === "1";
const VERBOSE = process.env["QUERY_LOG_VERBOSE"] === "1";
const MIN_COUNT = Number(envText("QUERY_LOG_MIN_COUNT", "1"));
const MIN_TOTAL_MS = Number(envText("QUERY_LOG_MIN_TOTAL_MS", "0"));
const TOP_N = Number(envText("QUERY_LOG_TOP_N", "5"));

export const als = new AsyncLocalStorage<ProfilerStore>();
const attached = new WeakSet<Knex>();

export function attach(knex: Knex): void {
  if (!ENABLED || attached.has(knex)) return;
  attached.add(knex);

  knex.on("query", (q: QueryEvent) => {
    const store = als.getStore();
    if (!store) return;
    store.pending.set(q.__knexQueryUid, {
      sql: q.sql ?? "",
      start: performance.now(),
    });
  });

  knex.on("query-response", (_response: unknown, q: QueryEvent) => {
    finish(q, false);
  });
  knex.on("query-error", (_err: unknown, q: QueryEvent) => {
    finish(q, true);
  });
}

function finish(q: QueryEvent, errored: boolean): void {
  const store = als.getStore();
  if (!store) return;
  const uid = q.__knexQueryUid;
  const pending = store.pending.get(uid);
  if (!pending) return;
  store.pending.delete(uid);
  const dur = performance.now() - pending.start;
  store.completed.push({ sql: pending.sql, dur, errored });
  if (VERBOSE) {
    DefaultLogger.info(
      `[query] +${dur.toFixed(0)}ms ${errored ? "[ERR] " : ""}${shortSql(pending.sql)}`
    );
  }
}

export function run<T>(fn: () => T): T {
  if (!ENABLED) return fn();
  return als.run({ pending: new Map(), completed: [] }, fn);
}

export function emitSummary(label: string): void {
  if (!ENABLED) return;
  const store = als.getStore();
  if (!store) return;
  const queries = store.completed;
  const count = queries.length;
  if (count < MIN_COUNT) return;

  const total = queries.reduce((s, q) => s + q.dur, 0);
  if (total < MIN_TOTAL_MS) return;

  const fpCounts = new Map<string, number>();
  for (const q of queries) {
    const fp = fingerprint(q.sql);
    fpCounts.set(fp, (fpCounts.get(fp) ?? 0) + 1);
  }
  const dups = [...fpCounts.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([fp, n]) => `${shortSql(fp, 60)}×${String(n)}`)
    .join(" | ");

  const top = queries
    .slice()
    .sort((a, b) => b.dur - a.dur)
    .slice(0, TOP_N)
    .map(q => `  ${q.dur.toFixed(0).padStart(4)}ms ${shortSql(q.sql, 100)}`)
    .join("\n");

  DefaultLogger.info(
    `[query] event=${label} count=${String(count)} db=${total.toFixed(0)}ms` +
      (dups !== "" ? ` | dups: ${dups}` : "") +
      `\n${top}`
  );
}

function shortSql(sql: string, n = 120): string {
  const s = sql.replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n) + "…" : s;
}

function fingerprint(sql: string): string {
  return sql
    .replace(/\s+/g, " ")
    .replace(/\b\d+\b/g, "?")
    .trim();
}
