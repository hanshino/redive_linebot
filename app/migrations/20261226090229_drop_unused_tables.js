/**
 * Drops tables that no code reads or writes any more, found by comparing the production tables
 * with the code on 2026-12-26.
 *
 * - ad_message, game_version, princess_uid: their features are gone.
 * - signin_days: replaced by signin_ledger, which holds the same history day by day.
 * - signin_ledger_bak_20260807: a copy made by hand, in production only; every row is also in
 *   signin_ledger.
 * - chat_user_data_legacy_snapshot: the levels from before prestige, kept for its rollback window.
 *
 * The rows were dumped on the production host before this ran
 * (~/backups/Princess-unused-tables-20261226T090217Z.sql.gz). `down` restores only the empty
 * tables, which the `down` of older migrations expects.
 */
const UNUSED_TABLES = [
  "ad_message",
  "game_version",
  "princess_uid",
  "signin_days",
  "signin_ledger_bak_20260807",
  "chat_user_data_legacy_snapshot",
];

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  for (const table of UNUSED_TABLES) {
    await knex.schema.dropTableIfExists(table);
  }
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  await knex.schema.createTable("ad_message", table => {
    table.increments("id").primary();
    table.json("message").notNullable().comment("消息内容");
    table.string("title").notNullable().comment("廣告標題");
    table.string("sender_name").comment("發送者名稱");
    table.string("sender_iconUrl").comment("發送者圖像");
    table.timestamps(true, true);
  });

  await knex.schema.createTable("game_version", table => {
    table.string("truth_version").notNullable().primary();
    table.string("hash").notNullable();
    table.enum("server", ["tw", "jp"]).notNullable().defaultTo("tw");
    table.timestamps(true, true);
  });

  await knex.schema.createTable("princess_uid", table => {
    table.comment("提供使用者綁定公主連結UID");
    table.string("userId", 45).notNullable().comment("Line使用者ID");
    table.string("uid", 10).notNullable().comment("公主連結ID");
    table
      .integer("server")
      .notNullable()
      .comment("遊戲伺服器，1:美食殿堂、2:真步真步王國、3:破曉之星、4:小小甜心");
    table.text("background", "mediumtext");
    table.datetime("createDTM").notNullable().defaultTo(knex.fn.now()).comment("新增時間");
    table.primary(["uid", "server"]);
    table.unique(["userId"], { indexName: "userId_UNIQUE" });
  });

  await knex.schema.createTable("signin_days", table => {
    table.string("user_id").notNullable().primary();
    table.date("last_signin_at").notNullable().comment("最後簽到時間");
    table.integer("sum_days").notNullable().defaultTo(1).comment("累計簽到天數");
    table.timestamps(true, true);
  });

  await knex.schema.createTable("chat_user_data_legacy_snapshot", table => {
    table.comment("聊天制度用戶經驗");
    table.integer("id").notNullable().primary();
    table.integer("experience").notNullable().defaultTo(1);
    table.datetime("modify_date").notNullable().defaultTo(knex.fn.now());
    table.integer("rank").notNullable().defaultTo(99999);
  });
};
