// buyMonthCard 改走共用 SubscribeCardCouponService.issue 後行為不變的回歸：
// 扣款與發卡仍在同一交易，任一步失敗需完整回滾（女神石不能被扣走卻沒拿到序號）。
// 另含購卡競態修正的決策分支：交易內先鎖 user 列 → 同交易讀餘額 → 判斷 → issue → debit；
// 查無 user 列 fail closed。真實鎖/併發行為見 SubscribeController.redeem.test.js（真 DB）。
//
import { partial, stub } from "../../../../__tests__/helpers/partial";
import type * as Bot from "../../../lib/bot";
import type { NewSubscribeCardCoupon } from "../../../model/subscription/SubscribeCardCoupon";
import * as StoneLedgerServiceModule from "../../../service/stone/StoneLedgerService";
import * as SubscribeCardCouponServiceModule from "../../../service/subscription/SubscribeCardCouponService";
import { DefaultLogger } from "../../../util/logger";
import { mysql } from "../../../util/mysql";
import type * as SubscribeControllerModule from "../SubscribeController";

jest.mock("../../../service/stone/StoneLedgerService", () => ({
  grant: jest.fn(),
  deduct: jest.fn(),
  transfer: jest.fn(),
  getBalance: jest.fn(),
  lockBalance: jest.fn(),
}));
jest.mock("../../../service/subscription/SubscribeCardCouponService", () => ({
  issue: jest.fn(),
}));
jest.mock("../../../service/achievement/AchievementEngineService", () => ({
  evaluate: jest.fn().mockResolvedValue({ unlocked: [] }),
}));
jest.mock("../../common/unlockNotice", () => ({
  notifyUnlocks: jest.fn().mockResolvedValue(undefined),
}));

const StoneLedgerService = jest.mocked(StoneLedgerServiceModule);
// 餘額解析（DECIMAL 字串、null、壞值）是帳本的責任；這裡借用真的 lockBalance 讀一條假的 trx，
// 讓 controller 在「帳本實際會回什麼」之上做決策，而不是在測試裡自己假設解析結果。
const { lockBalance: realLockBalance } = jest.requireActual<typeof StoneLedgerServiceModule>(
  "../../../service/stone/StoneLedgerService"
);
const SubscribeCardCouponService = jest.mocked(SubscribeCardCouponServiceModule);
const transaction = jest.mocked(mysql.transaction);

// 使用 facade 的真 router symbols 取得 buyMonthCard handler，保留全域 fake getClient/chain；
// controller 載入時就會用到 router symbols，所以在換好之後才載入。
const mockBot = jest.requireMock<typeof Bot>("../../../lib/bot");
const { router, route, text, line } = jest.requireActual<typeof Bot>("../../../lib/bot");
Object.assign(mockBot, { router, route, text, line });
const SubscribeController =
  jest.requireActual<typeof SubscribeControllerModule>("../SubscribeController");

interface FakeContext {
  event: { source: { userId: string } };
  replyText: jest.Mock;
}

function ctx(userId = "U" + "1".repeat(32)): FakeContext {
  return {
    event: { source: { userId } },
    replyText: jest.fn().mockResolvedValue(undefined),
  };
}

function props(number = "1") {
  return { match: { groups: { number } } };
}

function callBuyMonthCard(context: FakeContext, number: string): Promise<void> {
  const [buy] = SubscribeController.privateRouter;
  if (!buy) throw new Error("no buyMonthCard route");
  return buy.action(stub(context), stub(props(number))) as Promise<void>;
}

// amount 以字串傳入，模擬 mysql2 回傳字串型態的數值；null 代表讀不到數值。
function setBalance(amount: string | null): void {
  StoneLedgerService.lockBalance.mockImplementation(userId =>
    realLockBalance(userId, stub({ raw: () => Promise.resolve([[{ balance: amount }]]) }))
  );
}

const userLock = jest.fn();

/** When `mock` was first called, among all calls of all mocks. */
function firstCallOrder(mock: { mock: { invocationCallOrder: number[] } }): number {
  const [order] = mock.mock.invocationCallOrder;
  if (order === undefined) throw new Error("the mock was never called");
  return order;
}

beforeEach(() => {
  jest.clearAllMocks();
  setBalance(String(300 * 10000));
  StoneLedgerService.deduct.mockResolvedValue({ balanceBefore: 0, balanceAfter: 0 });
  SubscribeCardCouponService.issue.mockResolvedValue([
    partial<NewSubscribeCardCoupon>({ serial_number: "s1" }),
  ]);
  transaction.mockImplementation(stub((work: (trx: unknown) => unknown) => work(mysql)));
  // 唯一直接打到 mysql mock 的查詢是 user 列鎖（UserModel.lockByPlatformId）。
  userLock.mockResolvedValue([[{ id: 1 }]]);
  jest.mocked(mysql.raw).mockImplementation(userLock);
});

describe("SubscribeController.buyMonthCard", () => {
  it("1 張卡：cost=50萬女神石，issue 帶 count=1, cardKey=month", async () => {
    const c = ctx();
    await callBuyMonthCard(c, "1");

    expect(SubscribeCardCouponService.issue).toHaveBeenCalledWith(
      expect.objectContaining({ cardKey: "month", count: 1, issuedBy: "system" }),
      expect.anything()
    );
    expect(StoneLedgerService.deduct).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: c.event.source.userId,
        amount: 50 * 10000,
        kind: "buy_month_card",
      })
    );
  });

  it("3 張卡：cost=135萬女神石，issue 帶 count=3", async () => {
    const c = ctx();
    await callBuyMonthCard(c, "3");

    expect(SubscribeCardCouponService.issue).toHaveBeenCalledWith(
      expect.objectContaining({ count: 3 }),
      expect.anything()
    );
    expect(StoneLedgerService.deduct).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 135 * 10000, kind: "buy_month_card" })
    );
  });

  it("5 張卡：cost=220萬女神石，issue 帶 count=5", async () => {
    const c = ctx();
    await callBuyMonthCard(c, "5");

    expect(SubscribeCardCouponService.issue).toHaveBeenCalledWith(
      expect.objectContaining({ count: 5 }),
      expect.anything()
    );
    expect(StoneLedgerService.deduct).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 220 * 10000, kind: "buy_month_card" })
    );
  });

  it("女神石不足時：不呼叫 issue、不扣款，回 not_enough_money", async () => {
    setBalance("0");
    const c = ctx();

    await callBuyMonthCard(c, "1");

    expect(SubscribeCardCouponService.issue).not.toHaveBeenCalled();
    expect(StoneLedgerService.deduct).not.toHaveBeenCalled();
    expect(c.replyText).toHaveBeenCalledWith("message.subscribe.not_enough_money");
  });

  it("剛好 50 萬：整數比較 >= 通過；49 萬 9999：拒絕", async () => {
    setBalance("500000");
    await callBuyMonthCard(ctx(), "1");
    expect(SubscribeCardCouponService.issue).toHaveBeenCalledTimes(1);

    jest.clearAllMocks();
    setBalance("499999");
    const c = ctx();
    await callBuyMonthCard(c, "1");
    expect(SubscribeCardCouponService.issue).not.toHaveBeenCalled();
    expect(c.replyText).toHaveBeenCalledWith("message.subscribe.not_enough_money");
  });

  it("餘額讀到 null：視為 0，拒絕且不扣款（不得 NaN 放行）", async () => {
    setBalance(null);
    const c = ctx();

    await callBuyMonthCard(c, "1");

    expect(SubscribeCardCouponService.issue).not.toHaveBeenCalled();
    expect(StoneLedgerService.deduct).not.toHaveBeenCalled();
    expect(c.replyText).toHaveBeenCalledWith("message.subscribe.not_enough_money");
  });

  it("餘額不是可解析整數：fail closed 拒絕，不放行", async () => {
    setBalance("not-a-number");
    const spy = jest.spyOn(DefaultLogger, "error").mockImplementation(() => undefined);
    const c = ctx();

    await callBuyMonthCard(c, "1");

    expect(SubscribeCardCouponService.issue).not.toHaveBeenCalled();
    expect(StoneLedgerService.deduct).not.toHaveBeenCalled();
    // 帳本對讀不懂的餘額直接丟例外，所以這是系統錯誤，不是「女神石不足」。
    expect(c.replyText).toHaveBeenCalledWith(
      expect.stringContaining("message.error_contact_admin")
    );
    expect(c.replyText).not.toHaveBeenCalledWith("message.subscribe.buy_month_card_success");
    spy.mockRestore();
  });

  it("查無 user 列（鎖不到玩家）：fail closed，不讀餘額、不 issue、不扣款，回 error_contact_admin", async () => {
    userLock.mockResolvedValue([[]]);
    const spy = jest.spyOn(DefaultLogger, "error").mockImplementation(() => undefined);
    const c = ctx();

    await callBuyMonthCard(c, "1");

    expect(StoneLedgerService.lockBalance).not.toHaveBeenCalled();
    expect(SubscribeCardCouponService.issue).not.toHaveBeenCalled();
    expect(StoneLedgerService.deduct).not.toHaveBeenCalled();
    expect(c.replyText).toHaveBeenCalledWith(
      expect.stringContaining("message.error_contact_admin")
    );
    expect(c.replyText).not.toHaveBeenCalledWith("message.subscribe.not_enough_money");
    expect(spy.mock.calls.map(a => a.join(" ")).join("\n")).toContain("USER_NOT_FOUND");
    spy.mockRestore();
  });

  it("順序：交易內先 user 列 FOR UPDATE → 同交易讀餘額 → issue → debit；餘額讀取與 debit 都帶 trx", async () => {
    await callBuyMonthCard(ctx(), "1");

    expect(userLock).toHaveBeenCalledTimes(1);
    expect(userLock.mock.calls[0]?.[0]).toMatch(/from `user`.*for update/i);
    const order = [
      firstCallOrder(userLock),
      firstCallOrder(StoneLedgerService.lockBalance),
      firstCallOrder(SubscribeCardCouponService.issue),
      firstCallOrder(StoneLedgerService.deduct),
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(mysql.transaction).toHaveBeenCalledTimes(1);
    // 全域 mock 的 transaction 把 mysql 本身當 trx 傳入；餘額讀取與扣款都必須拿到同一個 trx。
    expect(StoneLedgerService.lockBalance).toHaveBeenCalledWith(expect.any(String), mysql);
    expect(StoneLedgerService.deduct).toHaveBeenCalledWith(expect.objectContaining({ trx: mysql }));
    expect(SubscribeCardCouponService.issue).toHaveBeenCalledWith(expect.anything(), mysql);
  });

  it("issue 失敗時：交易整筆失敗，deduct 不會被呼叫（同一 transaction callback 內，issue 先執行）", async () => {
    SubscribeCardCouponService.issue.mockRejectedValue(new Error("issue failed"));
    const c = ctx();

    await callBuyMonthCard(c, "1");

    expect(StoneLedgerService.deduct).not.toHaveBeenCalled();
    expect(c.replyText).toHaveBeenCalledWith(
      expect.stringContaining("message.error_contact_admin")
    );
  });

  it("deduct 失敗時：mysql.transaction 的 callback reject，視為整筆回滾", async () => {
    StoneLedgerService.deduct.mockRejectedValue(new Error("insufficient"));
    const c = ctx();

    await callBuyMonthCard(c, "1");

    expect(c.replyText).toHaveBeenCalledWith(
      expect.stringContaining("message.error_contact_admin")
    );
  });

  it("sentinel：例外 message 帶假金額/序號時，log 絕不能印出該原始字串", async () => {
    const spy = jest.spyOn(DefaultLogger, "error").mockImplementation(() => undefined);
    const SENTINEL_AMOUNT = "9999999.99";
    const SENTINEL_SERIAL = "11111111-2222-3333-4444-555555555555";
    const sqlLikeError = Object.assign(
      new Error(
        `insert into subscribe_card_coupon (serial_number) values ('${SENTINEL_SERIAL}') - amount=${SENTINEL_AMOUNT}`
      ),
      {
        code: "ER_DUP_ENTRY",
        sqlMessage: `Duplicate entry '${SENTINEL_SERIAL}' amount=${SENTINEL_AMOUNT}`,
      }
    );
    SubscribeCardCouponService.issue.mockRejectedValue(sqlLikeError);
    const c = ctx();

    await callBuyMonthCard(c, "1");

    const loggedText = spy.mock.calls.map(args => args.join(" ")).join("\n");
    expect(loggedText).not.toContain(SENTINEL_AMOUNT);
    expect(loggedText).not.toContain(SENTINEL_SERIAL);
    spy.mockRestore();
  });
});
