// The typed query builder. Kysely builds the SQL and checks it against schema.generated.ts;
// the query itself still runs through the knex connection in util/mysql. That keeps one pool and
// one timezone / big-number configuration, keeps knex's query events firing for queryProfiler,
// and lets a query join a transaction that knex opened: pass that transaction in.
//
// Transactions are opened with `transaction` below (knex underneath), never with Kysely.
import type { Knex } from "knex";
import {
  Kysely,
  MysqlAdapter,
  MysqlIntrospector,
  MysqlQueryCompiler,
  sql,
  type CompiledQuery,
  type DatabaseConnection,
  type Driver,
  type QueryResult,
  type RawBuilder,
} from "kysely";
import { mysql } from "../util/mysql";
import type { DB } from "./schema.generated";

export type Transaction = Knex.Transaction;
/** What a query runs on: the pool, or a transaction a caller opened. */
export type Executor = Knex | Knex.Transaction;
/** A BIGINT key as callers hold it: mysql2 returns a number or, past 2^53, a string. */
export type Id = number | string;

interface OkPacket {
  insertId?: number | string;
  affectedRows: number;
  changedRows?: number;
}

function isOkPacket(value: unknown): value is OkPacket {
  return typeof value === "object" && value !== null && "affectedRows" in value;
}

class KnexConnection implements DatabaseConnection {
  public constructor(private readonly executor: Executor) {}

  public async executeQuery<R>(query: CompiledQuery): Promise<QueryResult<R>> {
    const response: unknown = await this.executor.raw(query.sql, [
      ...query.parameters,
    ] as Knex.RawBinding[]);
    const result: unknown = Array.isArray(response) ? response[0] : response;
    if (!isOkPacket(result)) return { rows: Array.isArray(result) ? (result as R[]) : [] };
    const insertId = String(result.insertId ?? 0);
    return {
      rows: [],
      numAffectedRows: BigInt(result.affectedRows),
      ...(result.changedRows === undefined ? {} : { numChangedRows: BigInt(result.changedRows) }),
      ...(insertId === "0" ? {} : { insertId: BigInt(insertId) }),
    };
  }

  public streamQuery<R>(): AsyncIterableIterator<QueryResult<R>> {
    throw new Error("Streaming is not supported: the query builder runs through knex.");
  }
}

class KnexDriver implements Driver {
  private readonly connection: KnexConnection;

  public constructor(executor: Executor) {
    this.connection = new KnexConnection(executor);
  }

  public init(): Promise<void> {
    return Promise.resolve();
  }

  public acquireConnection(): Promise<DatabaseConnection> {
    return Promise.resolve(this.connection);
  }

  public beginTransaction(): Promise<void> {
    return Promise.reject(
      new Error("Open the transaction with knex and pass it to queryBuilder(trx).")
    );
  }

  public commitTransaction(): Promise<void> {
    return Promise.resolve();
  }

  public rollbackTransaction(): Promise<void> {
    return Promise.resolve();
  }

  public releaseConnection(): Promise<void> {
    return Promise.resolve();
  }

  public destroy(): Promise<void> {
    return Promise.resolve();
  }
}

/**
 * Runs `work` in one transaction: committed when it resolves, rolled back when it throws.
 * This is how a service opens a transaction; it passes `trx` to every model call inside.
 */
export async function transaction<T>(work: (trx: Transaction) => Promise<T>): Promise<T> {
  return await mysql.transaction(work);
}

/**
 * Ends the connection pool, so a script run from the command line can exit. Nothing in this
 * process can query afterwards.
 */
export async function closePool(): Promise<void> {
  await mysql.destroy();
}

/**
 * A calendar day for a DATE column, bound as its text. A Date would be sent with its time of day,
 * in the connection's zone.
 * @param date YYYY-MM-DD
 */
export function dateValue(date: string): RawBuilder<Date> {
  return sql<Date>`${date}`;
}

/**
 * A value an admin request carried, bound as it came: MySQL decides whether the column takes it.
 */
export function bound<T>(value: unknown): RawBuilder<T> {
  return sql<T>`${value}`;
}

const builders = new WeakMap<object, Kysely<DB>>();

/**
 * The query builder for `trx`, or for the pool when there is none.
 */
export function queryBuilder(trx?: Executor | null): Kysely<DB> {
  const executor: Executor = trx ?? mysql;
  let builder = builders.get(executor);
  if (!builder) {
    builder = new Kysely<DB>({
      dialect: {
        createAdapter: () => new MysqlAdapter(),
        createDriver: () => new KnexDriver(executor),
        createIntrospector: db => new MysqlIntrospector(db),
        createQueryCompiler: () => new MysqlQueryCompiler(),
      },
    });
    builders.set(executor, builder);
  }
  return builder;
}
