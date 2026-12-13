const mysql = require("../util/mysql");

// 「我在跨遊戲累積榜的第幾名」：排行榜頁 GET /api/rankings/me 用。
// 名次 = 分數嚴格比我高的人數 + 1（同分並列），排序規則跟各榜單 API 一致。
// 沒上過榜的資料（沒經驗、沒角色、沒成就）回 null，不回 0 或最後一名。

const GOD_STONE_ID = 999;

// 一群人各自的分數裡，有幾個比 value 高：SELECT COUNT(*) FROM (... HAVING agg > ?) t
async function countAhead(table, groupColumn, aggregate, value, filter) {
  const inner = mysql(table)
    .select(groupColumn)
    .where(filter)
    .groupBy(groupColumn)
    .havingRaw(`${aggregate} > ?`, [value])
    .as("t");
  const rows = await mysql.count({ n: "*" }).from(inner);
  return Number(rows[0]?.n) || 0;
}

const queries = {
  async level(userId) {
    const me = await mysql("chat_user_data")
      .select("current_level", "current_exp", "prestige_count")
      .where({ user_id: userId })
      .first();
    if (!me || !(me.current_exp > 0)) return null;
    const rows = await mysql("chat_user_data")
      .count({ n: "*" })
      .where("current_exp", ">", 0)
      .andWhere(q =>
        q
          .where("prestige_count", ">", me.prestige_count)
          .orWhere(q2 =>
            q2
              .where("prestige_count", me.prestige_count)
              .andWhere("current_exp", ">", me.current_exp)
          )
      );
    return {
      rank: (Number(rows[0]?.n) || 0) + 1,
      level: me.current_level,
      experience: me.current_exp,
      prestigeCount: me.prestige_count,
    };
  },

  async gacha(userId) {
    const rows = await mysql("inventory")
      .count({ n: "itemId" })
      .where({ userId })
      .andWhere("itemId", "<>", GOD_STONE_ID);
    const value = Number(rows[0]?.n) || 0;
    if (value === 0) return null;
    const ahead = await countAhead("inventory", "userId", "COUNT(itemId)", value, q =>
      q.where("itemId", "<>", GOD_STONE_ID)
    );
    return { rank: ahead + 1, value };
  },

  async godStone(userId) {
    const rows = await mysql("inventory")
      .sum({ amount: "itemAmount" })
      .where({ userId, itemId: GOD_STONE_ID });
    if (rows[0]?.amount === null || rows[0]?.amount === undefined) return null;
    const value = Number(rows[0].amount);
    const ahead = await countAhead("inventory", "userId", "SUM(itemAmount)", value, {
      itemId: GOD_STONE_ID,
    });
    return { rank: ahead + 1, value };
  },

  async achievement(userId) {
    const rows = await mysql("user_achievements").count({ n: "id" }).where({ user_id: userId });
    const value = Number(rows[0]?.n) || 0;
    if (value === 0) return null;
    const ahead = await countAhead("user_achievements", "user_id", "COUNT(id)", value, {});
    return { rank: ahead + 1, value };
  },
};

/**
 * @param {String} userId LINE platform_id
 * @returns {Promise<{level: ?Object, gacha: ?Object, godStone: ?Object, achievement: ?Object}>}
 *   查詢失敗就整包丟錯：null 只代表「沒上榜」，不能拿來掩蓋錯誤。
 */
async function getMyRanks(userId) {
  const keys = Object.keys(queries);
  const values = await Promise.all(keys.map(k => queries[k](userId)));
  return Object.fromEntries(keys.map((k, i) => [k, values[i]]));
}

module.exports = { getMyRanks, queries };
