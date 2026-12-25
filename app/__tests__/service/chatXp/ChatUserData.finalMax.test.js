const ChatUserData = require("../../../src/model/application/ChatUserData");
const { mysql } = require("../../../src/util/mysql");
const migration = require("../../../migrations/20260925172233_add_final_max_level_reached_at");

afterEach(() => jest.clearAllMocks());

const SELECT = "select * from `chat_user_data` where `user_id` = ? limit ?";

/** A transaction whose SELECT finds `row`. Queries arrive as raw(sql, params). */
function trxFinding(row) {
  return {
    raw: jest.fn(async sql =>
      sql.startsWith("select ") ? [row ? [row] : []] : [{ affectedRows: 1 }]
    ),
  };
}

test("reads all user fields and locks only when a transaction is supplied", async () => {
  const row = {
    prestige_count: 5,
    final_max_level_reached_at: null,
    final_max_level_legacy_order: 1,
  };
  mysql.raw.mockResolvedValueOnce([[row]]);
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
  const knex = require("knex")({ client: "mysql2" });
  try {
    const up = migration
      .up(knex)
      .toSQL()
      .map(q => q.sql);
    expect(up).toEqual([
      "alter table `chat_user_data` add `final_max_level_reached_at` timestamp(3) null, add `final_max_level_legacy_order` int unsigned null",
    ]);
    expect(
      migration
        .down(knex)
        .toSQL()
        .map(q => q.sql)
    ).toEqual([
      "alter table `chat_user_data` drop `final_max_level_reached_at`, drop `final_max_level_legacy_order`",
    ]);
  } finally {
    await knex.destroy();
  }
});
