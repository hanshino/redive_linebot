// A private trade changes hands once. The status read at the top of buy() and cancel() is only a
// fast path: what decides is the conditional update, which these tests pin down.
import * as Inventory from "../../src/model/application/Inventory";
import * as MarketDetail from "../../src/model/application/MarketDetail";
import type { MarketListing } from "../../src/model/application/MarketDetail";
import * as TradeHistory from "../../src/model/application/TradeHistory";
import * as AchievementEngine from "../../src/service/AchievementEngine";
import * as StoneLedger from "../../src/service/StoneLedger";
import * as TradeService from "../../src/service/TradeService";
import { mysql } from "../../src/util/mysql";

const SELLER = "Useller";
const BUYER = "Ubuyer";

function openTrade(): MarketListing {
  return {
    id: 7,
    item_id: 1001,
    seller_id: SELLER,
    price: 500,
    quantity: 1,
    sell_target_list: [BUYER],
    status: MarketDetail.status.open,
    created_at: new Date("2026-12-01T00:00:00Z"),
    sold_at: null,
    closed_at: null,
    name: "佩可莉姆",
    image: null,
    star: "3",
  };
}

describe("MarketDetail status changes", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(mysql.raw).mockResolvedValue([{ insertId: 0, affectedRows: 0 }]);
  });

  it.each([
    ["setSold", MarketDetail.setSold],
    ["setClosed", MarketDetail.setClosed],
  ])("%s only updates a trade that is still open", async (_name, change) => {
    const updated = await change(7);

    const [query, bindings] = jest.mocked(mysql.raw).mock.calls[0] ?? [];
    expect(query).toMatch(/where `id` = \? and `status` = \?$/);
    expect(bindings).toEqual(expect.arrayContaining([7, MarketDetail.status.open]));
    expect(updated).toBe(0);
  });
});

describe("TradeService.buy", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(MarketDetail, "getById").mockResolvedValue(openTrade());
    jest.spyOn(StoneLedger, "getBalance").mockResolvedValue(1000);
    jest.spyOn(StoneLedger, "lockBalance").mockResolvedValue(1000);
    jest.spyOn(StoneLedger, "deduct").mockResolvedValue({ balanceBefore: 1000, balanceAfter: 500 });
    jest.spyOn(StoneLedger, "grant").mockResolvedValue({ granted: true, balanceAfter: 500 });
    jest.spyOn(Inventory, "getUserOwnCountByItemId").mockResolvedValue(undefined);
    jest
      .spyOn(Inventory, "findAttributesForUpdate")
      .mockResolvedValue({ attributes: [{ key: "star", value: 5 }] });
    jest.spyOn(Inventory, "deleteUserItem").mockResolvedValue(1);
    jest.spyOn(Inventory, "create").mockResolvedValue(11);
    jest.spyOn(TradeHistory, "create").mockResolvedValue(21);
    jest.spyOn(AchievementEngine, "evaluate").mockResolvedValue({ unlocked: [] });
  });

  it("claims the trade before anything moves, then moves the item and the 女神石", async () => {
    jest.spyOn(MarketDetail, "setSold").mockResolvedValue(1);

    await expect(TradeService.buy(BUYER, "7")).resolves.toEqual({ ok: true });

    const claimedAt = jest.mocked(MarketDetail.setSold).mock.invocationCallOrder[0] ?? Infinity;
    for (const write of [
      StoneLedger.lockBalance,
      Inventory.deleteUserItem,
      Inventory.create,
      StoneLedger.deduct,
      StoneLedger.grant,
      TradeHistory.create,
    ]) {
      expect(jest.mocked(write).mock.invocationCallOrder[0]).toBeGreaterThan(claimedAt);
    }
  });

  it("hands the buyer the character at the star the seller raised it to", async () => {
    jest.spyOn(MarketDetail, "setSold").mockResolvedValue(1);

    await TradeService.buy(BUYER, "7");

    expect(Inventory.findAttributesForUpdate).toHaveBeenCalledWith(SELLER, 1001, expect.anything());
    expect(jest.mocked(Inventory.create).mock.calls[0]?.[0]).toMatchObject({
      userId: BUYER,
      itemId: 1001,
      attributes: JSON.stringify([{ key: "star", value: 5 }]),
    });
  });

  it.each([
    ["stored as text", '[{"key":"star","value":4}]', 4],
    ["missing", null, 1],
    ["empty", [], 1],
  ])("reads the seller's attributes when they are %s", async (_how, attributes, star) => {
    jest.spyOn(MarketDetail, "setSold").mockResolvedValue(1);
    jest.spyOn(Inventory, "findAttributesForUpdate").mockResolvedValue({ attributes });

    await TradeService.buy(BUYER, "7");

    expect(jest.mocked(Inventory.create).mock.calls[0]?.[0].attributes).toBe(
      JSON.stringify([{ key: "star", value: star }])
    );
  });

  it("fails the trade when the seller no longer holds the character", async () => {
    jest.spyOn(MarketDetail, "setSold").mockResolvedValue(1);
    jest.spyOn(Inventory, "findAttributesForUpdate").mockResolvedValue(undefined);

    await expect(TradeService.buy(BUYER, "7")).rejects.toThrow();
    expect(Inventory.create).not.toHaveBeenCalled();
    expect(StoneLedger.deduct).not.toHaveBeenCalled();
  });

  it("refuses, and moves nothing, when another request took the trade first", async () => {
    jest.spyOn(MarketDetail, "setSold").mockResolvedValue(0);

    await expect(TradeService.buy(BUYER, "7")).resolves.toEqual({ ok: false, code: "notOpen" });

    expect(Inventory.deleteUserItem).not.toHaveBeenCalled();
    expect(Inventory.create).not.toHaveBeenCalled();
    expect(StoneLedger.deduct).not.toHaveBeenCalled();
    expect(StoneLedger.grant).not.toHaveBeenCalled();
    expect(TradeHistory.create).not.toHaveBeenCalled();
    expect(AchievementEngine.evaluate).not.toHaveBeenCalled();
  });
});

describe("TradeService.cancel", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(MarketDetail, "find").mockResolvedValue({
      ...openTrade(),
      sell_target: 1,
      updated_at: new Date("2026-12-01T00:00:00Z"),
    });
  });

  it("closes an open trade", async () => {
    jest.spyOn(MarketDetail, "setClosed").mockResolvedValue(1);
    await expect(TradeService.cancel(SELLER, "7")).resolves.toEqual({ ok: true });
  });

  it("refuses when a buy sold the trade after it was read", async () => {
    jest.spyOn(MarketDetail, "setClosed").mockResolvedValue(0);
    await expect(TradeService.cancel(SELLER, "7")).resolves.toEqual({ ok: false, code: "notOpen" });
  });
});
