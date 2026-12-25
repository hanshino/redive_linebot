// Private trades: one player offers a character to another, who buys it with 女神石.
import * as Inventory from "../../model/inventory/Inventory";
import * as MarketDetail from "../../model/market/MarketDetail";
import type { MarketDetailRow, MarketListing } from "../../model/market/MarketDetail";
import * as TradeHistory from "../../model/market/TradeHistory";
import { transaction } from "../../model/queryBuilder";
import * as i18n from "../../util/i18n";
import { DefaultLogger } from "../../util/Logger";
import * as AchievementEngine from "../achievement/AchievementEngine";
import { resolveDisplayName } from "../user/ProfileService";
import * as StoneLedger from "../stone/StoneLedger";

const SELL_TO_PLAYER = 1;
/** 賣方的角色沒有任何屬性紀錄時，買方拿到的星數。 */
const FALLBACK_STAR = 1;

/**
 * 買方拿到的屬性：賣方那一列的屬性原樣帶過去，所以賣方升到幾星，買方就拿到幾星。
 * @param stored the seller's attributes column, a JSON list or its text
 */
function carriedAttributes(stored: unknown): string {
  const attributes: unknown = typeof stored === "string" ? JSON.parse(stored) : stored;
  return JSON.stringify(
    Array.isArray(attributes) && attributes.length > 0
      ? attributes
      : [{ key: "star", value: FALLBACK_STAR }]
  );
}

interface Refused<Code extends string> {
  ok: false;
  code: Code;
}

export type CreateRefusal = "notEnoughItem" | "selfTrade";
export type ViewRefusal = "notFound" | "forbidden";
export type CancelRefusal = ViewRefusal | "notOpen";
export type BuyRefusal = CancelRefusal | "notEnoughMoney" | "alreadyBought";

export interface TradeOffer {
  targetId?: string;
  itemId?: number;
  charge?: number;
}

export interface TradePage {
  page: number;
  perPage: number;
  orderBy: string;
  direction: "asc" | "desc";
}

export interface TradeView extends MarketListing {
  seller_display_name: string | null;
  buyer_display_name: string | null;
}

/** The players a trade is offered to. */
function targetsOf(trade: Pick<MarketDetailRow, "sell_target_list">): unknown[] {
  return Array.isArray(trade.sell_target_list) ? trade.sell_target_list : [];
}

/** A BIGINT column, but every id that is a character's fits a number. */
function itemIdOf({ item_id: itemId }: Pick<MarketDetailRow, "item_id">): number {
  if (typeof itemId !== "number") throw new TypeError("The trade's item id is out of range");
  return itemId;
}

/** The trade was sold or closed between the read and the write. */
class TradeNoLongerOpenError extends Error {}

function transactionError(name: string): Error {
  return new Error(i18n.__(`api.error.transaction.${name}`));
}

/** 建立一筆交易 */
export async function createTrade(
  userId: string,
  offer: TradeOffer
): Promise<{ ok: true; marketId: number } | Refused<CreateRefusal>> {
  const { targetId, itemId, charge } = offer;
  if (itemId === undefined) throw new TypeError("A trade needs an itemId");

  const owned = await Inventory.getUserOwnCountByItemId(userId, itemId);
  if (Number(owned?.amount ?? 0) < 1) return { ok: false, code: "notEnoughItem" };
  if (userId === targetId) return { ok: false, code: "selfTrade" };

  DefaultLogger.info(`${userId} 建立交易 ${JSON.stringify(offer)}`);

  if (charge === undefined) throw new TypeError("A trade needs a charge");
  const marketId = await MarketDetail.create({
    seller_id: userId,
    item_id: itemId,
    price: charge,
    quantity: 1,
    sell_target: SELL_TO_PLAYER,
    sell_target_list: JSON.stringify([targetId]),
  });
  return { ok: true, marketId };
}

/** 玩家自己開的交易 */
export async function listTrades(
  userId: string,
  { page, perPage, orderBy, direction }: TradePage
): Promise<MarketDetailRow[]> {
  return await MarketDetail.listBySeller(userId, {
    limit: perPage,
    offset: perPage * (page - 1),
    orderBy: orderBy === "" ? null : orderBy,
    direction,
  });
}

/** 交易內容，只有買賣雙方看得到 */
export async function viewTrade(
  userId: string,
  id: string
): Promise<{ ok: true; trade: TradeView } | Refused<ViewRefusal>> {
  const trade = await MarketDetail.getById(id);
  if (!trade) return { ok: false, code: "notFound" };

  const targets = targetsOf(trade);
  if (!targets.includes(userId) && trade.seller_id !== userId) {
    return { ok: false, code: "forbidden" };
  }

  const [buyerId] = targets;
  const [sellerName, buyerName] = await Promise.all([
    resolveDisplayName(trade.seller_id),
    resolveDisplayName(typeof buyerId === "string" ? buyerId : null),
  ]);
  return {
    ok: true,
    trade: { ...trade, seller_display_name: sellerName, buyer_display_name: buyerName },
  };
}

/** 買方付款，取得商品 */
export async function buy(userId: string, id: string): Promise<{ ok: true } | Refused<BuyRefusal>> {
  const trade = await MarketDetail.getById(id);
  if (!trade) return { ok: false, code: "notFound" };
  if (trade.status !== MarketDetail.status.open) return { ok: false, code: "notOpen" };
  if (!targetsOf(trade).includes(userId)) return { ok: false, code: "forbidden" };

  const { seller_id: sellerId, price } = trade;

  // Fast path only; the 帳本 re-checks under lock when the trade is written.
  if ((await StoneLedger.getBalance(userId)) < price) return { ok: false, code: "notEnoughMoney" };

  const itemId = itemIdOf(trade);
  const owned = await Inventory.getUserOwnCountByItemId(userId, itemId);
  if (parseInt(String(owned?.amount ?? 0), 10) > 0) return { ok: false, code: "alreadyBought" };

  try {
    await transaction(async trx => {
      // Claim the trade first. The status read above is only a fast path: this update is what
      // decides, and it holds the row, so a second buy or a cancel waits and then finds it sold.
      const claimed = await MarketDetail.setSold(id, trx);
      if (claimed === 0) throw new TradeNoLongerOpenError();

      // Lock both 餘額 in a fixed order first (the order StoneLedger.transfer uses), so two
      // players buying from each other at once queue up instead of deadlocking.
      if (price > 0) {
        for (const playerId of StoneLedger.inLockOrder([userId, sellerId], player => player)) {
          await StoneLedger.lockBalance(playerId, trx);
        }
      }

      // 1. 從賣方身上扣除該商品；先鎖住並讀出屬性，星數要跟著角色走
      const held = await Inventory.findAttributesForUpdate(sellerId, itemId, trx);
      if (!held) throw transactionError("removeItemFailed");
      const removed = await Inventory.deleteUserItem(sellerId, itemId, trx);
      if (removed === 0) throw transactionError("removeItemFailed");

      // 2. 從買方身上新增該商品
      const inventoryId = await Inventory.create(
        {
          userId,
          itemId,
          itemAmount: 1,
          attributes: carriedAttributes(held.attributes),
        },
        trx
      );
      if (inventoryId === 0) throw transactionError("addItemFailed");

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

      // 5. 寫入交易歷史紀錄
      const historyId = await TradeHistory.create(
        { seller_id: sellerId, buyer_id: userId, item_id: itemId, price, quantity: 1 },
        trx
      );
      if (historyId === 0) throw transactionError("createTradeHistoryFailed");
    });
  } catch (error) {
    if (error instanceof StoneLedger.InsufficientStoneError) {
      return { ok: false, code: "notEnoughMoney" };
    }
    if (error instanceof TradeNoLongerOpenError) return { ok: false, code: "notOpen" };
    throw error;
  }

  await Promise.all(
    [userId, sellerId].map(player =>
      AchievementEngine.evaluate(player, "trade_complete", {}).catch(() => undefined)
    )
  );

  DefaultLogger.info("success transaction item", { userId, itemId, sellerId, price });
  return { ok: true };
}

/** 買賣任一方取消尚未成交的交易 */
export async function cancel(
  userId: string,
  id: string
): Promise<{ ok: true } | Refused<CancelRefusal>> {
  const trade = await MarketDetail.find(id);
  if (!trade) return { ok: false, code: "notFound" };
  if (trade.seller_id !== userId && !targetsOf(trade).includes(userId)) {
    return { ok: false, code: "forbidden" };
  }
  if (trade.status !== MarketDetail.status.open) return { ok: false, code: "notOpen" };

  // The read above is a fast path; a buy that got there first leaves nothing open to close.
  const closed = await MarketDetail.setClosed(id);
  if (closed === 0) return { ok: false, code: "notOpen" };
  return { ok: true };
}
