// app jest has transform: {} — jest.mock is NOT hoisted, so every mock sits above the require.
const USER_ID = "U" + "a".repeat(32);

const mockEarnedRows = [];
jest.mock("../../util/mysql", () => {
  const chain = {};
  ["where", "select", "sum"].forEach(m => {
    chain[m] = jest.fn(() => chain);
  });
  chain.groupBy = jest.fn(() => Promise.resolve(mockEarnedRows));
  return jest.fn(() => chain);
});

jest.mock("../SigninService", () => ({ getCalendar: jest.fn() }));
jest.mock("../PrestigeService", () => ({ getPrestigeStatus: jest.fn() }));
jest.mock("../XpHistoryService", () => ({ buildSummary: jest.fn() }));
jest.mock("../ChatWeatherService", () => ({ getTodayStatus: jest.fn() }));
jest.mock("../WorldBossSeasonService", () => ({ getBattleStatus: jest.fn() }));
jest.mock("../WorldBossBattleService", () => ({ getRemainingDailyCost: jest.fn() }));
jest.mock("../WorldBossAttackService", () => ({ resolveCosts: jest.fn() }));
jest.mock("../EquipmentService", () => ({ getEquipmentBonuses: jest.fn() }));
jest.mock("../MinigameService", () => ({ findByUserId: jest.fn() }));
jest.mock("../../model/application/Race", () => ({ race: { getActive: jest.fn() } }));
jest.mock("../../model/application/RaceBet", () => ({ raceBet: { getUserBets: jest.fn() } }));
jest.mock("../../controller/application/JankenAutoMatchController", () => ({
  getTodayResult: jest.fn(),
}));
jest.mock("../../model/application/UserAchievementProgress", () => ({
  getNearCompletion: jest.fn(),
}));
jest.mock("../../model/application/PublicMarket", () => {
  const chain = {};
  chain.where = jest.fn(arg => {
    if (typeof arg === "function") arg({});
    return chain;
  });
  chain.orderBy = jest.fn(() => Promise.resolve(global.__MARKET_ROWS__ || []));
  return {
    table: "public_market",
    selectWithName: jest.fn(() => chain),
    applyRequesterFilter: jest.fn(),
  };
});
jest.mock("../../model/application/ChatExpUnit", () => {
  const actual = jest.requireActual("../../model/application/ChatExpUnit");
  return {
    all: jest.fn(),
    getTotalExpForLevel: actual.getTotalExpForLevel,
  };
});
jest.mock("../../model/princess/gacha", () => ({ getUserGodStoneCount: jest.fn() }));

const SigninService = require("../SigninService");
const PrestigeService = require("../PrestigeService");
const XpHistoryService = require("../XpHistoryService");
const ChatWeatherService = require("../ChatWeatherService");
const WorldBossSeasonService = require("../WorldBossSeasonService");
const WorldBossBattleService = require("../WorldBossBattleService");
const WorldBossAttackService = require("../WorldBossAttackService");
const EquipmentService = require("../EquipmentService");
const MinigameService = require("../MinigameService");
const { race } = require("../../model/application/Race");
const { raceBet } = require("../../model/application/RaceBet");
const JankenAutoMatchController = require("../../controller/application/JankenAutoMatchController");
const UserProgressModel = require("../../model/application/UserAchievementProgress");
const ChatExpUnit = require("../../model/application/ChatExpUnit");
const GachaModel = require("../../model/princess/gacha");
const { DefaultLogger } = require("../../util/Logger");
const TodayService = require("../TodayService");

const SIGNIN = {
  month: "2026-12",
  today: "2026-12-13",
  daysInMonth: 31,
  makeupCost: 30,
  godStoneBalance: 500,
  entries: [],
  stats: { streak: 3, total: 10, monthCount: 3, fullMonth: false },
};

function primeHealthy({ msgCount = 5, category = "debuff" } = {}) {
  PrestigeService.getPrestigeStatus.mockResolvedValue({
    currentLevel: 10,
    currentExp: 1400,
    prestigeCount: 1,
    awakened: false,
    activeTrial: null,
  });
  ChatExpUnit.all.mockResolvedValue([
    { unit_level: 10, total_exp: 1300 },
    { unit_level: 11, total_exp: 1573 },
  ]);
  GachaModel.getUserGodStoneCount.mockResolvedValue("500");
  SigninService.getCalendar.mockResolvedValue(SIGNIN);
  XpHistoryService.buildSummary.mockResolvedValue({
    today: { raw_exp: 300, tier: 1, tier1_upper: 400, tier2_upper: 1000, msg_count: msgCount },
  });
  ChatWeatherService.getTodayStatus.mockResolvedValue({
    weather: {
      name: "沉默霧氣",
      category,
      effects: { raw_xp_mult: 0.9 },
      protection_type: category === "debuff" ? "defog" : null,
      protection_cost: category === "debuff" ? 30 : null,
    },
    protection: null,
    purchaseEnabled: true,
  });
  WorldBossSeasonService.getBattleStatus.mockResolvedValue({
    season: { id: 1, end_time: null },
    cycleNo: 4,
    ended: false,
    rounds: [
      { name: "A", max_hp: "1000", current_hp: "0", cleared_at: new Date() },
      { name: "B", max_hp: "1000", current_hp: "250", cleared_at: null },
    ],
  });
  WorldBossBattleService.getRemainingDailyCost.mockResolvedValue({
    limit: 100,
    used: 30,
    remaining: 70,
  });
  MinigameService.findByUserId.mockResolvedValue({ level: 3, job_key: "adventurer" });
  EquipmentService.getEquipmentBonuses.mockResolvedValue({});
  WorldBossAttackService.resolveCosts.mockReturnValue({ standardCost: 10 });
  race.getActive.mockResolvedValue({
    id: 7,
    status: "betting",
    betting_end_at: new Date("2026-12-14T00:00:00Z"),
    started_at: null,
  });
  raceBet.getUserBets.mockResolvedValue([{ id: 1 }]);
  JankenAutoMatchController.getTodayResult.mockResolvedValue({
    status: "completed",
    reason: null,
    match: { result: "win", settlement: { betAmount: 100, fee: 20, bountyWon: 5 } },
  });
  UserProgressModel.getNearCompletion.mockResolvedValue([
    { key: "chat_100", name: "話匣子", icon: "💬", current_value: 90, target_value: 100 },
  ]);
  global.__MARKET_ROWS__ = [
    { id: 3, orderType: "sell", name: "佩可", price: 200, soldAt: new Date() },
  ];
  mockEarnedRows.length = 0;
  mockEarnedRows.push({ note: "daily_quest", amount: 150 }, { note: "race_payout", amount: "40" });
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
      remainingAttacks: 7,
      maxAttacks: 10,
      hpPercent: 25,
      round: 4,
      bossName: "B",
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
    expect(out.weather.suggestProtection).toBe(false);
    expect(out.worldBoss).not.toBeNull();
    expect(out.race).not.toBeNull();
    expect(out.janken).not.toBeNull();
    expect(out.earned.total).toBe(190);
    expect(DefaultLogger.error).toHaveBeenCalledTimes(3);
  });

  it("returns race null when no race is active and an inactive world boss shape", async () => {
    race.getActive.mockResolvedValue(undefined);
    WorldBossSeasonService.getBattleStatus.mockResolvedValue(null);

    const out = await TodayService.build(USER_ID);

    expect(out.race).toBeNull();
    expect(out.worldBoss).toEqual({
      seasonActive: false,
      remainingAttacks: 0,
      maxAttacks: 0,
      hpPercent: null,
      round: null,
      bossName: null,
    });
  });

  it("suggests protection on a busy debuff day without protection", async () => {
    primeHealthy({ msgCount: TodayService.SUGGEST_PROTECTION_MIN_MSGS });
    const out = await TodayService.build(USER_ID);
    expect(out.weather.suggestProtection).toBe(true);

    primeHealthy({ msgCount: 999, category: "buff" });
    const buff = await TodayService.build(USER_ID);
    expect(buff.weather.suggestProtection).toBe(false);
  });
});

describe("TodayService.groupEarned", () => {
  it("groups notes into fixed sources, nets betting, skips other refunds, sorts by amount", () => {
    const out = TodayService.groupEarned([
      { note: "daily_quest", amount: 150 },
      { note: "daily_quest_weekly", amount: 500 },
      { note: "janken_bet", amount: -200 },
      { note: "janken_bet_win", amount: 180 },
      { note: "janken_bounty_claim", amount: 20 },
      { note: "janken_bet_refund", amount: 100 },
      { note: "race_bet", amount: -50 },
      { note: "race_payout", amount: "60" },
      { note: "race_refund", amount: 50 },
      { note: "worldboss_season_3", amount: 30 },
      { note: "public_market:sell:9", amount: 90 },
      { note: "public_market:buy_order:9", amount: -500 },
      { note: "public_market:buy_order:refund:cancel:9", amount: 300 },
      { note: "成就獎勵", amount: 10 },
      { note: "重複角色女神石", amount: 40 },
      { note: "alchemy_mist", amount: 5 },
      { note: "month daily ration", amount: 25 },
      { note: "atm", amount: 7 },
      { note: null, amount: 3 },
    ]);

    expect(out.bySource).toEqual([
      { source: "quest", label: "每日任務", amount: 650 },
      { source: "janken", label: "猜拳", amount: 100 },
      { source: "market", label: "交易", amount: 90 },
      { source: "race", label: "賽馬", amount: 60 },
      { source: "gacha", label: "轉蛋", amount: 40 },
      { source: "worldboss", label: "世界王", amount: 30 },
      { source: "subscription", label: "訂閱", amount: 25 },
      { source: "achievement", label: "成就", amount: 10 },
      { source: "other", label: "其他", amount: 10 },
      { source: "weather", label: "天氣", amount: 5 },
    ]);
    expect(out.total).toBe(1020);
  });

  it("drops a betting source that lost money today", () => {
    const out = TodayService.groupEarned([
      { note: "race_bet", amount: -300 },
      { note: "race_payout", amount: 120 },
      { note: "daily_quest", amount: 150 },
    ]);
    expect(out).toEqual({
      total: 150,
      bySource: [{ source: "quest", label: "每日任務", amount: 150 }],
    });
  });

  it("returns an empty breakdown for no rows", () => {
    expect(TodayService.groupEarned([])).toEqual({ total: 0, bySource: [] });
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
