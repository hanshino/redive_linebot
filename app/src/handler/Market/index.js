const MarketDetailModel = require("../../model/application/MarketDetail");
const TradeHistoryModel = require("../../model/application/TradeHistory");
const { model: GachaPoolModel } = require("../../model/princess/gacha");
const { get } = require("lodash");
const i18n = require("../../util/i18n");
const { inventory: InventoryModel } = require("../../model/application/Inventory");
const mysql = require("../../util/mysql");
const StoneLedger = require("../../service/StoneLedger");
const { DefaultLogger } = require("../../util/Logger");
const moment = require("moment");
const { resolveDisplayName } = require("../../service/ProfileService");
const AchievementEngine = require("../../service/AchievementEngine");

/**
 * 顯示商品詳細資訊
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 */
exports.show = async (req, res) => {
  const { id } = req.params;
  const { userId } = req.profile;
  const marketDetail = await MarketDetailModel.getById(id);

  if (!marketDetail) {
    return res.status(404).json({
      message: i18n.__("api.error.notFound"),
    });
  }

  const sellTargetList = get(marketDetail, "sell_target_list", []);
  if (!sellTargetList.includes(userId) && marketDetail.seller_id !== userId) {
    return res.status(403).json({
      message: i18n.__("api.error.forbidden"),
    });
  }

  const buyerId = get(sellTargetList, "[0]", null);
  const [sellerName, buyerName] = await Promise.all([
    resolveDisplayName(marketDetail.seller_id),
    resolveDisplayName(buyerId),
  ]);

  res.json({
    ...marketDetail,
    seller_display_name: sellerName,
    buyer_display_name: buyerName,
  });
};

/**
 * 進行交易
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 */
exports.transaction = async (req, res) => {
  const { userId } = req.profile;
  const { id } = req.params;

  const marketDetail = await MarketDetailModel.getById(id);
  if (!marketDetail) {
    return res.status(404).json({
      message: i18n.__("api.error.notFound"),
    });
  }

  // check market status
  if (get(marketDetail, "status", -1) !== 0) {
    return res.status(409).json({
      message: i18n.__("api.error.forbidden"),
    });
  }

  const sellTargetList = get(marketDetail, "sell_target_list", []);
  if (!sellTargetList.includes(userId)) {
    return res.status(403).json({
      message: i18n.__("api.error.forbidden"),
    });
  }

  const price = Number(get(marketDetail, "price"));

  // check current user has enough money
  // Fast path only; the 帳本 re-checks under lock when the trade is written.
  if ((await StoneLedger.getBalance(userId)) < price) {
    return res.status(409).json({
      message: i18n.__("api.error.transaction.notEnoughMoney"),
    });
  }

  // check current user has already bought this item
  const { amount: userOwnAmount = 0 } = await InventoryModel.getUserOwnCountByItemId(
    userId,
    get(marketDetail, "item_id")
  );
  if (parseInt(userOwnAmount) > 0) {
    return res.status(409).json({
      message: i18n.__("api.error.transaction.alreadyBought"),
    });
  }

  const { seller_id: sellerId, item_id: itemId } = marketDetail;

  try {
    // 靜態查表，先讀好再開交易，避免持鎖期間還在等這筆讀取
    const character = await GachaPoolModel.find(itemId);

    await mysql.transaction(async trx => {
      // Lock both 餘額 in a fixed order first (the order StoneLedger.transfer uses), so two
      // players buying from each other at once queue up instead of deadlocking.
      if (price > 0) {
        for (const playerId of [userId, sellerId].sort()) {
          await StoneLedger.lockBalance(playerId, trx);
        }
      }

      // 1. 從賣方身上扣除該商品
      const delResult = await InventoryModel.deleteUserItem(sellerId, itemId, trx);
      if (!delResult) throw i18n.__("api.error.transaction.removeItemFailed");

      // 2. 從買方身上新增該商品
      const invId = await InventoryModel.create(
        {
          userId,
          itemId,
          itemAmount: 1,
          attributes: JSON.stringify([{ key: "star", value: get(character, "star", 1) }]),
        },
        trx
      );
      if (!invId) throw i18n.__("api.error.transaction.addItemFailed");

      // 3、4. 買方付款、賣方收款；價格為 0 的贈與不產生分錄
      if (price > 0) {
        await StoneLedger.deduct({
          userId,
          amount: price,
          kind: "private_market_buy",
          ref: id,
          trx,
        });
        await StoneLedger.grant({
          userId: sellerId,
          amount: price,
          kind: "private_market_sell",
          ref: id,
          trx,
        });
      }

      // 5. 更新交易狀態
      const updateResult = await MarketDetailModel.setSold(id, trx);
      if (!updateResult) throw i18n.__("api.error.transaction.updateMarketFailed");

      // 6. 寫入交易歷史紀錄
      const tradeHistoryId = await TradeHistoryModel.create(
        {
          seller_id: sellerId,
          buyer_id: userId,
          item_id: itemId,
          price,
          quantity: 1,
        },
        trx
      );
      if (!tradeHistoryId) throw i18n.__("api.error.transaction.createTradeHistoryFailed");
    });

    await Promise.all([
      AchievementEngine.evaluate(userId, "trade_complete", {}).catch(() => {}),
      AchievementEngine.evaluate(sellerId, "trade_complete", {}).catch(() => {}),
    ]);

    DefaultLogger.info("success transaction item", {
      userId,
      itemId,
      sellerId,
      price,
    });

    res.json({
      message: i18n.__("api.success"),
    });
  } catch (e) {
    if (e instanceof StoneLedger.InsufficientStoneError) {
      return res.status(409).json({
        message: i18n.__("api.error.transaction.notEnoughMoney"),
      });
    }
    DefaultLogger.error(e);
    return res.status(500).json({
      message: i18n.__("api.error.transaction.failed"),
    });
  }
};

/**
 * 取消交易
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 */
exports.cancel = async (req, res) => {
  const { userId } = req.profile;
  const { id } = req.params;

  const marketDetail = await MarketDetailModel.find(id);
  if (!marketDetail) {
    return res.status(404).json({
      message: i18n.__("api.error.notFound"),
    });
  }

  const sellTargetList = get(marketDetail, "sell_target_list", []);
  if (marketDetail.seller_id !== userId && !sellTargetList.includes(userId)) {
    return res.status(403).json({
      message: i18n.__("api.error.forbidden"),
    });
  }

  if (get(marketDetail, "status", -1) !== 0) {
    return res.status(409).json({
      message: i18n.__("api.error.forbidden"),
    });
  }

  const updateResult = await MarketDetailModel.update(id, {
    status: -1,
    closed_at: moment().toDate(),
  });

  if (updateResult) {
    res.json({
      message: i18n.__("api.success"),
    });
  } else {
    res.status(500).json({
      message: i18n.__("api.error.transaction.updateMarketFailed"),
    });
  }
};
