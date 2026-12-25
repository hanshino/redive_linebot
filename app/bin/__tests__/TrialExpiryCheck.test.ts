import type {
  OverdueCurrentTrial,
  OverdueTrial,
} from "../../src/model/chatlevel/UserPrestigeTrial";
import { mysql } from "../../src/util/mysql";
import * as ChatUserData from "../../src/model/chatlevel/ChatUserData";
import * as chatUserState from "../../src/service/chatlevel/chatUserState";
import { DefaultLogger } from "../../src/util/Logger";
import { main } from "../TrialExpiryCheck";
import { stub } from "../../__tests__/helpers/partial";

/** The SELECTs a run made. Checked by the test itself: main() swallows whatever a query throws. */
let selects: { sql: string; params: readonly unknown[] }[] = [];

function expectOverdueSelects(): void {
  expect(selects).toHaveLength(2);
  expect(selects.filter(({ sql }) => sql.includes(" join "))).toHaveLength(1);
  for (const { sql, params } of selects) {
    expect(sql).toContain("< NOW() - INTERVAL ? DAY");
    expect(params).toEqual(["active", 60]);
  }
}

/** Answers the matched SELECT (a join), the orphans SELECT and the per-row UPDATE. */
function answerQueries({
  matched,
  orphans,
  updateMock,
}: {
  matched: readonly OverdueCurrentTrial[];
  orphans: readonly OverdueTrial[];
  updateMock: jest.Mock;
}) {
  const answer = (sql: string, params: readonly unknown[]): unknown[] => {
    if (sql.startsWith("update `user_prestige_trials` set ")) {
      const columns = [...(sql.split(" where ")[0] ?? "").matchAll(/`(\w+)` = \?/g)].map(m => m[1]);
      updateMock(
        params.at(-1),
        Object.fromEntries(columns.map((column, index) => [column, params[index]]))
      );
      return [{ affectedRows: 1 }];
    }
    selects.push({ sql, params });
    return [sql.includes(" join ") ? matched : orphans];
  };
  return (sql: string, params: readonly unknown[]) =>
    Promise.resolve().then(() => answer(sql, params));
}

describe("TrialExpiryCheck", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    selects = [];
    jest.spyOn(ChatUserData, "upsert").mockResolvedValue();
    jest.spyOn(chatUserState, "invalidate").mockResolvedValue(1);
  });

  it("marks matched active trials failed, clears chat_user_data, invalidates state", async () => {
    const matchedRows = [
      { id: 10, user_id: "Uold1", progress: 800 },
      { id: 11, user_id: "Uold2", progress: 1500 },
    ];
    const updateMock = jest.fn();
    jest
      .mocked(mysql.raw)
      .mockImplementation(stub(answerQueries({ matched: matchedRows, orphans: [], updateMock })));

    await main();

    expectOverdueSelects();
    expect(updateMock).toHaveBeenCalledTimes(2);
    expect(updateMock).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ status: "failed", final_exp_progress: 800 })
    );
    expect(updateMock).toHaveBeenCalledWith(
      11,
      expect.objectContaining({ status: "failed", final_exp_progress: 1500 })
    );

    expect(ChatUserData.upsert).toHaveBeenCalledWith(
      "Uold1",
      expect.objectContaining({
        active_trial_id: null,
        active_trial_started_at: null,
        active_trial_exp_progress: 0,
      })
    );
    expect(ChatUserData.upsert).toHaveBeenCalledWith("Uold2", expect.any(Object));
    expect(chatUserState.invalidate).toHaveBeenCalledWith("Uold1");
    expect(chatUserState.invalidate).toHaveBeenCalledWith("Uold2");
  });

  it("expires orphan rows without touching chat_user_data", async () => {
    const orphanRows = [{ id: 99, user_id: "Uorphan" }];
    const updateMock = jest.fn();
    jest
      .mocked(mysql.raw)
      .mockImplementation(stub(answerQueries({ matched: [], orphans: orphanRows, updateMock })));

    await main();

    expectOverdueSelects();
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock).toHaveBeenCalledWith(
      99,
      expect.objectContaining({ status: "failed", final_exp_progress: 0 })
    );
    expect(ChatUserData.upsert).not.toHaveBeenCalled();
    expect(chatUserState.invalidate).toHaveBeenCalledWith("Uorphan");
  });

  it("returns cleanly when there's nothing to expire", async () => {
    const updateMock = jest.fn();
    jest
      .mocked(mysql.raw)
      .mockImplementation(stub(answerQueries({ matched: [], orphans: [], updateMock })));

    await expect(main()).resolves.toBeUndefined();
    expectOverdueSelects();
    expect(DefaultLogger.error).not.toHaveBeenCalled();
    expect(updateMock).not.toHaveBeenCalled();
    expect(ChatUserData.upsert).not.toHaveBeenCalled();
    expect(chatUserState.invalidate).not.toHaveBeenCalled();
  });

  it("swallows errors so cron doesn't crash", async () => {
    const failure = new Error("db connection lost");
    jest.mocked(mysql.raw).mockRejectedValue(failure);

    await expect(main()).resolves.toBeUndefined();
    expect(DefaultLogger.error).toHaveBeenCalledWith(expect.any(String), failure);
  });
});
