/**
 * 女神石帳本 gets its own storage (docs/plans/stone-ledger.md, step 2).
 *
 *   stone_ledger_entry  分錄: append-only, one row per movement, with the 餘額 after it
 *   stone_balance       餘額: one authoritative row per player
 *
 * Until now 分錄 were `inventory` rows with itemId 999. This migration copies every one of
 * them (amount, note and timestamp kept), maps the note back to a 種類 where it can, builds the
 * 餘額 rows, and refuses to finish unless every player's new 餘額 equals the old SUM(itemAmount).
 *
 * The old rows are left in place: deleting them is a separate, later decision.
 *
 * Run it with the bot and the worker stopped — a 分錄 written to `inventory` after the copy
 * would be lost.
 */
const LEGACY_TABLE = "inventory";
const LEGACY_STONE_ITEM_ID = 999;
const ENTRY = "stone_ledger_entry";
const BALANCE = "stone_balance";

// Notes the 帳本 wrote before it had its own table, and the 種類 each one stands for.
const EXACT = {
  gacha_pickup_cost: ["消耗抽扣除女神石", "message.gacha.pick_up_cost_note"],
  gacha_ensure_cost: ["保證抽扣除女神石", "message.gacha.ensure_cost_note"],
  gacha_europe_cost: ["歐洲抽扣除女神石", "message.gacha.europe_cost_note"],
  gacha_repeat_reward: ["重複角色女神石", "message.gacha.repeat_reward_note"],
  rank_up: ["rank up"],
  race_bet: ["race_bet"],
  race_refund: ["race_refund"],
  race_payout: ["race_payout"],
  janken_bet_escrow: ["janken_bet_escrow"],
  janken_bet_escrow_rollback: ["janken_bet_escrow_rollback"],
  janken_bet_timeout_refund: ["janken_bet_timeout_refund"],
  janken_bounty_claim: ["janken_bounty_claim"],
  janken_auto_bet: ["janken_auto_bet"],
  janken_bet_refund: ["janken_bet_refund"],
  janken_bet_win: ["janken_bet_win"],
  janken_daily_rank_reward: ["janken_daily_rank_reward"],
  janken_season_end_reward: ["janken_season_end_reward"],
  atm_transfer: ["atm"],
  daily_quest: ["daily_quest"],
  daily_quest_weekly: ["daily_quest_weekly"],
  achievement_reward: ["成就獎勵"],
  alchemy_mist: ["alchemy_mist"],
  buy_month_card: ["buy_month_card"],
};

// "<prefix><ref>" notes. Longer prefixes first: a CASE takes the first branch that matches.
const PREFIXED = [
  ["public_market_buy_order_refund_buyer_owned", "public_market:buy_order:refund:buyer_owned:"],
  ["public_market_buy_order_refund_cancel", "public_market:buy_order:refund:cancel:"],
  ["public_market_buy_order_reserve", "public_market:buy_order:reserve:"],
  ["public_market_buy_order_payout", "public_market:buy_order:payout:"],
  ["public_market_buy", "public_market:buy:"],
  ["public_market_sell", "public_market:sell:"],
  ["private_market_buy", "private_market:buy:"],
  ["private_market_sell", "private_market:sell:"],
  ["god_stone_shop_exchange", "god_stone_shop:exchange:"],
  ["weather_protection", "weather_protection:"],
  ["signin_makeup", "signin_makeup:"],
  ["worldboss_season_reward", "worldboss_season_"],
  ["coupon", "coupon:"],
];

// "<ref> daily ration"
const DAILY_RATION_SUFFIX = " daily ration";

// Anything else (no note, notes of retired features, one-off backfills) keeps its note and is
// filed under this 種類.
const LEGACY_KIND = "legacy";

// Grants that may reach a player once per ref; must match ONCE_PER_REF in StoneLedger.js.
const ONCE_KINDS = [
  "worldboss_season_reward",
  "public_market_buy_order_refund_cancel",
  "public_market_buy_order_refund_buyer_owned",
  "public_market_buy_order_payout",
  "public_market_sell",
];

/**
 * Compares on the bytes, so a prefix is matched literally ("_" is not a wildcard) and a note
 * that differs only in case or accent is not taken for a known one.
 */
function noteMapping() {
  const kind = [];
  const ref = [];
  const kindBindings = [];
  const refBindings = [];

  for (const [name, notes] of Object.entries(EXACT)) {
    kind.push(`WHEN BINARY note IN (${notes.map(() => "?").join(", ")}) THEN ?`);
    kindBindings.push(...notes, name);
  }
  for (const [name, prefix] of PREFIXED) {
    const matches = "BINARY LEFT(note, ?) = ? AND CHAR_LENGTH(note) > ?";
    const args = [prefix.length, prefix, prefix.length];
    kind.push(`WHEN ${matches} THEN ?`);
    kindBindings.push(...args, name);
    ref.push(`WHEN ${matches} THEN SUBSTRING(note, ?)`);
    refBindings.push(...args, prefix.length + 1);
  }
  const suffix = "BINARY RIGHT(note, ?) = ? AND CHAR_LENGTH(note) > ?";
  const suffixArgs = [DAILY_RATION_SUFFIX.length, DAILY_RATION_SUFFIX, DAILY_RATION_SUFFIX.length];
  kind.push(`WHEN ${suffix} THEN ?`);
  kindBindings.push(...suffixArgs, "daily_ration");
  ref.push(`WHEN ${suffix} THEN LEFT(note, CHAR_LENGTH(note) - ?)`);
  refBindings.push(...suffixArgs, DAILY_RATION_SUFFIX.length);

  return {
    kindSql: `CASE ${kind.join(" ")} ELSE ? END`,
    kindBindings: [...kindBindings, LEGACY_KIND],
    refSql: `CASE ${ref.join(" ")} ELSE NULL END`,
    refBindings,
  };
}

async function copyLegacyEntries(knex) {
  const { kindSql, kindBindings, refSql, refBindings } = noteMapping();
  // ID order is insertion order; createDTM is not strictly increasing along it.
  await knex.raw(
    `INSERT INTO ${ENTRY} (user_id, amount, balance_after, kind, ref, note, created_at)
     SELECT userId,
            itemAmount,
            SUM(itemAmount) OVER (PARTITION BY userId ORDER BY ID ROWS UNBOUNDED PRECEDING),
            ${kindSql},
            ${refSql},
            note,
            createDTM
       FROM ${LEGACY_TABLE}
      WHERE itemId = ?
      ORDER BY ID`,
    [...kindBindings, ...refBindings, LEGACY_STONE_ITEM_ID]
  );

  // A once-only grant already in the history must block a repeat after the switch. Where the
  // history itself holds a repeat, only the first one carries the key.
  await knex.raw(
    `UPDATE ${ENTRY} e
       JOIN (SELECT MIN(id) AS id
               FROM ${ENTRY}
              WHERE kind IN (${ONCE_KINDS.map(() => "?").join(", ")})
                AND ref IS NOT NULL AND amount > 0
              GROUP BY user_id, kind, ref) first ON first.id = e.id
        SET e.grant_key = e.ref`,
    ONCE_KINDS
  );

  await knex.raw(
    `INSERT INTO ${BALANCE} (user_id, balance)
     SELECT userId, SUM(itemAmount) FROM ${LEGACY_TABLE} WHERE itemId = ? GROUP BY userId`,
    [LEGACY_STONE_ITEM_ID]
  );
}

const firstRow = result => result[0][0];

/** Every player's new 餘額 must equal the old SUM(itemAmount), and nothing may be left over. */
async function assertReconciled(knex) {
  const legacy = firstRow(
    await knex.raw(
      `SELECT COUNT(*) AS entries, COUNT(DISTINCT userId) AS players,
              COALESCE(SUM(itemAmount), 0) AS total
         FROM ${LEGACY_TABLE} WHERE itemId = ?`,
      [LEGACY_STONE_ITEM_ID]
    )
  );
  const entries = firstRow(
    await knex.raw(`SELECT COUNT(*) AS entries, COALESCE(SUM(amount), 0) AS total FROM ${ENTRY}`)
  );
  const balances = firstRow(
    await knex.raw(`SELECT COUNT(*) AS players, COALESCE(SUM(balance), 0) AS total FROM ${BALANCE}`)
  );
  const mismatched = firstRow(
    await knex.raw(
      `SELECT COUNT(*) AS n
         FROM (SELECT userId, SUM(itemAmount) AS balance
                 FROM ${LEGACY_TABLE} WHERE itemId = ? GROUP BY userId) old
         LEFT JOIN ${BALANCE} b ON b.user_id = old.userId
         LEFT JOIN (SELECT user_id, SUM(amount) AS balance FROM ${ENTRY} GROUP BY user_id) e
                ON e.user_id = old.userId
        WHERE b.user_id IS NULL OR e.user_id IS NULL
           OR b.balance <> old.balance OR e.balance <> old.balance`,
      [LEGACY_STONE_ITEM_ID]
    )
  );

  const same = (a, b) => String(a) === String(b);
  const problems = [];
  if (!same(legacy.entries, entries.entries)) problems.push("entry count");
  if (!same(legacy.total, entries.total)) problems.push("entry total");
  if (!same(legacy.players, balances.players)) problems.push("player count");
  if (!same(legacy.total, balances.total)) problems.push("balance total");
  if (Number(mismatched.n) !== 0) problems.push(`${mismatched.n} player balance(s)`);
  if (problems.length > 0) {
    throw new Error(
      `stone ledger migration does not reconcile: ${problems.join(", ")} ` +
        JSON.stringify({ legacy, entries, balances })
    );
  }
}

/**
 * A run that was killed half way leaves the new tables behind, possibly with part of the copy
 * in them (the DDL ends the migration's transaction, so each copy statement commits on its
 * own). Those are cleared so the migration can simply be run again.
 *
 * A 帳本 in use is never dropped from here. A 分錄 the 帳本 itself wrote has a 種類 and no
 * note; a copied row has its note, or no note and the legacy 種類.
 */
async function dropLeftovers(knex) {
  if (await knex.schema.hasTable(ENTRY)) {
    const written = await knex(ENTRY).whereNull("note").whereNot({ kind: LEGACY_KIND }).first("id");
    if (written) {
      throw new Error(
        `${ENTRY} holds 分錄 written after a migration: the 帳本 is in use. Inspect it by hand.`
      );
    }
  }
  await knex.schema.dropTableIfExists(BALANCE);
  await knex.schema.dropTableIfExists(ENTRY);
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  await dropLeftovers(knex);
  await knex.schema.createTable(ENTRY, table => {
    table.bigIncrements("id");
    table.string("user_id", 45).notNullable().comment("LINE User ID");
    table.integer("amount").notNullable().comment("signed: positive = granted");
    table.bigInteger("balance_after").notNullable().comment("the player's 餘額 after this entry");
    table.string("kind", 64).notNullable();
    table.string("ref", 191).nullable().comment("what the entry is about (order id, date, ...)");
    table
      .string("grant_key", 191)
      .nullable()
      .comment("set on a once-only grant; unique per player and kind");
    table.string("note", 255).nullable().comment("rows copied from inventory: the original note");
    table.dateTime("created_at").notNullable().defaultTo(knex.fn.now());

    table.index(["user_id", "created_at"], "idx_stone_entry_user_created");
    table.unique(["user_id", "kind", "grant_key"], { indexName: "uq_stone_entry_grant_once" });
  });
  await knex.schema.createTable(BALANCE, table => {
    table.string("user_id", 45).notNullable().primary().comment("LINE User ID");
    table.bigInteger("balance").notNullable().defaultTo(0);
    table
      .dateTime("updated_at")
      .notNullable()
      .defaultTo(knex.raw("CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP"));

    table.index(["balance"], "idx_stone_balance_balance");
  });

  try {
    await copyLegacyEntries(knex);
    await assertReconciled(knex);
  } catch (error) {
    // DDL is not transactional in MySQL: leave no half-built 帳本 behind.
    await knex.schema.dropTableIfExists(BALANCE);
    await knex.schema.dropTableIfExists(ENTRY);
    throw error;
  }
};

/**
 * Only safe before the new tables have taken a 分錄 of their own: the old `inventory` rows are
 * what is left, and they stop at the moment `up` ran.
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists(BALANCE);
  await knex.schema.dropTableIfExists(ENTRY);
};
