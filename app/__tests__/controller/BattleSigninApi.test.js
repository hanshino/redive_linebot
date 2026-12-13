jest.mock("../../src/model/princess/guild/battle", () => ({
  getMonthFinishList: jest.fn(),
}));
jest.mock("../../src/model/application/Guild", () => ({
  fetchGuildMembers: jest.fn(),
}));
jest.mock("../../src/util/line", () => ({
  getGroupMemberProfile: jest.fn(async (_g, userId) => ({ userId, displayName: "N" + userId })),
}));

const BattleModel = require("../../src/model/princess/guild/battle");
const GuildModel = require("../../src/model/application/Guild");
const battle = require("../../src/controller/princess/battle");

const guildId = "C" + "a".repeat(32);

function run(month) {
  const res = { json: jest.fn() };
  return battle.api
    .showSigninList({ params: { guildId, month } }, res)
    .then(() => res.json.mock.calls[0][0]);
}

beforeEach(() => {
  jest.clearAllMocks();
  GuildModel.fetchGuildMembers.mockResolvedValue([
    { guildId, userId: "U1" },
    { guildId, userId: "U2" },
  ]);
});

describe("api.showSigninList", () => {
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
    expect(rows.find(r => r.userId === "U1").signDates).toEqual([3, 4]);
    expect(rows.find(r => r.userId === "U2")).toMatchObject({ displayName: "NU2", signDates: [] });
  });
});
