import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import type configModule from "config";
import { stones as stonesOf } from "../../../../__tests__/helpers/stones";
import { todayUtc8 } from "../../../util/date";
import * as Service from "../ChatWeatherService";
import * as StoneLedgerService from "../../stone/StoneLedgerService";

process.env["DOTENV_CONFIG_QUIET"] = "true";

// Loaded here, not imported: the knexfile behind it reads DOTENV_CONFIG_QUIET as it loads.
const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("chat_weather");
const mysql = testDatabase.mysql;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));

const POOL = {
  noisy_wind: {
    category: "debuff",
    name: "風異常的喧囂",
    flavorText: "風聲把話語吹散。",
    effects: { cooldown_required_mult: 1.1 },
    protectionType: "windproof",
    protectionName: "防風耳飾",
    protectionCost: 30,
  },
  mana_tailwind: {
    category: "buff",
    name: "魔力順風",
    flavorText: "順風。",
    effects: { effective_xp_mult: 1.1 },
  },
};
const WEATHER_CFG = {
  enabled: true,
  purchaseEnabled: true,
  weights: { buff: 60, debuff: 40 },
  defaultProtectionCost: 30,
  pool: POOL,
};
/** What the service reads as its config; a test changes it. */
let mockWeatherConfig: Omit<typeof WEATHER_CFG, "pool"> & { pool: Partial<typeof POOL> };

jest.mock("config", () => {
  const orig = jest.requireActual<typeof configModule>("config");
  return {
    get: jest.fn((key: string): unknown => {
      if (key === "chat_level.dailyWeather") return mockWeatherConfig;
      return orig.get(key);
    }),
  };
});

const stones = stonesOf(mysql);

const TODAY = todayUtc8();
const USER = "U" + "7".repeat(32);

beforeAll(async () => {
  const databaseName = await testDatabase.setup();
  expect(databaseName).toMatch(/^Princess_wbtest_chat_weather_/);
}, SETUP_TIMEOUT_MS);

afterAll(() => testDatabase.teardown());

describe("ChatWeatherService", () => {
  beforeEach(async () => {
    mockWeatherConfig = JSON.parse(JSON.stringify(WEATHER_CFG));
    await mysql("user_weather_protections").where({ user_id: USER }).delete();
    await mysql("chat_daily_weather").where({ date: TODAY }).delete();
    await stones.clear([USER]);
  });

  it("getWeatherForDate returns null when disabled", async () => {
    mockWeatherConfig.enabled = false;
    expect(await Service.getWeatherForDate(TODAY)).toBeNull();
  });

  it("lazily generates exactly one row and is idempotent", async () => {
    const a = await Service.getWeatherForDate(TODAY);
    const b = await Service.getWeatherForDate(TODAY);
    expect(a?.weather_key).toBe(b?.weather_key);
    expect(typeof a?.effects).toBe("object"); // normalised, not a JSON string
    const rows = await mysql("chat_daily_weather").where({ date: TODAY });
    expect(rows).toHaveLength(1);
  });

  it("purchase deducts stones and inserts protection atomically", async () => {
    // Force a debuff day by leaving only the debuff weather in the pool.
    mockWeatherConfig.pool = { noisy_wind: POOL.noisy_wind };
    await stones.seed(USER, 100);

    const res = await Service.purchaseTodayProtection(USER);
    expect(res.ok).toBe(true);

    const prot = await mysql("user_weather_protections").where({
      user_id: USER,
      weather_date: TODAY,
    });
    expect(prot).toHaveLength(1);
    const bal = await StoneLedgerService.getBalance(USER);
    expect(bal).toBe(70); // 100 - 30
  });

  it("rejects duplicate purchase", async () => {
    mockWeatherConfig.pool = { noisy_wind: POOL.noisy_wind };
    await stones.seed(USER, 100);
    await Service.purchaseTodayProtection(USER);
    const res = await Service.purchaseTodayProtection(USER);
    expect(res).toMatchObject({ ok: false, code: "ALREADY_PROTECTED" });
  });

  it("rejects insufficient stones (no protection row, no debit)", async () => {
    mockWeatherConfig.pool = { noisy_wind: POOL.noisy_wind };
    await stones.seed(USER, 10);
    const res = await Service.purchaseTodayProtection(USER);
    expect(res).toMatchObject({ ok: false, code: "INSUFFICIENT_STONE" });
    const prot = await mysql("user_weather_protections").where({
      user_id: USER,
      weather_date: TODAY,
    });
    expect(prot).toHaveLength(0);
    const bal = await StoneLedgerService.getBalance(USER);
    expect(bal).toBe(10);
  });

  it("rejects purchase on a pure-buff day", async () => {
    mockWeatherConfig.pool = { mana_tailwind: POOL.mana_tailwind };
    await stones.seed(USER, 100);
    const res = await Service.purchaseTodayProtection(USER);
    expect(res).toMatchObject({ ok: false, code: "NO_PROTECTION" });
  });
});
