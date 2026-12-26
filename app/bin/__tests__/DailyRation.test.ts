// DailyRation — 覆蓋規則單元測試：持有有效 month_plus 的玩家不應出現在 month 的每日配給名單中。
// 全部走 model 層 mock，不連真實 DB；驗證的是 SubscribeUser.getDailyRation 產生的 query 有沒有
// 疊上正確的 not in 子查詢條件（見 src/model/subscription/SubscribeUser.ts#getDailyRation）。

import moment from "moment";
import { partial } from "../../__tests__/helpers/partial";
import * as SubscribeCard from "../../src/model/subscription/SubscribeCard";
import type { SubscribeCardRow } from "../../src/model/subscription/SubscribeCard";
import * as SubscribeJobLog from "../../src/model/subscription/SubscribeJobLog";
import * as SubscribeUser from "../../src/model/subscription/SubscribeUser";
import * as StoneLedgerService from "../../src/service/stone/StoneLedgerService";
import { mysql } from "../../src/util/mysql";
import { main } from "../DailyRation";

// 全域 __tests__/setup.ts 的 Logger mock 沒有 CustomLogger（只有 getLogger/DefaultLogger），
// DailyRationService 用的是 CustomLogger，這裡補上。
jest.mock("../../src/util/logger", () => ({
  getLogger: jest.fn().mockReturnValue({ info: jest.fn(), error: jest.fn() }),
  DefaultLogger: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
  CustomLogger: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

jest.mock("../../src/model/subscription/SubscribeJobLog", () => ({
  type: {
    month_daily_ration: "month_daily_ration",
    season_daily_ration: "season_daily_ration",
    month_plus_daily_ration: "month_plus_daily_ration",
  },
  insert: jest.fn(),
}));

/** The first query sent to the database. */
function firstQuery(): [sql: string, params: readonly unknown[]] {
  const [sql, params]: unknown[] = jest.mocked(mysql.raw).mock.calls[0] ?? [];
  return [String(sql), Array.isArray(params) ? params : []];
}

describe("SubscribeCard whitelist / SUPERSEDED_BY constants", () => {
  it("SubscribeCard.key includes month_plus", () => {
    expect(SubscribeCard.key.month_plus).toBe("month_plus");
  });

  it("SUPERSEDED_BY declares month is overridden by month_plus, season is untouched", () => {
    expect(SubscribeCard.SUPERSEDED_BY["month"]).toEqual(["month_plus"]);
    expect(SubscribeCard.SUPERSEDED_BY["season"]).toBeUndefined();
  });
});

describe("SubscribeUser.getDailyRation — Plus supersedes month", () => {
  const now = moment("2026-09-16T12:00:00Z");

  beforeEach(() => {
    jest.mocked(mysql.raw).mockReset().mockResolvedValue([[]]);
  });

  it("month query adds an extra not-in subquery filtering active month_plus holders", async () => {
    await SubscribeUser.getDailyRation({ key: "month", now: now.clone() });

    expect(mysql.raw).toHaveBeenCalledTimes(1);
    const [sql, params] = firstQuery();
    // not in 出現兩次：一次是既有的 job_log 排重複發放，一次是新加的覆蓋排除。
    const [, jobLog, superseding, ...rest] = sql.split(" not in ");
    expect(rest).toEqual([]);
    expect(jobLog).toContain("from `subscribe_job_log`");

    // 驗證第二個 not in 的子查詢確實鎖定 month_plus（不是寫死字串，而是查 SUPERSEDED_BY）。
    expect(superseding).toContain("from `subscribe_user`");
    expect(superseding).toContain("`subscribe_card_key` in (?)");
    expect(params.slice(-3)).toEqual([
      ...(SubscribeCard.SUPERSEDED_BY["month"] ?? []),
      now.toDate(),
      now.toDate(),
    ]);
  });

  it("season query does NOT add the extra not-in (season is never superseded)", async () => {
    await SubscribeUser.getDailyRation({ key: "season", now: now.clone() });

    const [sql] = firstQuery();
    expect(sql.split(" not in ")).toHaveLength(2); // 只有既有的 job_log 排重複發放
  });
});

describe("DailyRation.main — processes month_plus alongside month/season", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(SubscribeUser, "getDailyRation").mockResolvedValue([]);
    jest.spyOn(SubscribeCard, "findByKey").mockResolvedValue(undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("iterates month, season, and month_plus (in that order)", async () => {
    await main();

    const keysProcessed = jest.mocked(SubscribeUser.getDailyRation).mock.calls.map(c => c[0].key);
    expect(keysProcessed).toEqual(["month", "season", "month_plus"]);
  });

  it("month_plus resolves SubscribeJobLog.type via the `${key}_daily_ration` convention", async () => {
    jest.mocked(SubscribeUser.getDailyRation).mockResolvedValue([{ user_id: "Uplus" }]);
    jest.mocked(SubscribeCard.findByKey).mockResolvedValue(
      partial<SubscribeCardRow>({
        key: "month_plus",
        effects: [{ type: "daily_ration", value: 999 }],
      })
    );
    jest.spyOn(StoneLedgerService, "grant").mockResolvedValue({ granted: true, balanceAfter: 999 });

    await main();

    const insertedTypes = jest.mocked(SubscribeJobLog.insert).mock.calls.map(c => c[0].type);
    expect(insertedTypes).toContain("month_plus_daily_ration");
  });
});
