jest.mock("../../src/model/application/Guild", () => ({
  fetchGuildInfoByUser: jest.fn(),
}));
jest.mock("../../src/lib/line", () => ({
  getGroupSummary: jest.fn(),
}));

const GuildModel = require("../../src/model/application/Guild");
const line = require("../../src/lib/line");
const GuildService = require("../../src/service/GuildService");

beforeEach(() => jest.clearAllMocks());

describe("getGuildListByUser", () => {
  it("adds my speak count, sorts by last speak and drops groups LINE cannot see", async () => {
    GuildModel.fetchGuildInfoByUser.mockResolvedValue([
      { groupId: "Cold", speakTimes: 3, lastSpeakDTM: "2026-01-01T00:00:00Z" },
      { groupId: "Cgone", speakTimes: 9, lastSpeakDTM: "2026-12-01T00:00:00Z" },
      { groupId: "Cnew", speakTimes: 120, lastSpeakDTM: "2026-12-10T00:00:00Z" },
      { groupId: "Cerr", speakTimes: 1, lastSpeakDTM: null },
    ]);
    line.getGroupSummary.mockImplementation(async groupId => {
      if (groupId === "Cgone") return { message: "Not found" };
      if (groupId === "Cerr") throw new Error("boom");
      return { groupId, groupName: groupId.slice(1), pictureUrl: null };
    });

    const list = await GuildService.getGuildListByUser("U1");

    expect(list.map(g => g.groupId)).toEqual(["Cnew", "Cold"]);
    expect(list[0]).toMatchObject({
      groupName: "new",
      speakTimes: 120,
      lastSpeakTS: new Date("2026-12-10T00:00:00Z").getTime(),
    });
  });
});
