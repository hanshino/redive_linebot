// All IO is mocked by setup.js or below; exercise real subscription qualification.
jest.mock("../JankenService", () => ({
  settleMatchInTransaction: jest.fn(),
  isRetryableLockError: jest.fn(() => false),
}));
const { mysql } = require("../../util/mysql");
const SubscribeUser = require("../../model/application/SubscribeUser");
const Preference = require("../../model/application/UserAutoPreference");
const Participant = require("../../model/application/JankenAutoMatchParticipant");
const Run = require("../../model/application/JankenAutoMatchRun");
const Core = require("../JankenService");
const Service = require("../JankenAutoMatchmakingService");
const ResultService = require("../JankenAutoMatchResultService");

const now = new Date("2026-09-16T12:00:00Z");
const row = (key, start = +now - 1, end = +now + 1) => ({
  subscribe_card_key: key,
  start_at: new Date(start),
  end_at: new Date(end),
});

afterEach(() => jest.restoreAllMocks());
beforeEach(() => jest.clearAllMocks());

test("Plus-only half-open interval, no ordinary/season fallback", () => {
  expect(SubscribeUser.eligibleAutoMatchCardKeys).toEqual(["month_plus"]);
  for (const key of ["month", "season", "unknown"]) {
    expect(SubscribeUser.hasActiveAutoMatchAt([row(key)], now)).toBe(false);
  }
  expect(SubscribeUser.hasActiveAutoMatchAt([row("month_plus", +now)], now)).toBe(true);
  expect(SubscribeUser.hasActiveAutoMatchAt([row("month_plus", +now + 1)], now)).toBe(false);
  expect(
    SubscribeUser.hasActiveAutoMatchAt([row("month_plus", +now - 1, +now), row("season")], now)
  ).toBe(false);
});

test("all-row lock uses supplied transaction and ascending id, never a card filter", async () => {
  const trx = { raw: jest.fn().mockResolvedValue([[]]) };
  await SubscribeUser.lockAllByUser("u", trx);
  expect(trx.raw).toHaveBeenCalledTimes(1);
  expect(trx.raw).toHaveBeenCalledWith(
    "select * from `subscribe_user` where `user_id` = ? order by `id` asc for update",
    ["u"]
  );
  expect(mysql.raw).not.toHaveBeenCalled();
});

test("manifest SQL uses central Plus keys and current-time bounds", async () => {
  jest.spyOn(Run, "tryClaim").mockResolvedValue(true);
  jest.spyOn(Participant, "findByeUserIds").mockResolvedValue([]);
  const trx = { raw: jest.fn().mockResolvedValue([[]]) };
  mysql.transaction.mockImplementationOnce(cb => cb(trx));
  await Service.createDailyManifest({ runDate: "2026-09-16", now });
  expect(trx.raw).toHaveBeenCalledTimes(1);
  const [sql, params] = trx.raw.mock.calls[0];
  expect(sql).toContain("`s`.`subscribe_card_key` in (?)");
  expect(sql).toContain("`s`.`start_at` <= ? and `s`.`end_at` > ?");
  // auto_match_enabled = 1, the card keys, then start_at <= now and end_at > now.
  expect(params).toEqual([1, ...SubscribeUser.eligibleAutoMatchCardKeys, now, now]);
});

test.each(["month", "season", "expired_plus", "month_plus"])(
  "execution rechecks %s rather than trusting manifest",
  async key => {
    const participants = ["b", "a"].map((id, index) => ({
      user_id: id,
      role: index ? "p2" : "p1",
      status: "not_started",
      run_date: "2026-09-16",
      match_generation: 1,
      bet_generation: 1,
      bet_enabled: 1,
      bet_cap: 500,
    }));
    jest.spyOn(Participant, "findByMatchId").mockResolvedValue(participants);
    jest.spyOn(Participant, "markFailed").mockResolvedValue();
    const lock = jest
      .spyOn(SubscribeUser, "lockAllByUser")
      .mockResolvedValue(
        key === "expired_plus" ? [row("month_plus", +now - 1, +now), row("month")] : [row(key)]
      );
    jest.spyOn(Preference, "lockByUserId").mockResolvedValue({
      auto_match_enabled: 1,
      auto_match_generation: 1,
      auto_match_bet_enabled: 1,
      auto_match_bet_generation: 1,
      auto_match_bet_cap: 500,
    });
    let authorization;
    Core.settleMatchInTransaction.mockImplementation(async (trx, params) => {
      // Real core owns user/participant locks; this seam tests only its authorization hook.
      authorization = await params.auto.authorize({ trx, participants });
      if (!authorization.proceed)
        throw Object.assign(new Error("revoked"), { code: "AUTHORIZATION_REVOKED" });
      return {};
    });
    const result = await Service.executeMatch({
      matchId: "m",
      now: new Date(+now - 1),
      clock: () => now,
    });
    expect(lock.mock.calls.map(args => args[0])).toEqual(["a", "b"]);
    expect(authorization.proceed).toBe(key === "month_plus");
    if (key === "month_plus") {
      expect(result.status).toBe("completed");
      expect(authorization.betCandidate).toBe(500);
    } else {
      expect(result.error.code).toBe("AUTHORIZATION_REVOKED");
      expect(Participant.markFailed).toHaveBeenCalledWith("m");
    }
  }
);

test("completed result remains readable without current eligibility", async () => {
  jest.spyOn(Participant, "findByUserAndDate").mockResolvedValue({
    status: "completed",
    match_id: "m",
    user_id: "u",
    role: "p1",
    opponent_user_id: "v",
  });
  const eligibility = jest
    .spyOn(SubscribeUser, "findAllByUser")
    .mockResolvedValue([row("month_plus", +now - 1, +now)]);
  mysql.raw
    .mockResolvedValueOnce([[{ p1_choice: "rock", p2_choice: "scissors" }]])
    .mockResolvedValueOnce([[{ result: 1 }]])
    .mockResolvedValueOnce([[{ display_name: "opponent" }]]);
  const result = await ResultService.getTodayResult("u", now);
  expect(result.status).toBe("completed");
  expect(result.match.result).toBe("win");
  expect(eligibility).not.toHaveBeenCalled();
});
