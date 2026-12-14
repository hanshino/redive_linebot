/**
 * One precomputed year-in-review payload per user per year, written by bin/YearRecapBuild.js.
 * Frozen at build time so percentiles and totals don't shift between page views.
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = function (knex) {
  return knex.schema.createTable("year_recap", function (table) {
    table.string("user_id", 33).notNullable().comment("LINE User ID");
    table.smallint("year").unsigned().notNullable();
    table.json("payload").notNullable();
    table.timestamps(true, true);

    table.primary(["user_id", "year"]);
  });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = function (knex) {
  return knex.schema.dropTable("year_recap");
};
