jest.mock("../../src/model/platform/line", () => ({
  getGroupSpeakRank: jest.fn(),
}));
jest.mock("../../src/util/line", () => ({
  getGroupMemberProfile: jest.fn(),
}));

const LineModel = require("../../src/model/platform/line");
const line = require("../../src/util/line");
const GroupRecord = require("../../src/controller/application/GroupRecord");

const groupId = "C" + "a".repeat(32);

function mockRes() {
  const res = {};
  res.json = jest.fn(() => res);
  return res;
}

beforeEach(() => jest.clearAllMocks());

describe("getRankDatas", () => {
  it("adds rank, name and picture through the cached profile lookup", async () => {
    LineModel.getGroupSpeakRank.mockResolvedValue([
      {
        userId: "U1",
        status: 1,
        speakTimes: 30,
        joinedTS: "2026-01-02T00:00:00Z",
        lastSpeakTS: "2026-12-01T00:00:00Z",
        leftTS: null,
      },
      {
        userId: "U2",
        status: 0,
        speakTimes: 5,
        joinedTS: "2025-05-05T00:00:00Z",
        lastSpeakTS: "2025-06-01T00:00:00Z",
        leftTS: "2025-07-01T00:00:00Z",
      },
    ]);
    line.getGroupMemberProfile.mockImplementation(async (_g, userId) =>
      userId === "U1"
        ? { displayName: "布丁", pictureUrl: "https://img/1.png" }
        : Promise.reject(new Error("left"))
    );

    const res = mockRes();
    await GroupRecord.getRankDatas({ params: { groupId } }, res);
    const rows = res.json.mock.calls[0][0];

    expect(line.getGroupMemberProfile).toHaveBeenCalledWith(groupId, "U1");
    expect(rows[0]).toMatchObject({
      rank: 1,
      displayName: "布丁",
      pictureUrl: "https://img/1.png",
      joinedTS: new Date("2026-01-02T00:00:00Z").getTime(),
      lastSpeakTS: new Date("2026-12-01T00:00:00Z").getTime(),
    });
    expect(rows[1]).toMatchObject({
      rank: 2,
      displayName: "路人甲",
      pictureUrl: null,
      leftTS: new Date("2025-07-01T00:00:00Z").getTime(),
    });
  });
});
