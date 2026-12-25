import type { Request, Response } from "express";
import * as PublicMarketService from "../../service/market/PublicMarketService";
import type {
  CancelResult,
  CreateResult,
  FulfillResult,
  PurchaseResult,
} from "../../service/market/PublicMarketService";
import { bodyFields } from "../../util/requestBody";
import { callerOf } from "../../util/sessionProfile";

type RefusalCode = Extract<
  CancelResult | CreateResult | FulfillResult | PurchaseResult,
  { ok: false }
>["code"];

const MESSAGES: Readonly<Record<RefusalCode, string>> = {
  NOT_FOUND: "找不到這筆委託",
  // 賣單與收購單共用這個碼，文案改成發布者語意才兩邊都說得通。
  FORBIDDEN: "你不是這筆委託的發布者",
  NOT_OPEN: "這筆委託已結束，無法再操作",
  INVALID_PRICE: `價格必須是 ${String(PublicMarketService.MIN_PRICE)} ～ ${String(PublicMarketService.MAX_PRICE)} 的整數`,
  INVALID_ITEM: "角色 ID 不正確",
  INVALID_ORDER_TYPE: "委託方向不正確",
  WRONG_ORDER_TYPE: "這筆委託不是用這種方式成交的",
  LISTING_CAP: `最多只能同時掛 ${String(PublicMarketService.MAX_OPEN_LISTINGS)} 筆委託（賣單與收購單合計）`,
  NOT_OWNED: "你沒有這個角色",
  ALREADY_LISTED: "你已經掛過這個角色了",
  ALREADY_REQUESTED: "你已經有這個角色的收購單了",
  ALREADY_TAKEN: "此委託已被其他玩家買走或取消",
  INSUFFICIENT_FUNDS: "女神石不足",
  NOT_ENOUGH_TO_RESERVE: "女神石不足，發布收購單時需要先預扣全額",
  ALREADY_OWNED: "你已經擁有這個角色了",
  ALREADY_OWNED_REQUESTER: "收購方已經有這個角色了，收購單已失效並全額退款",
  SELLER_LOST_ITEM: "賣家已無此角色，系統已自動下架這筆委託",
  IS_SELLER: "不能購買自己的委託",
  IS_BUYER: "不能賣給自己的收購單",
};

// 沒列到的碼一律 409：單子的狀態或玩家的狀態不允許這個動作。
const STATUSES: Readonly<Partial<Record<RefusalCode, number>>> = {
  INVALID_PRICE: 400,
  INVALID_ITEM: 400,
  INVALID_ORDER_TYPE: 400,
  FORBIDDEN: 403,
  IS_SELLER: 403,
  IS_BUYER: 403,
  NOT_FOUND: 404,
};

function fail(res: Response, code: RefusalCode, extra: object = {}): void {
  res.status(STATUSES[code] ?? 409).json({ message: MESSAGES[code], code, ...extra });
}

/** 解析正整數 id，不合法回傳 null。 */
function parseId(raw: unknown): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function summary(req: Request, res: Response): Promise<void> {
  res.json(await PublicMarketService.getSummary(callerOf(req).userId));
}

export async function characters(req: Request, res: Response): Promise<void> {
  // 讀取端一律寬鬆解析：網址被亂改時退回賣單簿，不要噴 400 讓整頁掛掉。
  const orderType = PublicMarketService.normalizeOrderType(req.query["orderType"]);
  res.json(await PublicMarketService.getOpenCharacters(orderType));
}

export async function recentTrades(req: Request, res: Response): Promise<void> {
  // itemId 可省略（看全部）；亂填就當成沒填，讀取端不噴 400。
  const itemId = parseId(req.query["itemId"]) ?? undefined;
  res.json(await PublicMarketService.getRecentTrades({ itemId }));
}

export async function listings(req: Request, res: Response): Promise<void> {
  const itemId = parseId(req.query["itemId"]);
  if (itemId === null) {
    fail(res, "INVALID_ITEM");
    return;
  }

  const orderType = PublicMarketService.normalizeOrderType(req.query["orderType"]);
  const { userId } = callerOf(req);
  res.json(await PublicMarketService.getListingsByItemId(itemId, userId, orderType));
}

export async function myListings(req: Request, res: Response): Promise<void> {
  res.json(await PublicMarketService.getMyListings(callerOf(req).userId));
}

export async function show(req: Request, res: Response): Promise<void> {
  const id = parseId(req.params["id"]);
  const detail =
    id === null ? null : await PublicMarketService.getListingDetail(id, callerOf(req).userId);
  if (detail) res.json(detail);
  else fail(res, "NOT_FOUND");
}

export async function create(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const body = bodyFields(req.body);
  const itemId = Number(body["itemId"]);
  const price = Number(body["price"]);

  // 寫入端嚴格解析：方向拼錯會決定錢往哪個方向流，不能靜靜地當成賣單。
  const orderType = PublicMarketService.parseOrderType(body["orderType"]);
  if (orderType === null) {
    fail(res, "INVALID_ORDER_TYPE");
    return;
  }
  if (!Number.isInteger(itemId) || itemId <= 0) {
    fail(res, "INVALID_ITEM");
    return;
  }
  if (!PublicMarketService.isValidPrice(price)) {
    fail(res, "INVALID_PRICE");
    return;
  }

  const result = await PublicMarketService.createListing(userId, { itemId, price, orderType });
  if (result.ok) {
    res.status(201).json(result.listing);
    return;
  }

  if (result.code === "NOT_ENOUGH_TO_RESERVE") {
    const { balance, price: asked, shortfall } = result;
    fail(res, result.code, { balance, price: asked, shortfall });
    return;
  }
  if (result.code === "LISTING_CAP") {
    fail(res, result.code, { myOpenCount: result.myOpenCount, maxOpen: result.maxOpen });
    return;
  }
  fail(res, result.code);
}

export async function cancel(req: Request, res: Response): Promise<void> {
  const id = parseId(req.params["id"]);
  if (id === null) {
    fail(res, "NOT_FOUND");
    return;
  }

  const result = await PublicMarketService.cancelListing(id, callerOf(req).userId);
  if (!result.ok) {
    fail(res, result.code);
    return;
  }

  const { listingId, refundedAmount } = result;
  res.json({
    listingId,
    status: "cancelled",
    // 賣單沒有退款這回事，欄位就不出現，前端用 `?? price` 自己處理。
    ...(refundedAmount === undefined ? {} : { refundedAmount }),
  });
}

export async function purchase(req: Request, res: Response): Promise<void> {
  const id = parseId(req.params["id"]);
  if (id === null) {
    fail(res, "NOT_FOUND");
    return;
  }

  const result = await PublicMarketService.purchase(id, callerOf(req).userId);
  if (result.ok) {
    // 欄位白名單：賣家的 LINE userId 不外流。
    const { listingId, itemId, name, price, fee, netProceeds, balanceAfter } = result;
    res.json({ listingId, itemId, name, price, fee, netProceeds, balanceAfter });
    return;
  }

  if (result.code === "INSUFFICIENT_FUNDS") {
    const { balance, price, shortfall } = result;
    fail(res, result.code, { balance, price, shortfall });
    return;
  }
  fail(res, result.code);
}

export async function fulfill(req: Request, res: Response): Promise<void> {
  const id = parseId(req.params["id"]);
  if (id === null) {
    fail(res, "NOT_FOUND");
    return;
  }

  const result = await PublicMarketService.fulfill(id, callerOf(req).userId);
  if (result.ok) {
    // 履約者不扣款也不需要餘額快照：service 沒讀他的餘額，回傳 netProceeds 就夠前端算。
    const { listingId, itemId, name, price, fee, netProceeds } = result;
    res.json({ listingId, itemId, name, price, fee, netProceeds });
    return;
  }

  if (result.code === "ALREADY_OWNED_REQUESTER") {
    // 前端靠這個碼把畫面降級成「已失效」，refundedAmount 是退給收購方的金額。
    fail(res, result.code, { refundedAmount: result.refundedAmount });
    return;
  }
  fail(res, result.code);
}
