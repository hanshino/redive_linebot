import { partial } from "../../../../__tests__/helpers/partial";
import * as ChatExpUnitModule from "../../../model/chatlevel/ChatExpUnit";
import type { ChatExpUnitRow } from "../../../model/chatlevel/ChatExpUnit";
import * as PublicMarketModule from "../../../model/market/PublicMarket";
import type { NamedListing } from "../../../model/market/PublicMarket";
import * as RaceModule from "../../../model/race/Race";
import type { RaceRow } from "../../../model/race/Race";
import * as RaceBetModule from "../../../model/race/RaceBet";
import type { RaceBetRow } from "../../../model/race/RaceBet";
import * as UserProgressModule from "../../../model/achievement/UserAchievementProgress";
import type { NearCompletion } from "../../../model/achievement/UserAchievementProgress";
import { DefaultLogger } from "../../../util/logger";
import * as ChatWeatherModule from "../../chatlevel/ChatWeatherService";
import type { WeatherStatus } from "../../chatlevel/ChatWeatherService";
import * as JankenAutoMatchResultModule from "../../janken/JankenAutoMatchResultService";
import type { AutoMatchResult } from "../../janken/JankenAutoMatchResultService";
import * as PrestigeModule from "../../chatlevel/PrestigeService";
import type { PrestigeStatus } from "../../chatlevel/PrestigeService";
import * as SigninModule from "../SigninService";
import type { SigninCalendar } from "../SigninService";
import * as StoneLedgerServiceModule from "../../stone/StoneLedgerService";
import * as TodayService from "../TodayService";
import * as RaidEventModule from "../../worldboss/RaidEventService";
import type { RaidToday } from "../../worldboss/RaidEventService";
import * as RaidStrikeModule from "../../worldboss/RaidStrikeService";
import type { PlayerDay } from "../../worldboss/RaidStrikeService";
import * as XpHistoryModule from "../../chatlevel/XpHistoryService";

type XpSummary = Awaited<ReturnType<typeof XpHistoryModule.buildSummary>>;

const USER_ID = "U" + "a".repeat(32);

const mockEarnedRows: { kind: string; amount: number | string }[] = [];

jest.mock("../SigninService", () => ({ getCalendar: jest.fn() }));
jest.mock("../../chatlevel/PrestigeService", () => ({ getPrestigeStatus: jest.fn() }));
jest.mock("../../chatlevel/XpHistoryService", () => ({ buildSummary: jest.fn() }));
jest.mock("../../chatlevel/ChatWeatherService", () => ({ getTodayStatus: jest.fn() }));
jest.mock("../../worldboss/RaidEventService", () => ({ getToday: jest.fn() }));
jest.mock("../../worldboss/RaidStrikeService", () => ({
  DAILY_STRIKES: 3,
  getPlayerDay: jest.fn(),
}));
jest.mock("../../../model/race/Race", () => ({ getActive: jest.fn() }));
jest.mock("../../../model/race/RaceBet", () => ({ getUserBets: jest.fn() }));
jest.mock("../../janken/JankenAutoMatchResultService", () => ({
  getTodayResult: jest.fn(),
}));
jest.mock("../../../model/achievement/UserAchievementProgress", () => ({
  getNearCompletion: jest.fn(),
}));
jest.mock("../../../model/market/PublicMarket", () => ({
  getSoldByRequester: jest.fn(),
}));
jest.mock("../../../model/chatlevel/ChatExpUnit", () => {
  const actual = jest.requireActual<typeof ChatExpUnitModule>(
    "../../../model/chatlevel/ChatExpUnit"
  );
  return {
    all: jest.fn(),
    getTotalExpForLevel: actual.getTotalExpForLevel,
  };
});
// The 帳本 sorts the period's 分錄 into sources for real; only its storage read is faked.
jest.mock("../../stone/StoneLedgerService", () => {
  const actual = jest.requireActual<typeof StoneLedgerServiceModule>(
    "../../stone/StoneLedgerService"
  );
  return {
    getBalance: jest.fn(),
    incomeBySource: jest.fn(() => Promise.resolve(actual.groupIncome(mockEarnedRows))),
  };
});

const SigninService = jest.mocked(SigninModule);
const PrestigeService = jest.mocked(PrestigeModule);
const XpHistoryService = jest.mocked(XpHistoryModule);
const ChatWeatherService = jest.mocked(ChatWeatherModule);
const RaidEventService = jest.mocked(RaidEventModule);
const RaidStrikeService = jest.mocked(RaidStrikeModule);
const race = jest.mocked(RaceModule);
const raceBet = jest.mocked(RaceBetModule);
const JankenAutoMatchResultService = jest.mocked(JankenAutoMatchResultModule);
const UserProgressModel = jest.mocked(UserProgressModule);
const PublicMarketModel = jest.mocked(PublicMarketModule);
const ChatExpUnit = jest.mocked(ChatExpUnitModule);
const StoneLedgerService = jest.mocked(StoneLedgerServiceModule);

const SIGNIN: SigninCalendar = {
  month: "2026-12",
  today: "2026-12-13",
  daysInMonth: 31,
  makeupCost: 30,
  godStoneBalance: 500,
  entries: [],
  stats: { streak: 3, total: 10, monthCount: 3, fullMonth: false },
};

function primeHealthy({ msgCount = 5, category = "debuff" } = {}) {
  PrestigeService.getPrestigeStatus.mockResolvedValue(
    partial<PrestigeStatus>({
      currentLevel: 10,
      currentExp: 1400,
      levelExpStart: 1300,
      levelExpEnd: 1573,
      maxLevel: 100,
      prestigeCount: 1,
      awakened: false,
      activeTrial: null,
    })
  );
  ChatExpUnit.all.mockResolvedValue([
    partial<ChatExpUnitRow>({ unit_level: 10, total_exp: 1300 }),
    partial<ChatExpUnitRow>({ unit_level: 11, total_exp: 1573 }),
  ]);
  StoneLedgerService.getBalance.mockResolvedValue(500);
  SigninService.getCalendar.mockResolvedValue(SIGNIN);
  XpHistoryService.buildSummary.mockResolvedValue(
    partial<XpSummary>({
      today: { raw_exp: 300, tier: 1, tier1_upper: 400, tier2_upper: 1000, msg_count: msgCount },
    })
  );
  ChatWeatherService.getTodayStatus.mockResolvedValue(
    partial<WeatherStatus>({
      weather: {
        name: "沉默霧氣",
        category,
        effects: { raw_xp_mult: 0.9 },
        protection_type: category === "debuff" ? "defog" : null,
        protection_cost: category === "debuff" ? 30 : null,
      },
      protection: null,
      purchaseEnabled: true,
    })
  );
  RaidEventService.getToday.mockResolvedValue(
    partial<RaidToday>({
      event: { endDate: "2027-01-10" },
      bossName: "鐵鍋龜",
      boss: { maxHp: 1000, remainingHp: 250 },
    })
  );
  RaidStrikeService.getPlayerDay.mockResolvedValue(
    partial<PlayerDay>({ strikes: [{ strikeNo: 1 }], roster: [] })
  );
  race.getActive.mockResolvedValue(
    partial<RaceRow>({
      id: 7,
      status: "betting",
      betting_end_at: new Date("2026-12-14T00:00:00Z"),
      started_at: null,
    })
  );
  raceBet.getUserBets.mockResolvedValue([partial<RaceBetRow>({ id: 1 })]);
  JankenAutoMatchResultService.getTodayResult.mockResolvedValue(
    partial<AutoMatchResult>({
      status: "completed",
      reason: null,
      match: { result: "win", settlement: { betAmount: 100, fee: 20, bountyWon: 5 } },
    })
  );
  UserProgressModel.getNearCompletion.mockResolvedValue([
    partial<NearCompletion>({
      key: "chat_100",
      name: "話匣子",
      icon: "💬",
      current_value: 90,
      target_value: 100,
    }),
  ]);
  PublicMarketModel.getSoldByRequester.mockResolvedValue([
    partial<NamedListing>({
      id: 3,
      orderType: "sell",
      name: "佩可",
      price: 200,
      soldAt: new Date(),
    }),
  ]);
  mockEarnedRows.length = 0;
  mockEarnedRows.push({ kind: "daily_quest", amount: 150 }, { kind: "race_payout", amount: "40" });
}

beforeEach(() => {
  jest.clearAllMocks();
  primeHealthy();
});

describe("TodayService.build", () => {
  it("returns every section when all sources succeed", async () => {
    const out = await TodayService.build(USER_ID);

    expect(out.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(out.me).toMatchObject({
      level: 10,
      exp: 1400,
      levelExpStart: 1300,
      levelExpEnd: 1573,
      maxLevel: 100,
      godStones: 500,
      trial: null,
    });
    expect(out.signin).toBe(SIGNIN);
    expect(out.xp).toEqual({
      rawExp: 300,
      tier: 1,
      tier1Upper: 400,
      tier2Upper: 1000,
      msgCount: 5,
    });
    expect(out.weather).toMatchObject({
      category: "debuff",
      summary: "原始經驗 -10%",
      protection: { available: true, price: 30, purchased: false },
      suggestProtection: false,
    });
    expect(out.worldBoss).toEqual({
      seasonActive: true,
      remainingAttacks: 2,
      maxAttacks: 3,
      hpPercent: 25,
      bossName: "鐵鍋龜",
    });
    expect(out.race).toMatchObject({ id: 7, status: "betting", hasBet: true });
    expect(out.janken).toEqual({ status: "completed", reason: null, won: true, stonesDelta: 85 });
    expect(out.earned.total).toBe(190);
    expect(out.market.trades).toEqual([
      expect.objectContaining({ listingId: 3, orderType: "sell", itemName: "佩可", price: 200 }),
    ]);
    expect(out.nearAchievements).toEqual([
      { key: "chat_100", name: "話匣子", icon: "💬", current: 90, target: 100 },
    ]);
    expect(Array.isArray(out.tomorrow)).toBe(true);
  });

  it("isolates a failing section: that section is null, the rest still present", async () => {
    XpHistoryService.buildSummary.mockRejectedValue(new Error("boom"));
    PrestigeService.getPrestigeStatus.mockRejectedValue(new Error("down"));
    UserProgressModel.getNearCompletion.mockRejectedValue(new Error("nope"));

    const out = await TodayService.build(USER_ID);

    expect(out.xp).toBeNull();
    expect(out.me).toBeNull();
    expect(out.nearAchievements).toEqual([]);
    expect(out.signin).toBe(SIGNIN);
    expect(out.weather).not.toBeNull();
    expect(out.weather?.suggestProtection).toBe(false);
    expect(out.worldBoss).not.toBeNull();
    expect(out.race).not.toBeNull();
    expect(out.janken).not.toBeNull();
    expect(out.earned.total).toBe(190);
    expect(DefaultLogger.error).toHaveBeenCalledTimes(3);
  });

  it("returns race null when no race is active and an inactive world boss shape", async () => {
    race.getActive.mockResolvedValue(undefined);
    RaidEventService.getToday.mockResolvedValue(null);
    RaidStrikeService.getPlayerDay.mockResolvedValue(null);

    const out = await TodayService.build(USER_ID);

    expect(out.race).toBeNull();
    expect(out.worldBoss).toEqual({
      seasonActive: false,
      remainingAttacks: 0,
      maxAttacks: 0,
      hpPercent: null,
      bossName: null,
    });
  });

  it("suggests protection on a busy debuff day without protection", async () => {
    primeHealthy({ msgCount: TodayService.SUGGEST_PROTECTION_MIN_MSGS });
    const out = await TodayService.build(USER_ID);
    expect(out.weather?.suggestProtection).toBe(true);

    primeHealthy({ msgCount: 999, category: "buff" });
    const buff = await TodayService.build(USER_ID);
    expect(buff.weather?.suggestProtection).toBe(false);
  });
});

describe("TodayService.jankenStonesDelta", () => {
  it("nets stake minus fee plus bounty on a win, loses stake on a loss, zero on draw", () => {
    const s = { betAmount: 100, fee: 20, bountyWon: 0 };
    expect(TodayService.jankenStonesDelta({ result: "win", settlement: s })).toBe(80);
    expect(TodayService.jankenStonesDelta({ result: "lose", settlement: s })).toBe(-100);
    expect(TodayService.jankenStonesDelta({ result: "draw", settlement: s })).toBe(0);
  });
});
