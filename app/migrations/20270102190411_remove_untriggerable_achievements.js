// Neither achievement was ever wired to a trigger, so nobody could unlock them, yet both counted
// in everyone's completion rate. Nobody holds them; if someone did, the foreign key on
// user_achievements would stop this migration instead of dropping their unlock.

const ACHIEVEMENTS = [
  {
    key: "social_invite_group",
    name: "推廣大使",
    description: "Bot 被邀請進群時你是群組成員",
    icon: "📢",
    type: "hidden",
    rarity: 1,
    target_value: 1,
    reward_stones: 200,
    order: 4,
  },
  {
    key: "social_easter_egg",
    name: "彩蛋獵人",
    description: "觸發隱藏彩蛋指令",
    icon: "🥚",
    type: "hidden",
    rarity: 3,
    target_value: 1,
    reward_stones: 300,
    order: 5,
  },
];

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  await knex("achievements")
    .whereIn(
      "key",
      ACHIEVEMENTS.map(({ key }) => key)
    )
    .del();
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  const category = await knex("achievement_categories").where({ key: "social" }).first("id");
  if (!category) throw new Error("achievement_categories row with key='social' not found");
  await knex("achievements").insert(
    ACHIEVEMENTS.map(row => ({ ...row, category_id: category.id }))
  );
};
