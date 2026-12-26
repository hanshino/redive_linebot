import { createWorldBossTestDatabase, SETUP_TIMEOUT_MS } from "../helpers/worldBossFixture";
import * as migration from "../../migrations/20261226150818_inventory_items_only";
import * as starColumn from "../../migrations/20261226154818_inventory_star_column";

const testDatabase = createWorldBossTestDatabase("inventory_items");
const { mysql } = testDatabase;

const ALICE = "U" + "a1".repeat(16);
const BOB = "U" + "b2".repeat(16);
const AT = "2026-01-02 03:04:05";

const stone = (userId: string, itemAmount: number, note: string | null) => ({
  userId,
  itemId: 999,
  itemAmount,
  note,
  createDTM: AT,
});
const copyOf = ({ userId, itemAmount, note }: ReturnType<typeof stone>) => ({
  user_id: userId,
  amount: itemAmount,
  balance_after: 0,
  kind: "legacy",
  note,
  created_at: AT,
});
const character = (userId: string, itemId: number, note: string | null = null) => ({
  userId,
  itemId,
  itemAmount: 1,
  attributes: JSON.stringify([{ key: "star", value: 3 }]),
  note,
});

const rowsLeft = async (): Promise<unknown[]> =>
  (await mysql("inventory").select("userId", "itemId", "note").orderBy("ID")).map(
    (row: { userId: string; itemId: number; note: string | null }) => [
      row.userId,
      row.itemId,
      row.note,
    ]
  );

beforeAll(async () => {
  await testDatabase.setup();
  await starColumn.down(mysql);
  await migration.down(mysql);
}, SETUP_TIMEOUT_MS);
afterAll(() => testDatabase.teardown());

beforeEach(async () => {
  await mysql("inventory").del();
  await mysql("stone_ledger_entry").del();
});

describe("inventory items only", () => {
  test("deletes the copied 女神石 rows and repeats, then keeps repeats out", async () => {
    const stones = [stone(ALICE, 500, "atm"), stone(ALICE, 500, "atm"), stone(BOB, -7, null)];
    await mysql("stone_ledger_entry").insert(stones.map(copyOf));
    await mysql("inventory").insert([...stones, character(ALICE, 52, "first")]);
    await mysql("inventory").insert([
      character(BOB, 52),
      character(ALICE, 52),
      character(ALICE, 7),
    ]);

    await migration.up(mysql);
    try {
      expect(await rowsLeft()).toEqual([
        [ALICE, 52, "first"],
        [BOB, 52, null],
        [ALICE, 7, null],
      ]);
      await expect(mysql("inventory").insert(character(ALICE, 52))).rejects.toMatchObject({
        code: "ER_DUP_ENTRY",
      });
    } finally {
      await migration.down(mysql);
    }
  });

  test("finishes a run that was killed after the swap", async () => {
    await mysql("inventory").insert(character(ALICE, 52));
    await migration.up(mysql);
    await mysql.raw("CREATE TABLE inventory_old LIKE inventory");
    try {
      await migration.up(mysql);
      await expect(mysql.schema.hasTable("inventory_old")).resolves.toBe(false);
      await migration.up(mysql);
      expect(await rowsLeft()).toHaveLength(1);
    } finally {
      await migration.down(mysql);
    }
  });

  test("deletes nothing when a 女神石 row has fewer copies than it should", async () => {
    const stones = [stone(ALICE, 500, "atm"), stone(ALICE, 500, "atm")];
    await mysql("stone_ledger_entry").insert(stones.slice(1).map(copyOf));
    await mysql("inventory").insert([...stones, character(ALICE, 52), character(ALICE, 52)]);

    await expect(migration.up(mysql)).rejects.toThrow(/inventory is unchanged/);
    expect(await rowsLeft()).toHaveLength(4);
  });
});
