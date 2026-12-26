// The SQL of the 女神石帳本: `stone_ledger_entry` (分錄, append-only) and `stone_balance` (one
// 餘額 row per player). This is the only file that may name those tables (eslint.config.js).
//
// Only src/service/stone/StoneLedgerService may call the functions that write or lock: it holds the rules
// (餘額 lock, once-only grants, never below zero). Going around it breaks the 帳本.
import { sql, type Insertable, type RawBuilder, type Selectable } from "kysely";
import { queryBuilder, type Executor, type Id } from "../queryBuilder";
import type { StoneLedgerEntry } from "../schema.generated";

/** A BIGINT or a SUM: a number, or a string where mysql2 cannot be exact. */
export type Amount = number | string;

export interface BalanceRow {
  balance: Amount;
}

export type NewEntry = Pick<
  Insertable<StoneLedgerEntry>,
  "user_id" | "amount" | "balance_after" | "kind" | "ref" | "grant_key"
>;

/** Creates the player's 餘額 row at 0; a row that exists is left as it is, but locked. */
export async function openBalance(userId: string, trx: Executor): Promise<void> {
  await queryBuilder(trx)
    .insertInto("stone_balance")
    .values({ user_id: userId, balance: 0 })
    .onDuplicateKeyUpdate({ user_id: sql<string>`user_id` })
    .execute();
}

/** Unlocked read. */
export async function findBalance(
  userId: string,
  trx?: Executor | null
): Promise<BalanceRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("stone_balance")
    .select("balance")
    .where("user_id", "=", userId)
    .limit(1)
    .executeTakeFirst();
}

export async function findBalanceForUpdate(
  userId: string,
  trx: Executor
): Promise<BalanceRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("stone_balance")
    .select("balance")
    .where("user_id", "=", userId)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
}

export async function updateBalance(userId: string, balance: number, trx: Executor): Promise<void> {
  await queryBuilder(trx)
    .updateTable("stone_balance")
    .set({ balance })
    .where("user_id", "=", userId)
    .execute();
}

export async function insertEntry(entry: NewEntry, trx: Executor): Promise<void> {
  await queryBuilder(trx).insertInto("stone_ledger_entry").values(entry).execute();
}

/** The 分錄 of a once-only grant, if this player already has it. */
export async function findGrant(
  userId: string,
  kind: string,
  grantKey: string,
  trx: Executor
): Promise<{ id: Id } | undefined> {
  return await queryBuilder(trx)
    .selectFrom("stone_ledger_entry")
    .select("id")
    .where("user_id", "=", userId)
    .where("kind", "=", kind)
    .where("grant_key", "=", grantKey)
    .limit(1)
    .executeTakeFirst();
}

/** Highest 餘額 first. */
export async function topBalances(
  limit: number,
  trx?: Executor | null
): Promise<{ userId: string; amount: Amount }[]> {
  return await queryBuilder(trx)
    .selectFrom("stone_balance")
    .select(["user_id as userId", "balance as amount"])
    .orderBy("balance", "desc")
    .limit(limit)
    .execute();
}

export async function countRicherThan(balance: number, trx?: Executor | null): Promise<number> {
  const row = await queryBuilder(trx)
    .selectFrom("stone_balance")
    .select(eb => eb.fn.countAll().as("n"))
    .where("balance", ">", balance)
    .executeTakeFirst();
  return Number(row?.n) || 0;
}

/** The player's signed total per 種類, from `start` (inclusive) to `end` (exclusive). */
export async function sumByKind(
  userId: string,
  { start, end }: { start: Date; end: Date },
  trx?: Executor | null
): Promise<{ kind: string; amount: Amount }[]> {
  return await queryBuilder(trx)
    .selectFrom("stone_ledger_entry")
    .select(eb => ["kind", eb.fn.sum<Amount>("amount").as("amount")])
    .where("user_id", "=", userId)
    .where("created_at", ">=", start)
    .where("created_at", "<", end)
    .groupBy("kind")
    .execute();
}

export interface MonthFlow {
  /** YYYY-MM */
  month: string;
  income: Amount;
  spent: Amount;
}

/** What came in and went out each month that has a 分錄, oldest first. */
export async function flowByMonth(userId: string, trx?: Executor | null): Promise<MonthFlow[]> {
  return await rowsOf(
    sql<MonthFlow>`SELECT DATE_FORMAT(created_at, '%Y-%m') AS month,
              SUM(GREATEST(amount, 0)) AS income,
              SUM(GREATEST(-amount, 0)) AS spent
         FROM stone_ledger_entry
        WHERE user_id = ${userId}
        GROUP BY month
        ORDER BY month`,
    trx
  );
}

export type EntryRow = Pick<
  Selectable<StoneLedgerEntry>,
  "id" | "amount" | "balance_after" | "kind" | "ref" | "note" | "created_at"
>;

export interface EntryQuery {
  /** inclusive */
  start: Date;
  /** exclusive */
  end: Date;
  /** Only these 種類, or with `except` every other one. */
  kinds?: { list: readonly string[]; except: boolean } | undefined;
  /** Only 分錄 older than this one. */
  before?: Id | undefined;
  limit: number;
}

/** A player's 分錄, newest first. Zero amounts moved nothing and are left out. */
export async function listEntries(
  userId: string,
  { start, end, kinds, before, limit }: EntryQuery,
  trx?: Executor | null
): Promise<EntryRow[]> {
  let query = queryBuilder(trx)
    .selectFrom("stone_ledger_entry")
    .select(["id", "amount", "balance_after", "kind", "ref", "note", "created_at"])
    .where("user_id", "=", userId)
    .where("created_at", ">=", start)
    .where("created_at", "<", end)
    .where("amount", "<>", 0);
  if (kinds) query = query.where("kind", kinds.except ? "not in" : "in", kinds.list);
  if (before !== undefined) query = query.where("id", "<", before);
  return await query.orderBy("id", "desc").limit(limit).execute();
}

// --- Reconciliation (src/service/stone/StoneLedgerReconciliationService): read-only whole-table checks. ---

export interface LedgerTotals {
  players: Amount;
  entries: Amount;
  total: Amount;
}

/** `count`: every offending row; `sample`: the first few of them. */
export interface Mismatches<T> {
  count: Amount;
  sample: T[];
}

export interface BalanceMismatch {
  userId: string;
  balance: Amount | null;
  entryTotal: Amount | null;
}

export interface RunningMismatch {
  entryId: Id;
  userId: string;
  balanceAfter: Amount;
  expected: Amount;
}

async function rowsOf<T>(query: RawBuilder<T>, trx?: Executor | null): Promise<T[]> {
  return (await query.execute(queryBuilder(trx))).rows;
}

/** For an aggregate without GROUP BY, which always answers one row. */
async function onlyRow<T>(query: RawBuilder<T>, trx?: Executor | null): Promise<T> {
  const [row] = await rowsOf(query, trx);
  if (row === undefined) throw new Error("StoneLedger: an aggregate query returned no row");
  return row;
}

export async function ledgerTotals(trx?: Executor | null): Promise<LedgerTotals> {
  return await onlyRow(
    sql<LedgerTotals>`SELECT (SELECT COUNT(*) FROM stone_balance) AS players,
              (SELECT COUNT(*) FROM stone_ledger_entry) AS entries,
              (SELECT COALESCE(SUM(balance), 0) FROM stone_balance) AS total`,
    trx
  );
}

/** 餘額 row vs the sum of the player's 分錄, from both sides. */
export async function balanceMismatches(
  limit: number,
  trx?: Executor | null
): Promise<Mismatches<BalanceMismatch>> {
  const from = sql`
      FROM (SELECT user_id FROM stone_balance UNION SELECT user_id FROM stone_ledger_entry) u
      LEFT JOIN stone_balance b ON b.user_id = u.user_id
      LEFT JOIN (SELECT user_id, SUM(amount) AS total FROM stone_ledger_entry GROUP BY user_id) e
             ON e.user_id = u.user_id
     WHERE b.user_id IS NULL OR e.user_id IS NULL OR b.balance <> e.total`;
  const { n } = await onlyRow(sql<{ n: Amount }>`SELECT COUNT(*) AS n ${from}`, trx);
  const sample = await rowsOf(
    sql<BalanceMismatch>`SELECT u.user_id AS userId, b.balance AS balance, e.total AS entryTotal ${from}
        ORDER BY u.user_id LIMIT ${limit}`,
    trx
  );
  return { count: n, sample };
}

/** Each 分錄's 餘額-after vs the running sum of the player's 分錄 up to it. */
export async function runningMismatches(
  limit: number,
  trx?: Executor | null
): Promise<Mismatches<RunningMismatch>> {
  const from = sql`
      FROM (SELECT id, user_id, balance_after,
                   SUM(amount) OVER (PARTITION BY user_id ORDER BY id ROWS UNBOUNDED PRECEDING)
                     AS running
              FROM stone_ledger_entry) t
     WHERE t.balance_after <> t.running`;
  const { n } = await onlyRow(sql<{ n: Amount }>`SELECT COUNT(*) AS n ${from}`, trx);
  const sample = await rowsOf(
    sql<RunningMismatch>`SELECT t.id AS entryId, t.user_id AS userId, t.balance_after AS balanceAfter,
              t.running AS expected ${from} ORDER BY t.id LIMIT ${limit}`,
    trx
  );
  return { count: n, sample };
}
