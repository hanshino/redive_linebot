// U1 資料層的無 DB 單元測試（docs/plans/2026-09-12-001-feat-auto-janken-matchmaking-plan.md U1）。
//
// 這裡只驗證「不需要 DB 也能判定」的契約：
//   - optional trx：有傳就走 trx、沒傳就走全域 mysql（JankenRecords / JankenResult / base 系 model）
//   - tryClaim 只把 ER_DUP_ENTRY 轉成 false，其他錯誤原樣 throw
//   - participant CAS 的 SQL 形狀：只從 not_started 出發、只改 status
// Kysely 產的 SQL 以 raw(sql, params) 送到 trx 或全域 mysql，直接斷言它，不 mock query builder。
// 真實 PK 撞鍵 / rollback 不落地 / source 預設 manual 由同目錄 *.test.js 隔離 DB 測試負責。
import { mysql as knexMock } from "../../../util/mysql"; // 全域 setup.ts 的 mock knex
import { partial, stub } from "../../../../__tests__/helpers/partial";
import type { Transaction } from "../../queryBuilder";
import * as JankenRecords from "../JankenRecords";
import * as JankenResult from "../JankenResult";
import * as JankenAutoMatchRun from "../JankenAutoMatchRun";
import * as JankenAutoMatchParticipant from "../JankenAutoMatchParticipant";
import * as JankenAutoMatchOutbox from "../JankenAutoMatchOutbox";
import type { NewOutboxEvent } from "../JankenAutoMatchOutbox";
import * as UserAutoPreference from "../../user/UserAutoPreference";
import * as SubscribeUser from "../../subscription/SubscribeUser";

const mysql: MockedExecutor = stub(knexMock);

afterEach(() => jest.clearAllMocks());

/** A transaction for a Kysely model: its queries arrive as raw(sql, params). */
type MockedExecutor = Transaction & { raw: jest.Mock };
function rawTrx(): MockedExecutor {
  return stub({ raw: jest.fn().mockResolvedValue([[]]) });
}

test("subscription renewal locks all card rows in id order on the supplied transaction", async () => {
  const trx = rawTrx();
  await SubscribeUser.lockAllByUser("U1", trx);
  expect(trx.raw).toHaveBeenCalledWith(
    "select * from `subscribe_user` where `user_id` = ? order by `id` asc for update",
    ["U1"]
  );
  await SubscribeUser.findAllByUser("U1", trx);
  expect(trx.raw).toHaveBeenCalledTimes(2);
  expect(trx.raw.mock.calls[1][0]).not.toContain("for update");
  expect(mysql).not.toHaveBeenCalled();
  expect(mysql.raw).not.toHaveBeenCalled();
});

describe("optional trx 傳遞", () => {
  test("JankenRecords.create / update：有 trx 走 trx，沒 trx 走全域 mysql", async () => {
    const trx = rawTrx();
    await JankenRecords.create({ id: "m1", user_id: "U1", target_user_id: "U2" }, trx);
    expect(trx.raw.mock.calls[0][0]).toContain("insert into `janken_records`");
    expect(mysql.raw).not.toHaveBeenCalled();

    await JankenRecords.create({ id: "m2", user_id: "U1", target_user_id: "U2" });
    expect(mysql.raw.mock.calls[0][0]).toContain("insert into `janken_records`");

    mysql.raw.mockClear();
    await JankenRecords.update("m1", { elo_change: 3 }, trx);
    expect(trx.raw).toHaveBeenLastCalledWith(
      "update `janken_records` set `elo_change` = ? where `id` = ?",
      [3, "m1"]
    );
    expect(mysql.raw).not.toHaveBeenCalled();
  });

  test("JankenRecords.create 會帶入 source，未給時不送 source（交給 DB 預設 manual）", async () => {
    const trx = rawTrx();
    await JankenRecords.create({ id: "m1", user_id: "U1", target_user_id: "U2" }, trx);
    expect(trx.raw.mock.calls[0][0]).not.toContain("source");

    await JankenRecords.create(
      { id: "m2", user_id: "U1", target_user_id: "U2", source: JankenRecords.SOURCE.AUTO },
      trx
    );
    expect(trx.raw.mock.calls[1]).toEqual([
      "insert into `janken_records` (`id`, `user_id`, `target_user_id`, `source`) values (?, ?, ?, ?)",
      ["m2", "U1", "U2", "auto"],
    ]);
  });

  test("JankenResult.insert / create：有 trx 走 trx，沒 trx 走全域 mysql", async () => {
    const insertSql =
      "insert into `janken_result` (`record_id`, `user_id`, `result`) values (?, ?, ?)";
    const trx = rawTrx();
    const withExtraField = { record_id: "m1", user_id: "U1", result: 1, extra: "x" };
    await JankenResult.insert([withExtraField], trx);
    expect(trx.raw).toHaveBeenCalledWith(insertSql, ["m1", "U1", 1]);
    expect(mysql.raw).not.toHaveBeenCalled();

    await JankenResult.insert([{ record_id: "m1", user_id: "U1", result: 1 }]);
    expect(mysql.raw).toHaveBeenCalledWith(insertSql, ["m1", "U1", 1]);
  });

  test("新 model：綁對表名", async () => {
    const trx = rawTrx();
    await JankenAutoMatchRun.findByDate("2026-09-13", trx);
    await JankenAutoMatchParticipant.findByMatchId("m1", trx);
    await JankenAutoMatchOutbox.insertEvents(
      [partial<NewOutboxEvent>({ match_id: "m1", role: "p1", event_name: "janken_win" })],
      trx
    );
    const statements = trx.raw.mock.calls.map((c: unknown[]) => c[0]);
    expect(statements[0]).toContain("from `janken_auto_match_run`");
    expect(statements[1]).toContain("from `janken_auto_match_participant`");
    expect(statements[2]).toContain("insert into `janken_auto_match_outbox`");
    expect(mysql.raw).not.toHaveBeenCalled();

    const raw = rawTrx();
    await UserAutoPreference.findByUserId("U1", raw);
    expect(raw.raw.mock.calls[0][0]).toContain("from `user_auto_preference`");
    expect(mysql.raw).not.toHaveBeenCalled();
  });
});

describe("JankenAutoMatchRun.tryClaim", () => {
  test("插入成功回 true", async () => {
    const trx = rawTrx();
    await expect(JankenAutoMatchRun.tryClaim("2026-09-13", trx)).resolves.toBe(true);
    expect(trx.raw).toHaveBeenCalledWith(
      "insert into `janken_auto_match_run` (`run_date`) values (?)",
      ["2026-09-13"]
    );
  });

  test("ER_DUP_ENTRY 回 false（當天已有 claim）", async () => {
    const trx = rawTrx();
    trx.raw.mockRejectedValue(Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" }));
    await expect(JankenAutoMatchRun.tryClaim("2026-09-13", trx)).resolves.toBe(false);
  });

  test("其他錯誤原樣 throw，不吞", async () => {
    const trx = rawTrx();
    const boom = Object.assign(new Error("lock"), { code: "ER_LOCK_DEADLOCK" });
    trx.raw.mockRejectedValue(boom);
    await expect(JankenAutoMatchRun.tryClaim("2026-09-13", trx)).rejects.toBe(boom);
  });
});

describe("JankenAutoMatchParticipant CAS SQL 形狀", () => {
  test("markCompleted / markFailed 只從 not_started 出發、只更新 status", async () => {
    for (const [fn, to] of [
      ["markCompleted", "completed"],
      ["markFailed", "failed"],
    ] as const) {
      const trx = rawTrx();
      await JankenAutoMatchParticipant[fn]("m1", trx);
      const [sql, bindings] = trx.raw.mock.calls[0];
      expect(sql).toBe(
        "update `janken_auto_match_participant` set `status` = ? where `match_id` = ? and `status` = ?"
      );
      expect(bindings).toEqual([to, "m1", "not_started"]);
    }
  });

  test("lockByMatchId 依 user_id ASC 且 FOR UPDATE", async () => {
    const trx = rawTrx();
    await JankenAutoMatchParticipant.lockByMatchId("m1", trx);
    expect(trx.raw.mock.calls[0][0]).toBe(
      "select * from `janken_auto_match_participant` where `match_id` = ? order by `user_id` asc for update"
    );
  });

  test("insertManifest 只帶 manifest 欄位", async () => {
    const trx = rawTrx();
    const withJunk = {
      run_date: "2026-09-13",
      user_id: "U1",
      status: "bye",
      match_generation: 1,
      junk: 1,
    } as const;
    await JankenAutoMatchParticipant.insertManifest([withJunk], trx);
    expect(trx.raw).toHaveBeenCalledWith(
      "insert into `janken_auto_match_participant` (`run_date`, `user_id`, `match_generation`, `status`) values (?, ?, ?, ?)",
      ["2026-09-13", "U1", 1, "bye"]
    );
  });
});

describe("JankenAutoMatchOutbox.insertEvents", () => {
  test("payload 物件會 JSON.stringify，字串／null 原樣", async () => {
    const payloads = [{ result: "win" }, "{}", null];
    const stored: unknown[] = [];
    for (const payload of payloads) {
      const trx = rawTrx();
      await JankenAutoMatchOutbox.insertEvents(
        [
          partial<NewOutboxEvent>({
            match_id: "m1",
            role: "p1",
            event_name: "janken_win",
            payload,
          }),
        ],
        trx
      );
      const [sql, params] = trx.raw.mock.calls[0];
      expect(sql).toMatch(/`payload`\) values/);
      stored.push(params.at(-1));
    }
    expect(stored).toEqual(['{"result":"win"}', "{}", null]);
  });
});

describe("UserAutoPreference", () => {
  test("create 會寫入新增的五個欄位", async () => {
    const trx = rawTrx();
    const match = {
      auto_match_enabled: 1,
      auto_match_generation: 2,
      auto_match_bet_enabled: 1,
      auto_match_bet_generation: 3,
      auto_match_bet_cap: 500,
    };
    await UserAutoPreference.create({ user_id: "U1", ...match }, trx);
    const [sql, params] = trx.raw.mock.calls[0];
    for (const column of Object.keys(match)) expect(sql).toContain(`\`${column}\``);
    expect(params).toEqual(["U1", ...Object.values(match)]);
  });

  test("lockByUserId 是 FOR UPDATE 的單列讀", async () => {
    const trx = rawTrx();
    await UserAutoPreference.lockByUserId("U1", trx);
    expect(trx.raw).toHaveBeenCalledWith(
      "select * from `user_auto_preference` where `user_id` = ? limit ? for update",
      ["U1", 1]
    );
  });
});
