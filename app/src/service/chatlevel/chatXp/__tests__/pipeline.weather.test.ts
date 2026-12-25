import type * as WorldBossFixture from "../../../../../__tests__/helpers/worldBossFixture";
import type config from "config";
import { todayUtc8 } from "../../../../util/date";
import { processBatch } from "../pipeline";

const WEATHER_CFG = {
  enabled: true,
  purchaseEnabled: true,
  weights: { debuff: 100 },
  defaultProtectionCost: 30,
  pool: {
    noisy_wind: {
      category: "debuff",
      name: "風異常的喧囂",
      flavorText: "風。",
      effects: { effective_xp_mult: 0.9 },
      protectionType: "windproof",
      protectionName: "防風耳飾",
      protectionCost: 30,
    },
  },
};
jest.mock("config", () => {
  const orig = jest.requireActual<typeof config>("config");
  return {
    get: jest.fn((k: string) => (k === "chat_level.dailyWeather" ? WEATHER_CFG : orig.get(k))),
  };
});
// base rate: force redis miss so config default (90) is used. chatUserState.load
// also uses redis.get/.set (cache miss → hydrate → cache write), so both methods
// must be present or the pipeline throws mid-batch.
jest.mock("../../../../util/redis", () => ({
  redis: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue("OK"),
    del: jest.fn().mockResolvedValue(0),
  },
}));
// silence level-up notifications
jest.mock("../../../../util/broadcastQueue", () => ({
  pushEvent: jest.fn().mockResolvedValue(undefined),
}));

process.env["DOTENV_CONFIG_QUIET"] = "true";

// Loaded here, not imported: the knexfile behind it reads DOTENV_CONFIG_QUIET as it loads.
const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("pipeline_weather");
const mysql = testDatabase.mysql;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));

const TODAY = todayUtc8();
const USER = "U" + "6".repeat(32);
const GROUP = "C" + "6".repeat(32);

beforeAll(async () => {
  const databaseName = await testDatabase.setup();
  expect(databaseName).toMatch(/^Princess_wbtest_pipeline_weather_/);
}, SETUP_TIMEOUT_MS);

afterAll(() => testDatabase.teardown());

describe("pipeline weather snapshot", () => {
  beforeEach(async () => {
    await Promise.all([
      mysql("chat_exp_events").where({ user_id: USER }).delete(),
      mysql("chat_exp_daily").where({ user_id: USER }).delete(),
      mysql("chat_user_data").where({ user_id: USER }).delete(),
      mysql("chat_daily_weather").where({ date: TODAY }).delete(),
      mysql("user_weather_protections").where({ user_id: USER }).delete(),
    ]);
  });

  it("applies today's weather and snapshots it onto the event row", async () => {
    await processBatch([
      { userId: USER, groupId: GROUP, ts: Date.now(), timeSinceLastMsg: 10000, groupCount: 1 },
    ]);

    const rows = await mysql("chat_exp_events").where({ user_id: USER });
    expect(rows).toHaveLength(1);
    expect(rows[0].weather_key).toBe("noisy_wind");
    expect(rows[0].weather_protected).toBe(0); // no protection bought
    const mods =
      typeof rows[0].modifiers === "string" ? JSON.parse(rows[0].modifiers) : rows[0].modifiers;
    expect(mods.weather.name).toBe("風異常的喧囂");
    expect(mods.weather.category).toBe("debuff");

    const daily = await mysql("chat_exp_daily").where({ user_id: USER }).first();
    expect(daily.msg_count).toBe(1);
    expect(daily.protected_msg_count).toBe(0);
  });

  it("counts messages sent after purchase into chat_exp_daily.protected_msg_count", async () => {
    // Weather is generated inside processBatch; pre-insert it so we can attach a
    // protection purchased *before* the message (event ts >= purchased_at → protected).
    await mysql("chat_daily_weather").insert({
      date: TODAY,
      weather_key: "noisy_wind",
      category: "debuff",
      name: "風異常的喧囂",
      flavor_text: "風。",
      effects: JSON.stringify({ effective_xp_mult: 0.9 }),
      protection_type: "windproof",
      protection_name: "防風耳飾",
      protection_cost: 30,
      generated_at: new Date(),
    });
    await mysql("user_weather_protections").insert({
      user_id: USER,
      weather_date: TODAY,
      weather_key: "noisy_wind",
      protection_type: "windproof",
      protection_name: "防風耳飾",
      stone_cost: 30,
      purchased_at: new Date(Date.now() - 60000),
    });

    await processBatch([
      { userId: USER, groupId: GROUP, ts: Date.now(), timeSinceLastMsg: 10000, groupCount: 1 },
    ]);

    const rows = await mysql("chat_exp_events").where({ user_id: USER });
    expect(rows).toHaveLength(1);
    expect(rows[0].weather_protected).toBe(1);

    const daily = await mysql("chat_exp_daily").where({ user_id: USER }).first();
    expect(daily.msg_count).toBe(1);
    expect(daily.protected_msg_count).toBe(1);
  });
});
