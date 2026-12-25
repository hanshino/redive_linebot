import type { Request, Response } from "express";
import * as BattleModelModule from "../../../model/guildbattle/GuildBattleFinish";
import * as GuildModelModule from "../../../model/group/Guild";
import * as battle from "../GuildBattleHandler";
import { partial } from "../../../../__tests__/helpers/partial";

jest.mock("../../../model/guildbattle/GuildBattleFinish", () => ({
  getMonthFinishList: jest.fn(),
}));
jest.mock("../../../model/group/Guild", () => ({
  fetchGuildMembers: jest.fn(),
}));
jest.mock("../../../lib/line", () => ({
  getGroupMemberProfile: jest.fn((_g: string, userId: string) =>
    Promise.resolve({ userId, displayName: "N" + userId })
  ),
}));

const BattleModel = jest.mocked(BattleModelModule);
const GuildModel = jest.mocked(GuildModelModule);

const guildId = "C" + "a".repeat(32);

interface SigninRow {
  userId: string;
  displayName: string;
  signDates: number[];
}

function run(month: string): Promise<SigninRow[]> {
  const res = Object.assign(partial<Response>({}), { json: jest.fn() });
  return battle
    .showSigninList(partial<Request>({ params: { guildId, month } }), res)
    .then(() => res.json.mock.calls[0][0]);
}

beforeEach(() => {
  jest.clearAllMocks();
  GuildModel.fetchGuildMembers.mockResolvedValue([
    { guildId, userId: "U1" },
    { guildId, userId: "U2" },
  ]);
});

describe("showSigninList", () => {
  it("reads YYYYMM as year + month", async () => {
    BattleModel.getMonthFinishList.mockResolvedValue([]);
    await run("202611");
    expect(BattleModel.getMonthFinishList).toHaveBeenCalledWith(guildId, 11, 2026);
  });

  it("treats a bare month as this year's month and junk as this month", async () => {
    BattleModel.getMonthFinishList.mockResolvedValue([]);
    const now = new Date();
    await run("3");
    expect(BattleModel.getMonthFinishList).toHaveBeenLastCalledWith(guildId, 3, now.getFullYear());
    await run("13");
    expect(BattleModel.getMonthFinishList).toHaveBeenLastCalledWith(
      guildId,
      now.getMonth() + 1,
      now.getFullYear()
    );
  });

  it("skips reports from people who left and de-duplicates days", async () => {
    BattleModel.getMonthFinishList.mockResolvedValue([
      { userId: "U1", createDTM: new Date(2026, 11, 3, 12) },
      { userId: "U1", createDTM: new Date(2026, 11, 3, 20) },
      // 凌晨 5 點前算前一天
      { userId: "U1", createDTM: new Date(2026, 11, 5, 2) },
      { userId: "Ugone", createDTM: new Date(2026, 11, 3, 12) },
    ]);
    const rows = await run("202612");
    expect(rows.find(r => r.userId === "U1")?.signDates).toEqual([3, 4]);
    expect(rows.find(r => r.userId === "U2")).toMatchObject({ displayName: "NU2", signDates: [] });
  });
});
