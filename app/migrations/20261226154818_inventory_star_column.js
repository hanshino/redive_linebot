/**
 * A 物品's 星數 becomes a column. It was the only thing the `attributes` JSON ever held, and
 * `itemAmount` is always 1 now that a player has one row per item.
 *
 * Run it with the bot and the worker stopped, as a deploy does. After a run that was killed, clear
 * knex's lock (`knex migrate:unlock`) and run it again.
 */
exports.config = { transaction: false };

const STAR = "JSON_UNQUOTE(JSON_EXTRACT(attributes, '$[0].value'))";

/** Refuses to go on when a row holds anything the new column would lose. */
async function assertOnlyStars(knex) {
  const [[{ n }]] = await knex.raw(
    `SELECT COUNT(*) AS n FROM inventory
      WHERE (itemAmount = 1
             AND JSON_LENGTH(attributes) = 1
             AND JSON_LENGTH(attributes, '$[0]') = 2
             AND JSON_UNQUOTE(JSON_EXTRACT(attributes, '$[0].key')) = 'star'
             AND ${STAR} REGEXP '^[1-5]$') IS NOT TRUE`
  );
  if (Number(n) !== 0) {
    throw new Error(`${n} inventory row(s) are not one item with a star of 1 to 5`);
  }
}

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  // The last step drops the old columns, so without them a killed run had finished.
  if (!(await knex.schema.hasColumn("inventory", "attributes"))) return;
  await assertOnlyStars(knex);

  if (!(await knex.schema.hasColumn("inventory", "star"))) {
    await knex.raw("ALTER TABLE inventory ADD COLUMN star TINYINT UNSIGNED NULL AFTER itemId");
  }
  await knex.raw(`UPDATE inventory SET star = CAST(${STAR} AS UNSIGNED)`);
  await knex.raw(
    `ALTER TABLE inventory
       MODIFY COLUMN star TINYINT UNSIGNED NOT NULL COMMENT '目前星數，1 到 5',
       DROP COLUMN attributes,
       DROP COLUMN itemAmount`
  );
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  await knex.raw(
    `ALTER TABLE inventory
       ADD COLUMN itemAmount INT NOT NULL DEFAULT 1 AFTER itemId,
       ADD COLUMN attributes JSON NULL AFTER itemAmount`
  );
  await knex.raw(
    "UPDATE inventory SET attributes = JSON_ARRAY(JSON_OBJECT('key', 'star', 'value', star))"
  );
  await knex.raw("ALTER TABLE inventory DROP COLUMN star");
};
