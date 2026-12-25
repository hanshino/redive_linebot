import type { Request, Response } from "express";
import * as LineModelModule from "../../../model/group/GroupSpeakRecord";
import type { MemberSpeakRecord } from "../../../model/group/GroupSpeakRecord";
import * as lineModule from "../../../lib/line";
import * as GroupRecord from "../GroupRecordHandler";
import { partial } from "../../../../__tests__/helpers/partial";

jest.mock("../../../model/group/GroupSpeakRecord", () => ({
  getGroupSpeakRank: jest.fn(),
}));
jest.mock("../../../lib/line", () => ({
  getGroupMemberProfile: jest.fn(),
}));

const LineModel = jest.mocked(LineModelModule);
const line = jest.mocked(lineModule);

const groupId = "C" + "a".repeat(32);

function mockRes() {
  return Object.assign(partial<Response>({}), {
    json: jest.fn().mockReturnThis(),
  });
}

beforeEach(() => jest.clearAllMocks());

describe("getRankDatas", () => {
  it("adds rank, name and picture through the cached profile lookup", async () => {
    LineModel.getGroupSpeakRank.mockResolvedValue(
      partial<MemberSpeakRecord[]>([
        {
          userId: "U1",
          status: 1,
          speakTimes: 30,
          joinedTS: new Date("2026-01-02T00:00:00Z"),
          lastSpeakTS: new Date("2026-12-01T00:00:00Z"),
          leftTS: null,
        },
        {
          userId: "U2",
          status: 0,
          speakTimes: 5,
          joinedTS: new Date("2025-05-05T00:00:00Z"),
          lastSpeakTS: new Date("2025-06-01T00:00:00Z"),
          leftTS: new Date("2025-07-01T00:00:00Z"),
        },
      ])
    );
    line.getGroupMemberProfile.mockImplementation((_g, userId) =>
      userId === "U1"
        ? Promise.resolve({ displayName: "布丁", pictureUrl: "https://img/1.png" })
        : Promise.reject(new Error("left"))
    );

    const res = mockRes();
    await GroupRecord.getRankDatas(partial<Request>({ params: { groupId } }), res);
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
