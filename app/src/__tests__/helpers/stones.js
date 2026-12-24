/**
 * Test access to the 女神石帳本 tables, for suites that need a player to start with a 餘額 or
 * want to look at the 分錄 a flow wrote. Production code goes through src/service/StoneLedger.js.
 */
const ENTRY = "stone_ledger_entry";
const BALANCE = "stone_balance";

module.exports = function stones(knex) {
  return {
    /** Gives `userId` `amount` 女神石 as one 分錄 of 種類 "test_seed" (may be negative). */
    async seed(userId, amount) {
      const row = await knex(BALANCE).where({ user_id: userId }).first("balance");
      const balanceAfter = Number(row ? row.balance : 0) + amount;
      if (row) await knex(BALANCE).where({ user_id: userId }).update({ balance: balanceAfter });
      else await knex(BALANCE).insert({ user_id: userId, balance: balanceAfter });
      await knex(ENTRY).insert({
        user_id: userId,
        amount,
        balance_after: balanceAfter,
        kind: "test_seed",
      });
    },

    /** The player's 分錄, oldest first; `where` narrows it, e.g. `{ kind: "race_bet" }`. */
    entries(userId, where = {}) {
      return knex(ENTRY)
        .where({ user_id: userId, ...where })
        .orderBy("id");
    },

    /** Every 分錄 of one 種類, across players. */
    entriesOfKind(kind) {
      return knex(ENTRY).where({ kind }).orderBy("id");
    },

    async balance(userId) {
      const row = await knex(BALANCE).where({ user_id: userId }).first("balance");
      return row ? Number(row.balance) : 0;
    },

    /** Forgets the given players, or everyone when called without ids. */
    async clear(userIds) {
      const scoped = query => (userIds ? query.whereIn("user_id", userIds) : query);
      await scoped(knex(ENTRY)).del();
      await scoped(knex(BALANCE)).del();
    },
  };
};
