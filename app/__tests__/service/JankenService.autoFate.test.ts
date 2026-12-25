// JankenService.autoFateIfEligible + resolveMatch NX-lock unit tests.
import { redis } from "../../src/util/redis";
import type { UserAutoPreferenceRow } from "../../src/model/application/UserAutoPreference";
import * as UserAutoPreferenceModule from "../../src/model/application/UserAutoPreference";
import * as JankenAutoFateLogModule from "../../src/model/application/JankenAutoFateLog";
import * as SubscriptionServiceModule from "../../src/service/SubscriptionService";
import * as StoneLedgerModule from "../../src/service/StoneLedger";
import * as JankenService from "../../src/service/JankenService";
import { partial, stub } from "../helpers/partial";

jest.mock("config", () => {
  const store: Record<string, unknown> = {
    "redis.keys.jankenDecide": "jankenDecide",
    "redis.keys.jankenChallenge": "jankenChallenge",
    "minigame.janken.bet.feeRate": 0.1,
    "minigame.janken.bet.minAmount": 10,
    "minigame.janken.streak.bountyMinBet": 1000,
    "minigame.janken.streak.bountyClaimMultiplier": 5,
  };
  return {
    get: jest.fn((key: string) => store[key]),
    has: jest.fn((key: string) => key in store),
    __setForTest: (k: string, v: unknown) => {
      store[k] = v;
    },
    __reset: () => undefined,
  };
});

jest.mock("../../src/model/application/UserAutoPreference", () => ({
  findByUserId: jest.fn(),
}));
jest.mock("../../src/model/application/JankenAutoFateLog", () => ({
  create: jest.fn(),
}));
jest.mock("../../src/service/SubscriptionService", () => ({
  hasEffect: jest.fn(),
}));

jest.mock("../../src/service/StoneLedger", () => ({
  grant: jest.fn().mockResolvedValue(undefined),
  deduct: jest.fn().mockResolvedValue({ balanceBefore: 0, balanceAfter: 0 }),
  transfer: jest.fn(),
  getBalance: jest.fn().mockResolvedValue(0),
  lockBalance: jest.fn().mockResolvedValue(0),
}));

const config = jest.requireMock<{ __reset: () => void }>("config");
const UserAutoPreference = jest.mocked(UserAutoPreferenceModule);
const JankenAutoFateLog = jest.mocked(JankenAutoFateLogModule);
const SubscriptionService = jest.mocked(SubscriptionServiceModule);
const StoneLedger = jest.mocked(StoneLedgerModule);

describe("JankenService.autoFateIfEligible", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    config.__reset();
    jest.mocked(redis.set).mockResolvedValue("OK");
    jest.mocked(redis.get).mockResolvedValue(null);
    UserAutoPreference.findByUserId.mockResolvedValue(
      partial<UserAutoPreferenceRow>({ user_id: "Up2", auto_janken_fate: 1 })
    );
    SubscriptionService.hasEffect.mockResolvedValue(true);
    JankenAutoFateLog.create.mockResolvedValue(undefined);
  });

  it("auto-submits a choice and writes a log row when user is eligible and opted-in", async () => {
    const result = await JankenService.autoFateIfEligible("Up2", "match-1", "p2", {
      p1UserId: "Up1",
      p2UserId: "Up2",
    });
    expect(result.eligible).toBe(true);
    if (!result.eligible) throw new Error(result.reason);
    expect(["rock", "paper", "scissors"]).toContain(result.choice);
    expect(JankenAutoFateLog.create).toHaveBeenCalledWith({
      match_id: "match-1",
      user_id: "Up2",
      role: "p2",
      choice: result.choice,
    });
    // submitChoice writes to redis under jankenDecide:{matchId}:{userId}
    expect(redis.set).toHaveBeenCalledWith(
      "jankenDecide:match-1:Up2",
      result.choice,
      expect.objectContaining({ expiration: { type: "EX", value: 60 * 60 } })
    );
  });

  it("no-ops when user has no preference row", async () => {
    UserAutoPreference.findByUserId.mockResolvedValueOnce(stub(null));
    const result = await JankenService.autoFateIfEligible("Up2", "match-1", "p2", {
      p1UserId: "Up1",
      p2UserId: "Up2",
    });
    expect(result.eligible).toBe(false);
    expect(JankenAutoFateLog.create).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
  });

  it("no-ops when user opted out (auto_janken_fate = 0)", async () => {
    UserAutoPreference.findByUserId.mockResolvedValueOnce(
      partial<UserAutoPreferenceRow>({ user_id: "Up2", auto_janken_fate: 0 })
    );
    const result = await JankenService.autoFateIfEligible("Up2", "match-1", "p2", {
      p1UserId: "Up1",
      p2UserId: "Up2",
    });
    expect(result.eligible).toBe(false);
    expect(JankenAutoFateLog.create).not.toHaveBeenCalled();
  });

  it("no-ops when user lacks the auto_janken_fate subscription entitlement", async () => {
    SubscriptionService.hasEffect.mockResolvedValueOnce(false);
    const result = await JankenService.autoFateIfEligible("Up2", "match-1", "p2", {
      p1UserId: "Up1",
      p2UserId: "Up2",
    });
    expect(result.eligible).toBe(false);
    expect(JankenAutoFateLog.create).not.toHaveBeenCalled();
    expect(redis.set).not.toHaveBeenCalled();
  });

  describe("bet-mode auto-fate (fund-leak safety)", () => {
    it("bet match: skips when auto_janken_fate_with_bet is not opted in", async () => {
      UserAutoPreference.findByUserId.mockResolvedValueOnce(
        partial<UserAutoPreferenceRow>({
          user_id: "Up2",
          auto_janken_fate: 1,
          auto_janken_fate_with_bet: 0,
        })
      );
      const result = await JankenService.autoFateIfEligible("Up2", "match-b", "p2", {
        p1UserId: "Up1",
        p2UserId: "Up2",
        betAmount: 100,
      });
      expect(result).toEqual({ eligible: false, reason: "bet_auto_fate_not_opted_in" });
      expect(JankenAutoFateLog.create).not.toHaveBeenCalled();
      // Confirm submitChoice was never called.
      expect(
        jest
          .mocked(redis.set)
          .mock.calls.some(c => String(c[0]).startsWith("jankenDecide:match-b:"))
      ).toBe(false);
    });

    it("bet match: escrow fails (insufficient funds) → skip auto-fate, no log, no submit", async () => {
      UserAutoPreference.findByUserId.mockResolvedValueOnce(
        partial<UserAutoPreferenceRow>({
          user_id: "Up2",
          auto_janken_fate: 1,
          auto_janken_fate_with_bet: 1,
        })
      );
      // First redis.set is tryEscrowOnce's NX lock acquiring → "OK"; escrowBet then
      // calls StoneLedger.lockBalance which returns insufficient balance.
      StoneLedger.lockBalance.mockResolvedValueOnce(10);
      jest.mocked(redis.set).mockResolvedValue("OK"); // escrow NX succeeds

      const result = await JankenService.autoFateIfEligible("Up2", "match-b2", "p2", {
        p1UserId: "Up1",
        p2UserId: "Up2",
        betAmount: 1000,
      });
      expect(result).toEqual({ eligible: false, reason: "insufficient_funds_for_bet" });
      expect(JankenAutoFateLog.create).not.toHaveBeenCalled();
      expect(StoneLedger.deduct).not.toHaveBeenCalled();
    });

    it("bet match: with_bet=1 and escrow succeeds → proceed with auto-fate", async () => {
      UserAutoPreference.findByUserId.mockResolvedValueOnce(
        partial<UserAutoPreferenceRow>({
          user_id: "Up2",
          auto_janken_fate: 1,
          auto_janken_fate_with_bet: 1,
        })
      );
      StoneLedger.lockBalance.mockResolvedValueOnce(10000);
      jest.mocked(redis.set).mockResolvedValue("OK");

      const result = await JankenService.autoFateIfEligible("Up2", "match-b3", "p2", {
        p1UserId: "Up1",
        p2UserId: "Up2",
        betAmount: 1000,
      });
      expect(result.eligible).toBe(true);
      if (!result.eligible) throw new Error(result.reason);
      expect(["rock", "paper", "scissors"]).toContain(result.choice);
      expect(StoneLedger.deduct).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "Up2", amount: 1000, kind: "janken_bet_escrow" })
      );
      expect(JankenAutoFateLog.create).toHaveBeenCalled();
    });
  });
});

describe("JankenService.resolveMatch NX lock (AC-12)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(redis.set).mockResolvedValue("OK");
  });

  it("second concurrent call returns null because NX lock is held", async () => {
    // First call acquires the lock (redis.set with NX returns "OK"), second returns null.
    jest
      .mocked(redis.set)
      .mockImplementationOnce(() => Promise.resolve("OK"))
      .mockImplementationOnce(() => Promise.resolve(null));

    const params = {
      matchId: "m",
      groupId: "G",
      p1UserId: "Up1",
      p2UserId: "Up2",
      p1Choice: "rock",
      p2Choice: "paper",
      betAmount: 0,
    };

    // Intentionally trigger a failure after the lock check so the first call short-circuits
    // (we only care about the lock semantics here). The second call must see the lock held.
    const call1 = JankenService.resolveMatch(params).catch(() => null);
    const call2 = JankenService.resolveMatch(params);

    await call1;
    const result2 = await call2;
    expect(result2).toBeNull();
  });
});
