// GodStoneShop 兌換的信任邊界與金流測試。
// 重點三件事：
//   1. itemCount 是使用者可控輸入，只能是 1 —— 否則一份的錢拿多份。
//   2. 扣款不能吃掉並發入帳（舊寫法會刪光所有 999 列再插一列剩餘額）。
//   3. 「已持有」的權威檢查必須在交易內用 locking read 做，交易外那次只是 fast-path。
import type { Request } from "express";
import * as handler from "../../../../handler/GodStoneShop";
import type * as InventoryModule from "../../../../model/application/Inventory";
import * as Inventory from "../../../../model/application/Inventory";
import * as GachaModule from "../../../../model/princess/gacha";
import * as GodStoneShopModule from "../../../../model/princess/GodStoneShop";
import type { ShopRow } from "../../../../model/princess/GodStoneShop";
import * as AchievementEngineModule from "../../../../service/AchievementEngine";
import * as StoneLedgerModule from "../../../../service/StoneLedger";
import { mysql } from "../../../../util/mysql";
import { partial, stub } from "../../../../../__tests__/helpers/partial";

jest.mock("../../../../model/application/Inventory", () => ({
  // The locking read runs for real, so its SQL reaches the mysql mock.
  sumAmountForUpdate: jest.requireActual<typeof InventoryModule>(
    "../../../../model/application/Inventory"
  ).sumAmountForUpdate,
  fetchUserOwnItems: jest.fn(),
  create: jest.fn(),
}));

jest.mock("../../../../service/StoneLedger", () => ({
  grant: jest.fn(),
  deduct: jest.fn(),
  transfer: jest.fn(),
  getBalance: jest.fn(),
  lockBalance: jest.fn(),
}));

jest.mock("../../../../model/princess/GodStoneShop", () => ({
  findByItemId: jest.fn(),
  all: jest.fn(),
}));

jest.mock("../../../../model/princess/gacha", () => ({
  find: jest.fn(),
}));

jest.mock("../../../../service/AchievementEngine", () => ({
  evaluate: jest.fn().mockResolvedValue({ unlocked: [] }),
}));

const InventoryModel = jest.mocked(Inventory);
const GodStoneShopModel = jest.mocked(GodStoneShopModule);
const GachaModel = jest.mocked(GachaModule);
const AchievementEngine = jest.mocked(AchievementEngineModule);
const StoneLedger = jest.mocked(StoneLedgerModule);
const raw = jest.mocked(mysql.raw);

const USER = "U" + "a".repeat(32);

type GachaRow = NonNullable<Awaited<ReturnType<typeof GachaModule.find>>>;

interface FakeResponse {
  statusCode: number;
  body: Record<string, unknown> | undefined;
  status: (code: number) => FakeResponse;
  json: (payload: Record<string, unknown>) => FakeResponse;
}

function createRes(): FakeResponse {
  return {
    statusCode: 200,
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

/** itemId 與 itemCount 是使用者送來的，什麼型別都可能。 */
interface ExchangeRequest {
  profile: { userId: string };
  body: { itemId: unknown; itemCount: unknown };
}

const exchangeItem = (request: ExchangeRequest, res: FakeResponse) =>
  handler.exchangeItem(partial<Request>(request), stub(res));

/** 交易內的持有檢查（locking read） */
const OWNED_SQL =
  "select sum(`itemAmount`) as `amount` from `inventory` where `userId` = ? and `itemId` = ? limit ? for update";
const ownedReads = () => raw.mock.calls.filter(([sql]) => sql === OWNED_SQL);

/**
 * 交易內有兩次 locking read，順序固定：先 999（餘額，走帳本 lockBalance）再 itemId（持有）。
 * 兩邊寫進同一個 order 陣列，讓測試能斷言鎖序。
 */
function stubTrxReads({ balance = 0, owns = false } = {}) {
  const order: unknown[] = [];

  StoneLedger.lockBalance.mockImplementation(() => {
    order.push(999);
    return Promise.resolve(balance);
  });

  raw.mockImplementation(
    stub((sql: string, params: unknown[]) => {
      if (sql !== OWNED_SQL) return Promise.reject(new Error(`unexpected query: ${sql}`));
      expect(params[0]).toBe(USER);
      order.push(params[1]);
      return Promise.resolve([[{ amount: owns ? 1 : 0 }]]);
    })
  );

  return order;
}

beforeEach(() => {
  jest.clearAllMocks();

  raw.mockResolvedValue([[]]);

  InventoryModel.fetchUserOwnItems.mockResolvedValue([]);
  InventoryModel.create.mockResolvedValue(1);
  StoneLedger.lockBalance.mockResolvedValue(0);
  StoneLedger.deduct.mockResolvedValue({ balanceBefore: 0, balanceAfter: 0 });
  GodStoneShopModel.findByItemId.mockResolvedValue(partial<ShopRow>({ item_id: 101, price: 3000 }));
  GachaModel.find.mockResolvedValue(partial<GachaRow>({ ID: 101, Name: "佩可莉ーヌ", Star: "3" }));
  AchievementEngine.evaluate.mockResolvedValue({ unlocked: [] });
});

const req = () => ({ profile: { userId: USER }, body: { itemId: 101, itemCount: 1 } });

function expectNothingWritten() {
  expect(InventoryModel.create).not.toHaveBeenCalled();
  expect(StoneLedger.deduct).not.toHaveBeenCalled();
  expect(StoneLedger.grant).not.toHaveBeenCalled();
}

describe("itemCount 信任邊界", () => {
  it.each<[unknown, string]>([
    [2, "多份"],
    [5, "多份"],
    [100, "多份"],
    [0, "零"],
    [-1, "負數"],
    [-100, "大量負數"],
    [1.5, "小數"],
    [1.0000001, "近似 1 的小數"],
    ["1abc", "髒字串"],
    ["", "空字串"],
    [null, "null"],
    [undefined, "缺值"],
    [true, "布林"],
    [[1], "陣列"],
    [{ valueOf: () => 1 }, "偽裝成 1 的物件"],
    [Number.NaN, "NaN"],
    [Number.POSITIVE_INFINITY, "Infinity"],
  ])("itemCount=%p（%s）回 400 且完全不寫入、不扣款", async itemCount => {
    const res = createRes();
    stubTrxReads({ balance: 999999 });

    await exchangeItem({ profile: { userId: USER }, body: { itemId: 101, itemCount } }, res);

    expect(res.statusCode).toBe(400);
    expectNothingWritten();
    // 連交易都不該開，錢不可能動
    expect(mysql.transaction).not.toHaveBeenCalled();
  });

  it.each([1, "1", " 1 "])("itemCount=%p 是唯一合法值", async itemCount => {
    stubTrxReads({ balance: 5000 });
    const res = createRes();

    await exchangeItem({ profile: { userId: USER }, body: { itemId: 101, itemCount } }, res);

    expect(res.statusCode).toBe(200);
    expect(res.body?.["itemCount"]).toBe(1);
  });

  it("寫入的 itemAmount 用常數 1，不是使用者送來的值", async () => {
    stubTrxReads({ balance: 5000 });

    await exchangeItem(
      { profile: { userId: USER }, body: { itemId: 101, itemCount: "1" } },
      createRes()
    );

    expect(InventoryModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ itemAmount: 1 }),
      expect.anything()
    );
  });

  it("成就的 spend 也只算一份，不會被 itemCount 放大", async () => {
    stubTrxReads({ balance: 5000 });

    await exchangeItem(
      { profile: { userId: USER }, body: { itemId: 101, itemCount: "1" } },
      createRes()
    );

    expect(AchievementEngine.evaluate).toHaveBeenCalledWith(
      USER,
      "shop_exchange",
      expect.objectContaining({ spend: 3000 })
    );
  });
});

describe("itemId 驗證", () => {
  it.each([0, -1, 1.5, "abc", null, undefined, true, [101]])(
    "itemId=%p 回 400，不查商品也不開交易",
    async itemId => {
      const res = createRes();

      await exchangeItem({ profile: { userId: USER }, body: { itemId, itemCount: 1 } }, res);

      expect(res.statusCode).toBe(400);
      expect(GodStoneShopModel.findByItemId).not.toHaveBeenCalled();
      expectNothingWritten();
    }
  );

  it("itemId=999（女神石本身）不能拿來兌換", async () => {
    const res = createRes();

    await exchangeItem({ profile: { userId: USER }, body: { itemId: 999, itemCount: 1 } }, res);

    expect(res.statusCode).toBe(400);
    expect(GodStoneShopModel.findByItemId).not.toHaveBeenCalled();
    expectNothingWritten();
  });
});

describe("商品資料防呆", () => {
  it.each([null, undefined, "abc", -100])("price=%p 時拒絕兌換，不會反向加錢", async price => {
    GodStoneShopModel.findByItemId.mockResolvedValue(
      partial<ShopRow>({ item_id: 101, price: stub(price) })
    );
    stubTrxReads({ balance: 999999 });
    const res = createRes();

    await exchangeItem(req(), res);

    expect(res.statusCode).toBe(400);
    expectNothingWritten();
  });

  it("商品不存在回 400，不動金流", async () => {
    GodStoneShopModel.findByItemId.mockResolvedValue(undefined);
    const res = createRes();

    await exchangeItem(req(), res);

    expect(res.statusCode).toBe(400);
    expectNothingWritten();
  });

  it("gacha_pool 查無角色時拒絕（否則 attributes 會寫入 undefined 星數）", async () => {
    GachaModel.find.mockResolvedValue(undefined);
    stubTrxReads({ balance: 999999 });
    const res = createRes();

    await exchangeItem(req(), res);

    expect(res.statusCode).toBe(400);
    expectNothingWritten();
  });
});

describe("重複持有的權威檢查", () => {
  it("交易外 fast-path 命中就直接擋，省一趟交易", async () => {
    InventoryModel.fetchUserOwnItems.mockResolvedValue([
      partial<InventoryModule.InventoryRow>({ itemId: 101 }),
    ]);
    const res = createRes();

    await exchangeItem(req(), res);

    expect(res.statusCode).toBe(400);
    expect(GodStoneShopModel.findByItemId).not.toHaveBeenCalled();
    expect(mysql.transaction).not.toHaveBeenCalled();
  });

  it("fast-path 沒看到（並發第二筆讀到舊快照）時，交易內的 locking read 仍會擋下", async () => {
    // 這正是兩個並發兌換同角色的情境：兩邊的 fetchUserOwnItems 都回空。
    InventoryModel.fetchUserOwnItems.mockResolvedValue([]);
    stubTrxReads({ balance: 999999, owns: true });
    const res = createRes();

    await exchangeItem(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body?.["error"]).toBe("api.error.gacha.shop.exchanged");
    expectNothingWritten();
  });

  it("持有檢查用 FOR UPDATE，後到的並發請求才會排隊", async () => {
    stubTrxReads({ balance: 5000, owns: false });

    await exchangeItem(req(), createRes());

    // 餘額一次（帳本的 lockBalance）+ 持有一次（FOR UPDATE），兩次都要鎖
    expect(StoneLedger.lockBalance).toHaveBeenCalledTimes(1);
    expect(StoneLedger.lockBalance).toHaveBeenCalledWith(USER, mysql);
    expect(StoneLedger.getBalance).not.toHaveBeenCalled();
    expect(ownedReads()).toHaveLength(1);
  });

  it("鎖序是 999（餘額）→ itemId（持有），與 PublicMarketService 一致", async () => {
    const order = stubTrxReads({ balance: 5000, owns: false });

    await exchangeItem(req(), createRes());

    expect(order).toEqual([999, 101]);
  });

  it("已持有優先於餘額不足：兩者同時成立時回「已兌換過」", async () => {
    stubTrxReads({ balance: 0, owns: true });
    const res = createRes();

    await exchangeItem(req(), res);

    expect(res.body?.["error"]).toBe("api.error.gacha.shop.exchanged");
    expectNothingWritten();
  });
});

describe("女神石兌換金流", () => {
  it("扣款是 append-only：只插一列負數，不刪任何既有帳列", async () => {
    stubTrxReads({ balance: 5000 });
    const res = createRes();

    await exchangeItem(req(), res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ userId: USER, itemId: 101, remainGodStone: 2000 });

    expect(StoneLedger.deduct).toHaveBeenCalledTimes(1);
    expect(StoneLedger.deduct).toHaveBeenCalledWith({
      userId: USER,
      amount: 3000,
      kind: "god_stone_shop_exchange",
      ref: 101,
      trx: mysql,
    });
    expect(mysql.del).not.toHaveBeenCalled();
    expect(mysql.delete).not.toHaveBeenCalled();
    expect(raw.mock.calls.filter(([sql]) => /^delete/i.test(sql))).toEqual([]);
  });

  it("餘額檢查在交易內，並發兌換才會排隊", async () => {
    stubTrxReads({ balance: 5000 });

    await exchangeItem(req(), createRes());

    expect(mysql.transaction).toHaveBeenCalled();
    expect(StoneLedger.lockBalance).toHaveBeenCalledWith(USER, mysql);
    expect(ownedReads()).toHaveLength(1);
  });

  it("餘額不足回 400，且不寫入任何東西", async () => {
    stubTrxReads({ balance: 100 });
    const res = createRes();

    await exchangeItem(req(), res);

    expect(res.statusCode).toBe(400);
    expect(res.body?.["error"]).toBe("api.error.gacha.shop.notEnoughGodStone");
    expectNothingWritten();
  });

  it("餘額剛好等於售價可以兌換（邊界不能少一塊）", async () => {
    stubTrxReads({ balance: 3000 });
    const res = createRes();

    await exchangeItem(req(), res);

    expect(res.statusCode).toBe(200);
    expect(res.body?.["remainGodStone"]).toBe(0);
  });

  it("物品與扣款在同一筆交易內寫入（不會扣了錢拿不到東西）", async () => {
    stubTrxReads({ balance: 5000 });
    const order: [string, boolean][] = [];
    InventoryModel.create.mockImplementation((_data, trx) => {
      order.push(["create", trx != null]);
      return Promise.resolve(1);
    });
    StoneLedger.deduct.mockImplementation(({ trx }) => {
      order.push(["decrease", trx != null]);
      return Promise.resolve({ balanceBefore: 5000, balanceAfter: 2000 });
    });

    await exchangeItem(req(), createRes());

    expect(order).toEqual([
      ["create", true],
      ["decrease", true],
    ]);
  });

  it("成就在交易之後結算，且爆炸不影響已完成的兌換", async () => {
    stubTrxReads({ balance: 5000 });
    AchievementEngine.evaluate.mockRejectedValue(new Error("boom"));
    const res = createRes();

    await exchangeItem(req(), res);

    expect(res.statusCode).toBe(200);
    expect(AchievementEngine.evaluate).toHaveBeenCalled();
  });
});
