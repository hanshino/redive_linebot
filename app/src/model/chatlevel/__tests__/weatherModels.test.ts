import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import * as ChatDailyWeather from "../ChatDailyWeather";
import * as UserWeatherProtection from "../UserWeatherProtection";

process.env["DOTENV_CONFIG_QUIET"] = "true";

// Loaded here, not imported: the knexfile behind it reads DOTENV_CONFIG_QUIET as it loads.
const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("weather_models");
const mysql = testDatabase.mysql;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));

const DATE = "2099-01-01";
const USER = "U" + "9".repeat(32);

beforeAll(async () => {
  const databaseName = await testDatabase.setup();
  expect(databaseName).toMatch(/^Princess_wbtest_weather_models_/);
}, SETUP_TIMEOUT_MS);

afterAll(() => testDatabase.teardown());

describe("weather models", () => {
  beforeEach(async () => {
    await mysql("user_weather_protections").where({ weather_date: DATE }).delete();
    await mysql("chat_daily_weather").where({ date: DATE }).delete();
  });

  it("insertIfAbsent writes once and is idempotent for the same date", async () => {
    const payload = {
      date: DATE,
      weather_key: "noisy_wind",
      category: "debuff",
      name: "風異常的喧囂",
      flavor_text: "風聲把話語吹散。",
      effects: { cooldown_required_mult: 1.1 },
      protection_type: "windproof",
      protection_name: "防風耳飾",
      protection_cost: 30,
      generated_at: new Date(),
    };
    await ChatDailyWeather.insertIfAbsent(payload);
    await ChatDailyWeather.insertIfAbsent({ ...payload, weather_key: "silent_fog" });
    const rows = await mysql("chat_daily_weather").where({ date: DATE });
    expect(rows).toHaveLength(1);
    expect(rows[0].weather_key).toBe("noisy_wind"); // first write wins
    const found = await ChatDailyWeather.findByDate(DATE);
    expect(found?.weather_key).toBe("noisy_wind");
  });

  it("createProtection persists a row findable by (user, date)", async () => {
    await UserWeatherProtection.createProtection({
      user_id: USER,
      weather_date: DATE,
      weather_key: "noisy_wind",
      protection_type: "windproof",
      protection_name: "防風耳飾",
      stone_cost: 30,
      purchased_at: new Date(),
    });
    const found = await UserWeatherProtection.findByUserDate(USER, DATE);
    expect(found?.protection_type).toBe("windproof");
  });
});
