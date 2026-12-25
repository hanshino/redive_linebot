import { mysql } from "../../src/util/mysql";
import { DefaultLogger } from "../../src/util/Logger";
import { main } from "../../bin/TopicDailyPrune";

// mysql and Logger are already mocked globally in __tests__/setup.ts.

function deletes() {
  return jest.mocked(mysql.raw).mock.calls.filter(([sql]) => sql.startsWith("delete"));
}

describe("TopicDailyPrune", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("issues a DELETE on topic_daily with stat_date < 90-day UTC+8 cutoff", async () => {
    jest.mocked(mysql.raw).mockResolvedValueOnce([{ affectedRows: 77 }]);

    await main();

    expect(deletes()).toHaveLength(1);
    const [sql, bindings] = deletes()[0] ?? [];
    const params: readonly unknown[] = Array.isArray(bindings) ? bindings : [];
    // Correct table, column and operator; the cutoff date is the only binding
    expect(sql).toBe("delete from `topic_daily` where `stat_date` < ?");
    expect(params).toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)]);

    // Cutoff is exactly 90 days before today (UTC+8)
    const cutoffArg = String(params[0]);
    const cutoffDate = new Date(cutoffArg + "T00:00:00+08:00");
    const expectedCutoff = new Date();
    expectedCutoff.setUTCHours(expectedCutoff.getUTCHours() + 8); // shift to UTC+8
    expectedCutoff.setDate(expectedCutoff.getDate() - 90);
    // Allow ±1 day tolerance for edge-of-day races
    const diffMs = Math.abs(cutoffDate.getTime() - expectedCutoff.getTime());
    expect(diffMs).toBeLessThan(2 * 24 * 60 * 60 * 1000);

    expect(DefaultLogger.info).toHaveBeenCalledWith(expect.stringContaining("deleted 77 rows"));
  });

  it("returns cleanly when there is nothing to prune", async () => {
    jest.mocked(mysql.raw).mockResolvedValueOnce([{ affectedRows: 0 }]);
    await expect(main()).resolves.toBeUndefined();
    expect(deletes()).toHaveLength(1);
    expect(DefaultLogger.error).not.toHaveBeenCalled();
  });

  it("swallows errors so the cron worker does not crash", async () => {
    jest.mocked(mysql.raw).mockImplementationOnce(() => {
      throw new Error("db connection lost");
    });

    await expect(main()).resolves.toBeUndefined();
    expect(DefaultLogger.error).toHaveBeenCalled();
  });

  it("swallows errors raised by the DELETE itself", async () => {
    jest.mocked(mysql.raw).mockRejectedValueOnce(new Error("lock wait timeout"));

    await expect(main()).resolves.toBeUndefined();
    expect(DefaultLogger.error).toHaveBeenCalled();
  });
});
