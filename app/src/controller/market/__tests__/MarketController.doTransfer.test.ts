// ATM 轉帳確認：同一筆申請不論被確認幾次都只轉一次。
import * as AchievementEngineService from "../../../service/achievement/AchievementEngineService";
import * as StoneLedgerServiceModule from "../../../service/stone/StoneLedgerService";
import { redis as redisClient } from "../../../util/redis";
import * as MarketController from "../MarketController";

jest.mock("../../../service/stone/StoneLedgerService", () => {
  class InsufficientStoneError extends Error {}
  return { transfer: jest.fn(), getBalance: jest.fn(), InsufficientStoneError };
});
jest.mock("../../../service/achievement/AchievementEngineService", () => ({
  evaluate: jest.fn().mockResolvedValue({ unlocked: [] }),
}));
jest.mock("../../common/unlockNotice", () => ({ notifyUnlocks: jest.fn() }));
jest.mock("../../../templates/market/Market", () => ({}));

const StoneLedgerService = jest.mocked(StoneLedgerServiceModule);
const redis = jest.mocked(redisClient);

const SOURCE = "U" + "a".repeat(32);
const TARGET = "U" + "b".repeat(32);
const TRANSFER_ID = "transfer-1";
const stored = JSON.stringify({
  sourceId: SOURCE,
  targetId: TARGET,
  amount: 500,
  targetName: "Bob",
});

const makeContext = (userId = SOURCE) => ({
  event: { source: { userId, displayName: "Alice" } },
  replyText: jest.fn(),
});
const confirm = (context: ReturnType<typeof makeContext>) =>
  MarketController.doTransfer(context, { payload: { transferId: TRANSFER_ID } });

describe("MarketController.doTransfer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    redis.get.mockResolvedValue(stored);
    redis.del.mockResolvedValue(1);
    StoneLedgerService.transfer.mockResolvedValue({ balanceBefore: 1000, balanceAfter: 500 });
  });

  test("a confirmed request transfers once and reports success", async () => {
    const context = makeContext();

    await confirm(context);

    expect(StoneLedgerService.transfer).toHaveBeenCalledWith({
      fromUserId: SOURCE,
      toUserId: TARGET,
      amount: 500,
    });
    expect(AchievementEngineService.evaluate).toHaveBeenCalledWith(SOURCE, "atm_transfer", {
      amount: 500,
    });
    expect(context.replyText).toHaveBeenCalledWith("message.trade.transfer_money_success");
  });

  test("the same request confirmed twice at once transfers only once", async () => {
    // Both confirmations read the request before either removes it; only one DEL wins.
    redis.del.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    const first = makeContext();
    const second = makeContext();

    await Promise.all([confirm(first), confirm(second)]);

    expect(StoneLedgerService.transfer).toHaveBeenCalledTimes(1);
    expect(first.replyText).toHaveBeenCalledTimes(1);
    expect(second.replyText).not.toHaveBeenCalled();
  });

  test("someone other than the sender cannot confirm or consume the request", async () => {
    const context = makeContext(TARGET);

    await confirm(context);

    expect(redis.del).not.toHaveBeenCalled();
    expect(StoneLedgerService.transfer).not.toHaveBeenCalled();
  });

  test("an expired request does nothing", async () => {
    redis.get.mockResolvedValue(null);
    const context = makeContext();

    await confirm(context);

    expect(StoneLedgerService.transfer).not.toHaveBeenCalled();
    expect(context.replyText).not.toHaveBeenCalled();
  });

  test("insufficient 餘額 consumes the request", async () => {
    StoneLedgerService.transfer.mockRejectedValue(
      new StoneLedgerService.InsufficientStoneError({ userId: SOURCE, balance: 0, amount: 500 })
    );
    const context = makeContext();

    await confirm(context);

    expect(redis.set).not.toHaveBeenCalled();
    expect(context.replyText).toHaveBeenCalledWith("message.trade.transfer_money_not_enough");
  });

  // The transaction may have committed even though the call threw, so the request stays consumed.
  test("an unexpected failure does not put the request back", async () => {
    StoneLedgerService.transfer.mockRejectedValue(new Error("connection lost"));
    const context = makeContext();

    await confirm(context);

    expect(redis.set).not.toHaveBeenCalled();
    expect(context.replyText).toHaveBeenCalledWith("message.trade.transfer_money_failed");
  });
});
