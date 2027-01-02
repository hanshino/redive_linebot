// The engine has always counted challenges, not distinct challengers, and players have unlocked it
// that way. The text now says what it counts.
const KEY = "janken_challenged_10";
const BEFORE = "被 10 個不同用戶挑戰";
const AFTER = "累計被挑戰 10 次";

// Matching on the expected text leaves a row edited by hand on production alone.
const reword = (knex, from, to) =>
  knex("achievements").where({ key: KEY, description: from }).update({ description: to });

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async knex => {
  await reword(knex, BEFORE, AFTER);
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async knex => {
  await reword(knex, AFTER, BEFORE);
};
