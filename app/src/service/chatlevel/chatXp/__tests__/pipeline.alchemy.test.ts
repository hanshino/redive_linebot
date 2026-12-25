import type * as WorldBossFixture from "../../../../../__tests__/helpers/worldBossFixture";
import type config from "config";
import type * as DateUtil from "../../../../util/date";
import { stones as stonesOn } from "../../../../../__tests__/helpers/stones";
import { processBatch } from "../pipeline";

// Rate lives on the DB weather row (pipeline reads ctx.weather.effects), so each
// test pre-inserts the row it wants. The config pool only matters for the
// auto-generation path exercised by the first case.
const RATE = 1;
const WEATHER_CFG = {
  enabled: true,
  purchaseEnabled: true,
  weights: { buff: 100 },
  defaultProtectionCost: 30,
  pool: {
    alchemy_mist: {
      category: "buff",
      name: "鍊金之霧",
      flavorText: "霧裡的話語凝成石粒，化作意外的收穫。",
      effects: { exp_to_stone_rate: RATE, exp_to_stone_daily_cap: 100000 },
    },
  },
};
jest.mock("config", () => {
  const orig = jest.requireActual<typeof config>("config");
  return {
    get: jest.fn((k: string) => (k === "chat_level.dailyWeather" ? WEATHER_CFG : orig.get(k))),
  };
});
jest.mock("../../../../util/redis", () => ({
  redis: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue("OK"),
    del: jest.fn().mockResolvedValue(0),
  },
}));
jest.mock("../../../../util/broadcastQueue", () => ({
  pushEvent: jest.fn().mockResolvedValue(undefined),
}));
// Pinned, so the weather row the pipeline reads is the one a test inserted.
const TODAY = "2099-01-01";
jest.mock("../../../../util/date", () => ({
  ...jest.requireActual<typeof DateUtil>("../../../../util/date"),
  todayUtc8: () => "2099-01-01",
}));

process.env["DOTENV_CONFIG_QUIET"] = "true";

// Loaded here, not imported: the knexfile behind it reads DOTENV_CONFIG_QUIET as it loads.
const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("pipeline_alchemy");
const mysql = testDatabase.mysql;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));
const stones = stonesOn(mysql);

const USER = "U" + "4".repeat(32);
const GROUP = "C" + "4".repeat(32);

// base 90 × cooldownRate 1.0 (gap > 6s) × groupBonus 1.0 (count < 5) × honeymoon
// 1.2, all inside diminish tier 1 → a flat 108 effective exp per message.
const PER_MSG = 108;
const TRIAL_ID = 1; // ★1 departure: trialMult 1.0, so PER_MSG is unchanged

const msg = (ts = Date.now()) => ({
  userId: USER,
  groupId: GROUP,
  ts,
  timeSinceLastMsg: 10000,
  groupCount: 1,
});

async function insertWeather(
  rate: number,
  { category = "buff", dailyCap }: { category?: string; dailyCap?: number } = {}
) {
  const effects: Record<string, number> = { exp_to_stone_rate: rate };
  if (dailyCap !== undefined) effects["exp_to_stone_daily_cap"] = dailyCap;
  await mysql("chat_daily_weather").insert({
    date: TODAY,
    weather_key: "alchemy_mist",
    category,
    name: "鍊金之霧",
    flavor_text: "霧。",
    effects: JSON.stringify(effects),
    protection_type: category === "debuff" ? "growth_ward" : null,
    protection_name: category === "debuff" ? "成長護符" : null,
    protection_cost: category === "debuff" ? 30 : null,
    generated_at: new Date(),
  });
}

const stoneBalance = () => stones.balance(USER);

const dailyRow = () => mysql("chat_exp_daily").where({ user_id: USER }).first();
const userRow = () => mysql("chat_user_data").where({ user_id: USER }).first();

beforeAll(async () => {
  const databaseName = await testDatabase.setup();
  expect(databaseName).toMatch(/^Princess_wbtest_pipeline_alchemy_/);
}, SETUP_TIMEOUT_MS);

afterAll(() => testDatabase.teardown());

describe("pipeline alchemy mist", () => {
  beforeEach(async () => {
    await Promise.all([
      mysql("chat_exp_events").where({ user_id: USER }).delete(),
      mysql("chat_exp_daily").where({ user_id: USER }).delete(),
      mysql("chat_user_data").where({ user_id: USER }).delete(),
      mysql("chat_daily_weather").where({ date: TODAY }).delete(),
      mysql("user_weather_protections").where({ user_id: USER }).delete(),
      stones.clear([USER]),
    ]);
  });

  it("diverts exp to god stones: level/exp frozen, stones credited, alchemy_exp accrues", async () => {
    // no pre-inserted row → also covers weather auto-generation from the config pool
    await processBatch([msg()]);

    const user = await userRow();
    // 108 exp would otherwise have reached Lv.2 (curve: Lv2 = 52 total exp)
    expect(user.current_exp).toBe(0);
    expect(user.current_level).toBe(0);

    expect(await stoneBalance()).toBe(Math.floor(PER_MSG / RATE));
    expect(
      (await stones.entries(USER)).map((e: { kind: string; amount: number }) => [e.kind, e.amount])
    ).toEqual([["alchemy_mist", Math.floor(PER_MSG / RATE)]]);

    const daily = await dailyRow();
    expect(daily.alchemy_exp).toBe(PER_MSG);
    expect(daily.effective_exp).toBe(0);
    // the event log keeps the full computed value — audit trail is unchanged
    expect(daily.raw_exp).toBe(90);
    expect(daily.msg_count).toBe(1);

    const events = await mysql("chat_exp_events").where({ user_id: USER });
    expect(events).toHaveLength(1);
    expect(events[0].effective_exp).toBe(PER_MSG);
    expect(events[0].weather_key).toBe("alchemy_mist");
    expect(events[0].weather_protected).toBe(0);
  });

  // INVARIANT: a random weather must never eat trial progress (hard 60-day deadline).
  it("advances active trial progress by the FULL amount under alchemy", async () => {
    await insertWeather(RATE);
    await mysql("chat_user_data").insert({
      user_id: USER,
      active_trial_id: TRIAL_ID,
      active_trial_started_at: new Date(),
      active_trial_exp_progress: 0,
    });

    await processBatch([msg()]);

    const user = await userRow();
    expect(user.active_trial_exp_progress).toBe(PER_MSG); // full, as if no weather
    expect(user.current_exp).toBe(0); // still no level progress
    expect((await dailyRow()).alchemy_exp).toBe(PER_MSG);
  });

  it("carries the sub-stone remainder across batches via the day-cumulative counter", async () => {
    // rate 200 > PER_MSG, so each batch alone floors to 0 stones
    const bigRate = 200;
    await insertWeather(bigRate);

    await processBatch([msg()]);
    expect(await stoneBalance()).toBe(0);
    expect((await dailyRow()).alchemy_exp).toBe(PER_MSG);

    await processBatch([msg()]);
    const daily = await dailyRow();
    expect(daily.alchemy_exp).toBe(PER_MSG * 2); // 216
    // 216/200 → 1 stone total; naive per-batch flooring would have minted 0
    expect(await stoneBalance()).toBe(Math.floor((PER_MSG * 2) / bigRate));
    expect((await userRow()).current_exp).toBe(0);
  });

  it("caps minting while retaining the full alchemy counter", async () => {
    const cap = 2;
    await insertWeather(RATE, { dailyCap: cap });

    await processBatch([msg()]);
    expect(await stoneBalance()).toBe(cap);
    expect((await dailyRow()).alchemy_exp).toBe(PER_MSG);

    await processBatch([msg()]);
    expect(await stoneBalance()).toBe(cap);
    expect((await dailyRow()).alchemy_exp).toBe(PER_MSG * 2);
  });

  it("mints no additional stones after the daily cap is reached", async () => {
    const cap = 2;
    await insertWeather(RATE, { dailyCap: cap });

    await processBatch([msg(), msg()]);
    expect(await stoneBalance()).toBe(cap);

    await processBatch([msg()]);
    expect(await stoneBalance()).toBe(cap);
    expect((await dailyRow()).alchemy_exp).toBe(PER_MSG * 3);
  });

  it("a protected user earns normal exp, not stones", async () => {
    await insertWeather(RATE, { category: "debuff" });
    await mysql("user_weather_protections").insert({
      user_id: USER,
      weather_date: TODAY,
      weather_key: "alchemy_mist",
      protection_type: "growth_ward",
      protection_name: "成長護符",
      stone_cost: 30,
      purchased_at: new Date(Date.now() - 60000),
    });

    await processBatch([msg()]);

    const user = await userRow();
    expect(user.current_exp).toBe(PER_MSG);
    expect(user.current_level).toBe(2);

    expect(await stoneBalance()).toBe(0);

    const daily = await dailyRow();
    expect(daily.alchemy_exp).toBe(0);
    expect(daily.effective_exp).toBe(PER_MSG);
    expect(daily.protected_msg_count).toBe(1);
  });
});
