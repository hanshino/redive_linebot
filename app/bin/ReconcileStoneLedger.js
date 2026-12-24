/**
 * 女神石帳本對帳 — checks that the 帳本 agrees with itself, and (with --legacy) with the
 * `inventory` rows it was migrated from.
 *
 *   node bin/ReconcileStoneLedger.js            every player's 餘額 row = the sum of their 分錄,
 *                                               and every 分錄 carries the right 餘額-after
 *   node bin/ReconcileStoneLedger.js --legacy   also: every player's 餘額 = their old
 *                                               SUM(itemAmount) in inventory (itemId 999)
 *
 * --legacy only holds until the first 分錄 written after the migration, so run it with the bot
 * and the worker stopped. Exits 1 when anything disagrees. Read-only.
 */
if (process.env.NODE_ENV !== "production") {
  require("dotenv").config({ path: require("path").resolve(__dirname, "../../.env") });
}

const STONE_ITEM_ID = require("../src/service/stoneItemId");

const ENTRY = "stone_ledger_entry";
const BALANCE = "stone_balance";
const LEGACY_TABLE = "inventory";

const rowsOf = result => result[0];
const text = value => (value === null || value === undefined ? null : String(value));

/**
 * @param {import("knex").Knex} knex
 * @param {{legacy?: boolean, sample?: number}} [options] `sample`: how many offending rows to list
 * @returns {Promise<{ok: boolean, players: number, entries: number, total: string,
 *   balanceMismatches: {count: number, sample: object[]},
 *   runningMismatches: {count: number, sample: object[]},
 *   legacy: null|{players: number, entries: number, total: string, count: number, sample: object[]}}>}
 */
async function reconcile(knex, { legacy = false, sample = 20 } = {}) {
  const [totals] = rowsOf(
    await knex.raw(
      `SELECT (SELECT COUNT(*) FROM ${BALANCE}) AS players,
              (SELECT COUNT(*) FROM ${ENTRY}) AS entries,
              (SELECT COALESCE(SUM(balance), 0) FROM ${BALANCE}) AS total`
    )
  );

  // 餘額 row vs the sum of the player's 分錄, from both sides.
  const balanceSql = `
      FROM (SELECT user_id FROM ${BALANCE} UNION SELECT user_id FROM ${ENTRY}) u
      LEFT JOIN ${BALANCE} b ON b.user_id = u.user_id
      LEFT JOIN (SELECT user_id, SUM(amount) AS total FROM ${ENTRY} GROUP BY user_id) e
             ON e.user_id = u.user_id
     WHERE b.user_id IS NULL OR e.user_id IS NULL OR b.balance <> e.total`;
  const [balanceCount] = rowsOf(await knex.raw(`SELECT COUNT(*) AS n ${balanceSql}`));
  const balanceSample = rowsOf(
    await knex.raw(
      `SELECT u.user_id AS userId, b.balance AS balance, e.total AS entryTotal ${balanceSql}
        ORDER BY u.user_id LIMIT ?`,
      [sample]
    )
  );

  // Each 分錄's 餘額-after vs the running sum of the player's 分錄 up to it.
  const runningSql = `
      FROM (SELECT id, user_id, balance_after,
                   SUM(amount) OVER (PARTITION BY user_id ORDER BY id ROWS UNBOUNDED PRECEDING)
                     AS running
              FROM ${ENTRY}) t
     WHERE t.balance_after <> t.running`;
  const [runningCount] = rowsOf(await knex.raw(`SELECT COUNT(*) AS n ${runningSql}`));
  const runningSample = rowsOf(
    await knex.raw(
      `SELECT t.id AS entryId, t.user_id AS userId, t.balance_after AS balanceAfter,
              t.running AS expected ${runningSql} ORDER BY t.id LIMIT ?`,
      [sample]
    )
  );

  let legacyReport = null;
  if (legacy) {
    const [legacyTotals] = rowsOf(
      await knex.raw(
        `SELECT COUNT(*) AS entries, COUNT(DISTINCT userId) AS players,
                COALESCE(SUM(itemAmount), 0) AS total
           FROM ${LEGACY_TABLE} WHERE itemId = ?`,
        [STONE_ITEM_ID]
      )
    );
    const legacySql = `
        FROM (SELECT userId AS user_id FROM ${LEGACY_TABLE} WHERE itemId = ?
              UNION SELECT user_id FROM ${BALANCE}) u
        LEFT JOIN (SELECT userId, SUM(itemAmount) AS balance
                     FROM ${LEGACY_TABLE} WHERE itemId = ? GROUP BY userId) old
               ON old.userId = u.user_id
        LEFT JOIN ${BALANCE} b ON b.user_id = u.user_id
       WHERE old.userId IS NULL OR b.user_id IS NULL OR b.balance <> old.balance`;
    const [legacyCount] = rowsOf(
      await knex.raw(`SELECT COUNT(*) AS n ${legacySql}`, [STONE_ITEM_ID, STONE_ITEM_ID])
    );
    const legacySample = rowsOf(
      await knex.raw(
        `SELECT u.user_id AS userId, old.balance AS legacyBalance, b.balance AS balance
         ${legacySql} ORDER BY u.user_id LIMIT ?`,
        [STONE_ITEM_ID, STONE_ITEM_ID, sample]
      )
    );
    const count =
      Number(legacyCount.n) +
      (text(legacyTotals.entries) === text(totals.entries) ? 0 : 1) +
      (text(legacyTotals.total) === text(totals.total) ? 0 : 1);
    legacyReport = {
      players: Number(legacyTotals.players),
      entries: Number(legacyTotals.entries),
      total: text(legacyTotals.total),
      playerMismatches: Number(legacyCount.n),
      count,
      sample: legacySample.map(row => ({ ...row })),
    };
  }

  const report = {
    players: Number(totals.players),
    entries: Number(totals.entries),
    total: text(totals.total),
    balanceMismatches: {
      count: Number(balanceCount.n),
      sample: balanceSample.map(r => ({ ...r })),
    },
    runningMismatches: {
      count: Number(runningCount.n),
      sample: runningSample.map(r => ({ ...r })),
    },
    legacy: legacyReport,
  };
  report.ok =
    report.balanceMismatches.count === 0 &&
    report.runningMismatches.count === 0 &&
    (!legacyReport || legacyReport.count === 0);
  return report;
}

module.exports = { reconcile };

/* istanbul ignore next */
if (require.main === module) {
  const mysql = require("../src/util/mysql");
  reconcile(mysql, { legacy: process.argv.includes("--legacy") })
    .then(report => {
      console.log(JSON.stringify(report, null, 2));
      console.log(report.ok ? "RECONCILED" : "MISMATCH");
      process.exitCode = report.ok ? 0 : 1;
    })
    .catch(error => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => mysql.destroy());
}
