import { createWorldBossTestDatabase, SETUP_TIMEOUT_MS } from "../helpers/worldBossFixture";
import * as migration from "../../migrations/20261226154818_inventory_star_column";

const testDatabase = createWorldBossTestDatabase("inventory_star");
const { mysql } = testDatabase;

const ALICE = "U" + "a1".repeat(16);
const star = (value: unknown) => JSON.stringify([{ key: "star", value }]);
const row = (itemId: number, attributes: string | null, itemAmount = 1) => ({
  userId: ALICE,
  itemId,
  itemAmount,
  attributes,
});
const columns = async () => Object.keys(await mysql("inventory").columnInfo());

beforeAll(async () => {
  await testDatabase.setup();
}, SETUP_TIMEOUT_MS);
afterAll(() => testDatabase.teardown());

beforeEach(async () => {
  await mysql("inventory").del();
  await migration.down(mysql);
});
afterEach(async () => {
  // Bad rows would stop the way back up.
  if ((await columns()).includes("attributes")) {
    await mysql("inventory").del();
    await migration.up(mysql);
  }
});

describe("inventory star column", () => {
  test("carries each star over, written as a number or as text, and back", async () => {
    await mysql("inventory").insert([row(1, star(5)), row(2, star("3"))]);

    await migration.up(mysql);
    expect(await mysql("inventory").select("itemId", "star").orderBy("itemId")).toEqual([
      { itemId: 1, star: 5 },
      { itemId: 2, star: 3 },
    ]);
    expect((await columns()).sort()).toEqual([
      "ID",
      "createDTM",
      "itemId",
      "note",
      "star",
      "userId",
    ]);

    await migration.down(mysql);
    expect(
      await mysql("inventory").select("itemId", "itemAmount", "attributes").orderBy("itemId")
    ).toEqual([
      { itemId: 1, itemAmount: 1, attributes: [{ key: "star", value: 5 }] },
      { itemId: 2, itemAmount: 1, attributes: [{ key: "star", value: 3 }] },
    ]);
  });

  test("can be run again after a kill, before or after the old columns go", async () => {
    await mysql("inventory").insert(row(1, star(4)));
    await mysql.raw("ALTER TABLE inventory ADD COLUMN star TINYINT UNSIGNED NULL AFTER itemId");

    await migration.up(mysql);
    await migration.up(mysql);

    expect(await mysql("inventory").select("itemId", "star")).toEqual([{ itemId: 1, star: 4 }]);
  });

  test.each([
    ["no attributes", row(1, null)],
    ["an empty list", row(1, "[]")],
    ["a star out of range", row(1, star(6))],
    ["a second attribute", row(1, '[{"key":"star","value":3},{"key":"level","value":9}]')],
    ["more than one of the item", row(1, star(3), 2)],
  ])("changes nothing when a row has %s", async (_what, bad) => {
    await mysql("inventory").insert(bad);

    await expect(migration.up(mysql)).rejects.toThrow(/1 inventory row/);

    expect(await columns()).not.toContain("star");
  });
});
