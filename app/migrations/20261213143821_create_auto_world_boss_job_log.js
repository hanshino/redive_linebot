/**
 * One row per subscriber per night the 23:30 auto world boss run attacked for them, so the
 * LIFF 自動化 page can show what happened (contribution rows carry no manual/auto flag).
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = function (knex) {
  return knex.schema.createTable("auto_world_boss_job_log", function (table) {
    table.bigIncrements("id").primary();
    table.string("user_id", 33).notNullable().comment("LINE User ID");
    table.date("run_date").notNullable().comment("本次 cron 執行的日期（local tz）");
    table.integer("hits").unsigned().notNullable().defaultTo(0).comment("代打次數");
    table.integer("skill_hits").unsigned().notNullable().defaultTo(0).comment("其中技能攻擊次數");
    table.integer("cost_spent").unsigned().notNullable().defaultTo(0).comment("用掉的每日額度");
    table.timestamp("created_at").notNullable().defaultTo(knex.fn.now());

    table.unique(["user_id", "run_date"], "uq_awb_user_run");
  });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = function (knex) {
  return knex.schema.dropTable("auto_world_boss_job_log");
};
