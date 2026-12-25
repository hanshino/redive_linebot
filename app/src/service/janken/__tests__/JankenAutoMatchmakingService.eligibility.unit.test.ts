// All IO is mocked by setup.ts or below; exercise real subscription qualification.
import { partial, stub } from "../../../../__tests__/helpers/partial";
import * as Participant from "../../../model/janken/JankenAutoMatchParticipant";
import type { JankenAutoMatchParticipantRow } from "../../../model/janken/JankenAutoMatchParticipant";
import * as Run from "../../../model/janken/JankenAutoMatchRun";
import * as SubscribeUser from "../../../model/subscription/SubscribeUser";
import type { SubscribeUserRow } from "../../../model/subscription/SubscribeUser";
import * as Preference from "../../../model/user/UserAutoPreference";
import type { UserAutoPreferenceRow } from "../../../model/user/UserAutoPreference";
import { mysql as knex } from "../../../util/mysql";
import * as Service from "../JankenAutoMatchmakingService";
import * as ResultService from "../JankenAutoMatchResultService";
import * as CoreModule from "../JankenService";
import type { Authorization, SettledMatch } from "../JankenSettlementService";

jest.mock("../JankenService", () => ({
  settleMatchInTransaction: jest.fn(),
  isRetryableLockError: jest.fn(() => false),
}));
const mysql = jest.mocked(knex);
const Core = jest.mocked(CoreModule);

const now = new Date("2026-09-16T12:00:00Z");
const row = (key: string, start = +now - 1, end = +now + 1): SubscribeUserRow =>
  partial<SubscribeUserRow>({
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
  await SubscribeUser.lockAllByUser("u", stub(trx));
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
  mysql.transaction.mockImplementationOnce(stub((cb: (trx: unknown) => unknown) => cb(trx)));
  await Service.createDailyManifest({ runDate: "2026-09-16", now });
  expect(trx.raw).toHaveBeenCalledTimes(1);
  const [sql, params] = trx.raw.mock.calls[0] ?? [];
  expect(sql).toContain("`s`.`subscribe_card_key` in (?)");
  expect(sql).toContain("`s`.`start_at` <= ? and `s`.`end_at` > ?");
  // auto_match_enabled = 1, the card keys, then start_at <= now and end_at > now.
  expect(params).toEqual([1, ...SubscribeUser.eligibleAutoMatchCardKeys, now, now]);
});

test.each(["month", "season", "expired_plus", "month_plus"])(
  "execution rechecks %s rather than trusting manifest",
  async key => {
    const participants = ["b", "a"].map((id, index) =>
      partial<JankenAutoMatchParticipantRow>({
        user_id: id,
        role: index ? "p2" : "p1",
        status: "not_started",
        run_date: new Date("2026-09-16T00:00:00+08:00"),
        match_generation: 1,
        bet_generation: 1,
        bet_enabled: 1,
        bet_cap: 500,
      })
    );
    jest.spyOn(Participant, "findByMatchId").mockResolvedValue(participants);
    jest.spyOn(Participant, "markFailed").mockResolvedValue(2);
    const lock = jest
      .spyOn(SubscribeUser, "lockAllByUser")
      .mockResolvedValue(
        key === "expired_plus" ? [row("month_plus", +now - 1, +now), row("month")] : [row(key)]
      );
    jest.spyOn(Preference, "lockByUserId").mockResolvedValue(
      partial<UserAutoPreferenceRow>({
        auto_match_enabled: 1,
        auto_match_generation: 1,
        auto_match_bet_enabled: 1,
        auto_match_bet_generation: 1,
        auto_match_bet_cap: 500,
      })
    );
    const authorizations: (Authorization | undefined)[] = [];
    Core.settleMatchInTransaction.mockImplementation(async (trx, params) => {
      // Real core owns user/participant locks; this seam tests only its authorization hook.
      const granted = await params.auto?.authorize({ trx, participants });
      authorizations.push(granted);
      if (granted?.proceed !== true)
        throw Object.assign(new Error("revoked"), { code: "AUTHORIZATION_REVOKED" });
      return partial<SettledMatch>({});
    });
    const result = await Service.executeMatch({
      matchId: "m",
      now: new Date(+now - 1),
      clock: () => now,
    });
    const authorization = authorizations.at(-1);
    expect(lock.mock.calls.map(args => args[0])).toEqual(["a", "b"]);
    expect(authorization?.proceed).toBe(key === "month_plus");
    if (key === "month_plus") {
      expect(result.status).toBe("completed");
      expect(authorization?.proceed === true ? authorization.betCandidate : undefined).toBe(500);
    } else {
      expect((result.error as { code: string }).code).toBe("AUTHORIZATION_REVOKED");
      expect(Participant.markFailed).toHaveBeenCalledWith("m");
    }
  }
);

test("completed result remains readable without current eligibility", async () => {
  jest.spyOn(Participant, "findByUserAndDate").mockResolvedValue(
    partial<JankenAutoMatchParticipantRow>({
      status: "completed",
      match_id: "m",
      user_id: "u",
      role: "p1",
      opponent_user_id: "v",
    })
  );
  const eligibility = jest
    .spyOn(SubscribeUser, "findAllByUser")
    .mockResolvedValue([row("month_plus", +now - 1, +now)]);
  mysql.raw
    .mockResolvedValueOnce([[{ p1_choice: "rock", p2_choice: "scissors" }]])
    .mockResolvedValueOnce([[{ result: 1 }]])
    .mockResolvedValueOnce([[{ display_name: "opponent" }]]);
  const result = await ResultService.getTodayResult("u", now);
  expect(result.status).toBe("completed");
  expect(result.match?.result).toBe("win");
  expect(eligibility).not.toHaveBeenCalled();
});
