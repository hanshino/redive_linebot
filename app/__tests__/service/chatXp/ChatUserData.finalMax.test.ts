import { knex as createKnex } from "knex";
import * as ChatUserData from "../../../src/model/application/ChatUserData";
import * as migration from "../../../migrations/20260925172233_add_final_max_level_reached_at";
import { mysql } from "../../../src/util/mysql";
import type { Transaction } from "../../../src/model/queryBuilder";
import { stub } from "../../helpers/partial";

const raw = jest.mocked(mysql.raw);

afterEach(() => jest.clearAllMocks());

const SELECT = "select * from `chat_user_data` where `user_id` = ? limit ?";

/** A transaction whose SELECT finds `row`. Queries arrive as raw(sql, params). */
function trxFinding(row: object | null) {
  const query = jest.fn((sql: string) =>
    Promise.resolve(sql.startsWith("select ") ? [row ? [row] : []] : [{ affectedRows: 1 }])
  );
  const trx: Transaction & { raw: typeof query } = stub({ raw: query });
  return trx;
}

/** The SQL a schema change compiles to. The migrations type it as the promise it also is. */
function sqlOf(change: unknown): string[] {
  const builder = change as { toSQL: () => { sql: string }[] };
  return builder.toSQL().map(q => q.sql);
}

test("reads all user fields and locks only when a transaction is supplied", async () => {
  const row = {
    prestige_count: 5,
    final_max_level_reached_at: null,
    final_max_level_legacy_order: 1,
  };
  raw.mockResolvedValueOnce([[row]]);
  expect(await ChatUserData.findByUserId("Ua")).toBe(row);
  expect(mysql.raw).toHaveBeenCalledWith(SELECT, ["Ua", 1]); // no projection dropping the new field
  const trx = trxFinding(row);
  expect(await ChatUserData.findByUserId("Ua", trx)).toBe(row);
  expect(trx.raw).toHaveBeenCalledTimes(1);
  expect(trx.raw).toHaveBeenCalledWith(`${SELECT} for update`, ["Ua", 1]);
});

test("a new row retains an explicit legacy order without inventing a timestamp", async () => {
  const trx = trxFinding(null);
  await ChatUserData.upsert("Ua", { final_max_level_legacy_order: 1 }, trx);
  expect(trx.raw).toHaveBeenLastCalledWith(
    "insert into `chat_user_data` (`user_id`, `final_max_level_legacy_order`) values (?, ?)",
    ["Ua", 1]
  );
});

test("upsert reads and writes through the supplied transaction, not the global connection", async () => {
  const updates = { current_exp: 130000, final_max_level_reached_at: new Date(1700000000123) };
  const existing = trxFinding({ user_id: "Ua" });
  await ChatUserData.upsert("Ua", updates, existing);
  expect(existing.raw.mock.calls).toEqual([
    [`${SELECT} for update`, ["Ua", 1]],
    [
      "update `chat_user_data` set `current_exp` = ?, `final_max_level_reached_at` = ? where `user_id` = ?",
      [130000, updates.final_max_level_reached_at, "Ua"],
    ],
  ]);

  const missing = trxFinding(null);
  await ChatUserData.upsert("Ub", { current_exp: 90 }, missing);
  expect(missing.raw.mock.calls).toEqual([
    [`${SELECT} for update`, ["Ub", 1]],
    ["insert into `chat_user_data` (`user_id`, `current_exp`) values (?, ?)", ["Ub", 90]],
  ]);
  expect(mysql).not.toHaveBeenCalled();
  expect(mysql.raw).not.toHaveBeenCalled();
});

test("migration adds nullable timestamp and unsigned legacy order without backfill, and drops both", async () => {
  // Compile only: no connection config, migration runner, or database access.
  const knex = createKnex({ client: "mysql2" });
  try {
    const up = sqlOf(migration.up(knex));
    expect(up).toEqual([
      "alter table `chat_user_data` add `final_max_level_reached_at` timestamp(3) null, add `final_max_level_legacy_order` int unsigned null",
    ]);
    expect(sqlOf(migration.down(knex))).toEqual([
      "alter table `chat_user_data` drop `final_max_level_reached_at`, drop `final_max_level_legacy_order`",
    ]);
  } finally {
    await knex.destroy();
  }
});
