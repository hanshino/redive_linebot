import type * as WorldBossFixture from "../../../../__tests__/helpers/worldBossFixture";
import * as JankenSeason from "../JankenSeason";

process.env["DOTENV_CONFIG_QUIET"] = "true";

// Loaded here, not imported: the knexfile behind it reads DOTENV_CONFIG_QUIET as it loads.
const { SETUP_TIMEOUT_MS, createWorldBossTestDatabase } = jest.requireActual<
  typeof WorldBossFixture
>("../../../../__tests__/helpers/worldBossFixture");

const testDatabase = createWorldBossTestDatabase("janken_season");
const mysql = testDatabase.mysql;
// A getter: the imports above load this mock before `mysql` exists.
jest.mock("../../../util/mysql", () => ({
  get mysql() {
    return mysql;
  },
}));

beforeAll(async () => {
  const databaseName = await testDatabase.setup();
  expect(databaseName).toMatch(/^Princess_wbtest_janken_season_/);
}, SETUP_TIMEOUT_MS);

afterAll(() => testDatabase.teardown());

describe("JankenSeason", () => {
  beforeEach(async () => {
    await mysql("janken_seasons").delete();
  });

  test("getActive returns the row with status='active'", async () => {
    await mysql("janken_seasons").insert([
      { id: 1, started_at: new Date(), status: "closed", ended_at: new Date() },
      { id: 2, started_at: new Date(), status: "active" },
    ]);
    const active = await JankenSeason.getActive();
    expect(active?.id).toBe(2);
  });

  test("close sets status=closed and ended_at", async () => {
    await mysql("janken_seasons").insert({ id: 3, started_at: new Date(), status: "active" });
    await JankenSeason.close(3);
    const row = await mysql("janken_seasons").where({ id: 3 }).first();
    expect(row.status).toBe("closed");
    expect(row.ended_at).not.toBeNull();
  });

  test("openNew creates a new active season", async () => {
    const id = await JankenSeason.openNew("test note");
    const row = await mysql("janken_seasons").where({ id }).first();
    expect(row.status).toBe("active");
    expect(row.notes).toBe("test note");
  });
});
