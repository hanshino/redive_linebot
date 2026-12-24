const mysql = require("../../util/mysql");
const base = require("../base");
const STONE_ITEM_ID = require("../../service/stoneItemId");

exports.tableName = "inventory";

exports.query = () => mysql(this.tableName);

/**
 * 驗證用戶是否擁有傳入的item資料
 * @param {String} userId
 * @param {Array} itemIds
 */
exports.fetchUserOwnItems = (userId, itemIds) => {
  return mysql.select("*").from(this.tableName).whereIn("itemId", itemIds).where({ userId });
};

// 物品 only. 女神石 分錄 still share this table (itemId 999) until the 帳本 gets its own, but
// reading or changing a 餘額 belongs to service/StoneLedger.js, never to this model.
class Inventory extends base {
  getAllUserOwn(userId) {
    return this.knex
      .select([
        "itemId",
        { amount: this.connection.raw("SUM(itemAmount)") },
        { name: "gacha_pool.Name" },
        { headImage: "HeadImage_Url" },
      ])
      .where({ userId })
      .join("gacha_pool", "gacha_pool.ID", "itemId")
      .groupBy("itemId");
  }

  getAllUserOwnCharacters(userId) {
    return this.knex
      .select(["itemId", { name: "gacha_pool.Name" }, { headImage: "HeadImage_Url" }, "attributes"])
      .where({ userId })
      .join("gacha_pool", "gacha_pool.ID", "itemId")
      .whereNot("itemId", STONE_ITEM_ID);
  }

  editAttributesByItemId(userId, itemId, attributes, trx) {
    return this.qb(trx)
      .where({ userId, itemId })
      .update({ attributes: JSON.stringify(attributes) });
  }

  /**
   * SUM(itemAmount) 在該 userId+itemId 完全沒有任何 inventory 列時，MySQL 回傳一列
   * `{ amount: null }`（聚合函式對空集合的定義行為），不是「查無此列」。過去呼叫端
   * `const { amount = 0 } = await getUserOwnCountByItemId(...)` 的解構預設值只對 `undefined`
   * 生效，對 `null` 無效，導致 `parseInt(null)` = `NaN`，餘額檢查 `NaN < cost` 恆為
   * false，跳過餘額檢查（production bug：從未持有女神石的玩家可以扣成負數）。
   *
   * 這裡只把 `amount === null` 正規化成 `0`；其餘數值（含 DECIMAL 以字串型式回傳、
   * 負數）原樣保留，不經 `Number()`/`parseInt()`，避免大數精度流失或把非法值吞成 0。
   * `row` 本身在聚合查詢下不會是 `undefined`（SELECT SUM(...) 恆回一列），若真的拿到
   * falsy row 一律原樣回傳，不替「查無此列」發明新的回傳形狀。
   * @param {String} userId
   * @param {Number} itemId
   * @returns {Promise<{amount: (Number|String)}>}
   */
  getUserOwnCountByItemId(userId, itemId) {
    return this.knex
      .sum({ amount: "itemAmount" })
      .where({ userId, itemId })
      .first()
      .then(row => (row && row.amount === null ? { ...row, amount: 0 } : row));
  }

  deleteUserItem(userId, itemId, trx) {
    return this.qb(trx).where({ userId, itemId }).del();
  }
}

exports.inventory = new Inventory({
  table: "inventory",
  fillable: ["userId", "itemId", "itemAmount", "attributes", "note"],
});
