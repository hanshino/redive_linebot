// Unit test for the batch upsert SQL contract.
import * as UserProgress from "../../src/model/application/UserAchievementProgress";
import { mysql } from "../../src/util/mysql";
import { stub } from "../helpers/partial";

jest.mock("../../src/util/mysql", () => ({
  mysql: Object.assign(jest.fn(), { raw: jest.fn().mockResolvedValue([{}]) }),
}));

const raw = jest.mocked(mysql.raw);

describe("UserAchievementProgress.upsertMany", () => {
  beforeEach(() => jest.clearAllMocks());

  it("is a no-op (no SQL) for an empty or non-array argument", async () => {
    await expect(UserProgress.upsertMany([])).resolves.toBeUndefined();
    await expect(UserProgress.upsertMany(stub(undefined))).resolves.toBeUndefined();
    expect(mysql.raw).not.toHaveBeenCalled();
  });

  it("emits one parameter-bound INSERT...ON DUPLICATE KEY UPDATE for a single row", async () => {
    await UserProgress.upsertMany([{ userId: "U1", achievementId: 7, currentValue: 42 }]);

    expect(mysql.raw).toHaveBeenCalledTimes(1);
    const [sql, bindings] = raw.mock.calls[0] ?? [];
    const groups = String(sql).match(/\(\?, \?, \?, NOW\(\)\)/g) ?? [];
    expect(groups).toHaveLength(1);
    expect(sql).toMatch(/insert into `user_achievement_progress`/);
    expect(sql).toMatch(/on duplicate key update `current_value` = VALUES\(current_value\)/);
    expect(bindings).toEqual(["U1", 7, 42]);
  });

  it("flattens many rows into one statement with bindings in row order", async () => {
    await UserProgress.upsertMany([
      { userId: "U1", achievementId: 1, currentValue: 10 },
      { userId: "U1", achievementId: 2, currentValue: 20 },
      { userId: "U2", achievementId: 3, currentValue: 30 },
    ]);

    expect(mysql.raw).toHaveBeenCalledTimes(1);
    const [sql, bindings] = raw.mock.calls[0] ?? [];
    const groups = String(sql).match(/\(\?, \?, \?, NOW\(\)\)/g) ?? [];
    expect(groups).toHaveLength(3);
    // 3 columns × 3 rows = 9 bindings, flattened in (userId, achievementId, currentValue) order
    expect(bindings).toEqual(["U1", 1, 10, "U1", 2, 20, "U2", 3, 30]);
    expect(bindings).toHaveLength(groups.length * 3);
  });
});
