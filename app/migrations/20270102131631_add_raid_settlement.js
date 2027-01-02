// 世界王 v3 的結算：發過獎的王不再發，以及每期兩個榜首的稱號。
// 活動長度不再固定，所以記下最後一天。取消的活動留下一列，自動開期才不會在同一個月又開一次。
const TITLES = [
  {
    key: "worldboss_raid_damage",
    name: "火力擔當",
    description: "世界王一期傷害榜第 1 名",
    icon: "🔥",
    rarity: 3,
  },
  {
    key: "worldboss_raid_puzzle",
    name: "解題高手",
    description: "世界王一期解題榜第 1 名",
    icon: "🧩",
    rarity: 3,
  },
];

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  await knex.schema.alterTable("raid_boss", table => {
    table.datetime("settled_at", { precision: 3 }).nullable().comment("發獎完成的時間");
  });
  await knex.schema.alterTable("raid_event", table => {
    table.date("end_date").nullable().after("start_date").comment("最後一天");
    table.datetime("cancelled_at", { precision: 3 }).nullable().comment("開打前取消的時間");
  });
  await knex("raid_event").update({ end_date: knex.raw("DATE_ADD(start_date, INTERVAL 9 DAY)") });
  await knex.schema.alterTable("raid_event", table => {
    table.date("end_date").notNullable().comment("最後一天").alter();
  });
  const { maxOrder } = await knex("titles").max({ maxOrder: "order" }).first();
  await knex("titles").insert(
    TITLES.map((title, index) => ({ ...title, order: Number(maxOrder || 0) + 1 + index }))
  );
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  const ids = await knex("titles")
    .whereIn(
      "key",
      TITLES.map(title => title.key)
    )
    .pluck("id");
  await knex("user_titles").whereIn("title_id", ids).del();
  await knex("titles").whereIn("id", ids).del();
  await knex.schema.alterTable("raid_boss", table => {
    table.dropColumn("settled_at");
  });
  // 取消的活動沒有日程，退回後會被當成正常的一期
  await knex("raid_event").whereNotNull("cancelled_at").del();
  await knex.schema.alterTable("raid_event", table => {
    table.dropColumn("cancelled_at");
    table.dropColumn("end_date");
  });
};
