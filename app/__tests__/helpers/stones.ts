/**
 * Test access to the 女神石帳本 tables, for suites that need a player to start with a 餘額 or
 * want to look at the 分錄 a flow wrote. Production code goes through src/service/stone/StoneLedgerService.
 */
import type { Knex } from "knex";

const ENTRY = "stone_ledger_entry";
const BALANCE = "stone_balance";

export interface Stones {
  /** Gives `userId` `amount` 女神石 as one 分錄 of 種類 "test_seed" (may be negative). */
  seed: (userId: string, amount: number) => Promise<void>;
  /** The player's 分錄, oldest first; `where` narrows it, e.g. `{ kind: "race_bet" }`. */
  entries: (userId: string, where?: Record<string, unknown>) => Knex.QueryBuilder;
  /** Every 分錄 of one 種類, across players. */
  entriesOfKind: (kind: string) => Knex.QueryBuilder;
  balance: (userId: string) => Promise<number>;
  /** Forgets the given players, or everyone when called without ids. */
  clear: (userIds?: readonly string[]) => Promise<void>;
}

export function stones(knex: Knex): Stones {
  async function balanceOf(userId: string): Promise<number | null> {
    const row: { balance: number | string } | undefined = await knex(BALANCE)
      .where({ user_id: userId })
      .first("balance");
    return row ? Number(row.balance) : null;
  }

  return {
    async seed(userId, amount) {
      const before = await balanceOf(userId);
      const balanceAfter = (before ?? 0) + amount;
      if (before === null) await knex(BALANCE).insert({ user_id: userId, balance: balanceAfter });
      else await knex(BALANCE).where({ user_id: userId }).update({ balance: balanceAfter });
      await knex(ENTRY).insert({
        user_id: userId,
        amount,
        balance_after: balanceAfter,
        kind: "test_seed",
      });
    },

    entries(userId, where = {}) {
      return knex(ENTRY)
        .where({ user_id: userId, ...where })
        .orderBy("id");
    },

    entriesOfKind(kind) {
      return knex(ENTRY).where({ kind }).orderBy("id");
    },

    async balance(userId) {
      return (await balanceOf(userId)) ?? 0;
    },

    async clear(userIds) {
      const scoped = (query: Knex.QueryBuilder): Knex.QueryBuilder =>
        userIds ? query.whereIn("user_id", userIds) : query;
      await scoped(knex(ENTRY)).del();
      await scoped(knex(BALANCE)).del();
    },
  };
}
