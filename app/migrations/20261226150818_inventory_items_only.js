/**
 * `inventory` holds 物品 only, one row per player and item.
 *
 * Gone are the itemId 999 rows, the 女神石 history that 20261224210758 copied to
 * stone_ledger_entry, and repeats of an item a player already has: the oldest row stays. A
 * rank-up has always updated every row of the item, so repeats carry the same star.
 *
 * The rows to keep are copied to a new table that then takes the old one's place, which is much
 * faster than deleting most of the table while the bot waits. The old table is whole until the
 * swap. After a run that was killed, clear knex's lock (`knex migrate:unlock`) and run it again. Run it with the bot and the worker
 * stopped, as a deploy does: a row written during the copy would be lost.
 */
const TABLE = "inventory";
const NEXT = "inventory_next";
const OLD = "inventory_old";
const LEGACY_STONE_ITEM_ID = 999;

exports.config = { transaction: false };

const firstRow = result => result[0][0];

/** Refuses to go on unless every player's old rows are in the 帳本: count, total and checksum. */
async function assertCopied(knex) {
  const digest = (amount, time) =>
    `COUNT(*) AS c, SUM(${amount}) AS s, SUM(CRC32(CONCAT_WS('|', ${amount}, ${time}, note))) AS x`;
  // A 分錄 the 帳本 wrote itself has a 種類 and no note; a copied one has its note, or the
  // legacy 種類.
  const { n } = firstRow(
    await knex.raw(
      `SELECT COUNT(*) AS n
         FROM (SELECT userId, ${digest("itemAmount", "createDTM")}
                 FROM ${TABLE} WHERE itemId = ? GROUP BY userId) old
         LEFT JOIN (SELECT user_id, ${digest("amount", "created_at")}
                      FROM stone_ledger_entry
                     WHERE note IS NOT NULL OR kind = 'legacy' GROUP BY user_id) copy
                ON copy.user_id = old.userId
        WHERE copy.user_id IS NULL OR copy.c <> old.c OR copy.s <> old.s OR copy.x <> old.x`,
      [LEGACY_STONE_ITEM_ID]
    )
  );
  if (Number(n) !== 0) {
    throw new Error(`the 帳本 lacks old 女神石 rows of ${n} player(s): inventory is unchanged`);
  }
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  // A run that was killed after the swap has only this left to do.
  await knex.schema.dropTableIfExists(OLD);
  const [swapped] = await knex.raw(
    `SHOW INDEX FROM ${TABLE} WHERE Key_name = 'uq_inventory_user_item'`
  );
  if (swapped.length > 0) return;

  await assertCopied(knex);

  await knex.schema.dropTableIfExists(NEXT);
  await knex.raw(`CREATE TABLE ${NEXT} LIKE ${TABLE}`);
  await knex.raw(
    `ALTER TABLE ${NEXT}
       DROP INDEX idx_inventory_userId_itemId,
       ADD UNIQUE INDEX uq_inventory_user_item (userId, itemId)`
  );
  await knex.raw(
    `INSERT INTO ${NEXT}
     SELECT i.*
       FROM ${TABLE} i
       JOIN (SELECT MIN(ID) AS ID FROM ${TABLE} WHERE itemId <> ? GROUP BY userId, itemId) kept
         ON kept.ID = i.ID
      ORDER BY i.ID`,
    [LEGACY_STONE_ITEM_ID]
  );
  await knex.raw(`RENAME TABLE ${TABLE} TO ${OLD}, ${NEXT} TO ${TABLE}`);
  await knex.schema.dropTable(OLD);
};

/**
 * Only the index goes back. The deleted 女神石 rows live on in stone_ledger_entry.
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  await knex.raw(
    `ALTER TABLE ${TABLE}
       DROP INDEX uq_inventory_user_item,
       ADD INDEX idx_inventory_userId_itemId (userId, itemId)`
  );
};
