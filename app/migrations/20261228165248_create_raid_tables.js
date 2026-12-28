// 世界王 v3 (docs/plans/worldboss-v3.md). New tables only: the world_boss_* tables of the current
// world boss are left as they are. Every date is an Asia/Taipei calendar day.

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  await knex.schema.createTable("raid_event", table => {
    table.bigIncrements("id").primary();
    table.string("name", 64).notNullable();
    table.text("announcement").nullable();
    table.date("start_date").notNullable();
    table.timestamps(true, true);
  });

  await knex.schema.createTable("raid_boss", table => {
    table.bigIncrements("id").primary();
    table.bigInteger("event_id").unsigned().notNullable();
    table.tinyint("position").unsigned().notNullable().comment("1-7 小王，8 大王");
    table.bigInteger("world_boss_id").unsigned().nullable().comment("大王的圖鑑；小王為 NULL");
    table.bigInteger("base_hp").unsigned().notNullable().comment("未扣除小王削減的血量");
    table.bigInteger("damage_taken").unsigned().notNullable().defaultTo(0);
    table.datetime("defeated_at", { precision: 3 }).nullable();
    table.unique(["event_id", "position"], "uq_raid_boss_position");
    table.foreign("event_id", "fk_raid_boss_event").references("id").inTable("raid_event");
    table
      .foreign("world_boss_id", "fk_raid_boss_world_boss")
      .references("id")
      .inTable("world_boss");
  });

  await knex.schema.createTable("raid_day", table => {
    // One puzzle a day for everyone, so the key is what keeps two events from overlapping.
    table.date("date").primary();
    table.bigInteger("event_id").unsigned().notNullable();
    table.bigInteger("boss_id").unsigned().notNullable();
    table.string("weakness", 16).notNullable();
    table.string("move", 16).notNullable();
    table.tinyint("slot").unsigned().notNullable().comment("招式打的號位，0 是 1 號位");
    table.bigInteger("best_damage").unsigned().notNullable().comment("當日最佳解，解題榜的 100 分");
    table.json("trial_unit_ids").notNullable();
    table.foreign("event_id", "fk_raid_day_event").references("id").inTable("raid_event");
    table.foreign("boss_id", "fk_raid_day_boss").references("id").inTable("raid_boss");
  });

  await knex.schema.createTable("raid_daily_result", table => {
    table.string("user_id", 33).notNullable();
    table.date("date").notNullable();
    table.tinyint("strikes").unsigned().notNullable().defaultTo(0);
    table.bigInteger("damage").unsigned().notNullable().defaultTo(0);
    table
      .bigInteger("puzzle_damage")
      .unsigned()
      .notNullable()
      .defaultTo(0)
      .comment("同樣隊伍以全 5 星計算");
    table.datetime("last_strike_at", { precision: 3 }).nullable();
    table.primary(["user_id", "date"]);
    table.foreign("date", "fk_raid_daily_result_day").references("date").inTable("raid_day");
  });

  await knex.schema.createTable("raid_strike", table => {
    table.bigIncrements("id").primary();
    table.string("user_id", 33).notNullable();
    table.date("date").notNullable();
    table.tinyint("strike_no").unsigned().notNullable();
    table.bigInteger("damage").unsigned().notNullable();
    table.bigInteger("puzzle_damage").unsigned().notNullable();
    table.datetime("created_at", { precision: 3 }).notNullable();
    table.unique(["user_id", "date", "strike_no"], "uq_raid_strike_no");
    table.foreign("date", "fk_raid_strike_day").references("date").inTable("raid_day");
    table.check("?? BETWEEN 1 AND 3", ["strike_no"], "chk_raid_strike_no");
  });

  await knex.schema.createTable("raid_strike_unit", table => {
    table.bigInteger("strike_id").unsigned().notNullable();
    table.tinyint("slot").unsigned().notNullable();
    table.string("user_id", 33).notNullable();
    table.date("date").notNullable();
    table.integer("unit_id").unsigned().notNullable();
    table.tinyint("star").unsigned().notNullable();
    table.boolean("is_trial").notNullable();
    table.primary(["strike_id", "slot"]);
    // 同一天用過的角色不能再上。
    table.unique(["user_id", "date", "unit_id"], "uq_raid_strike_unit_daily");
    table
      .foreign("strike_id", "fk_raid_strike_unit_strike")
      .references("id")
      .inTable("raid_strike");
  });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  for (const table of [
    "raid_strike_unit",
    "raid_strike",
    "raid_daily_result",
    "raid_day",
    "raid_boss",
    "raid_event",
  ]) {
    await knex.schema.dropTableIfExists(table);
  }
};
