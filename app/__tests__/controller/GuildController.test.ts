import * as GuildModelModule from "../../src/model/application/Guild";
import type { GuildMembership } from "../../src/model/application/Guild";
import * as lineModule from "../../src/lib/line";
import * as GuildService from "../../src/service/GuildService";
import { partial } from "../helpers/partial";

jest.mock("../../src/model/application/Guild", () => ({
  fetchGuildInfoByUser: jest.fn(),
}));
jest.mock("../../src/lib/line", () => ({
  getGroupSummary: jest.fn(),
}));

const GuildModel = jest.mocked(GuildModelModule);
const line = jest.mocked(lineModule);

beforeEach(() => jest.clearAllMocks());

describe("getGuildListByUser", () => {
  it("adds my speak count, sorts by last speak and drops groups LINE cannot see", async () => {
    GuildModel.fetchGuildInfoByUser.mockResolvedValue(
      partial<GuildMembership[]>([
        { groupId: "Cold", speakTimes: 3, lastSpeakDTM: new Date("2026-01-01T00:00:00Z") },
        { groupId: "Cgone", speakTimes: 9, lastSpeakDTM: new Date("2026-12-01T00:00:00Z") },
        { groupId: "Cnew", speakTimes: 120, lastSpeakDTM: new Date("2026-12-10T00:00:00Z") },
        { groupId: "Cerr", speakTimes: 1, lastSpeakDTM: null },
      ])
    );
    line.getGroupSummary.mockImplementation(groupId => {
      if (groupId === "Cgone") return Promise.resolve({ message: "Not found" });
      if (groupId === "Cerr") return Promise.reject(new Error("boom"));
      return Promise.resolve({ groupId, groupName: groupId.slice(1), pictureUrl: null });
    });

    const list = await GuildService.getGuildListByUser("U1");

    expect(list.map(g => g["groupId"])).toEqual(["Cnew", "Cold"]);
    expect(list[0]).toMatchObject({
      groupName: "new",
      speakTimes: 120,
      lastSpeakTS: new Date("2026-12-10T00:00:00Z").getTime(),
    });
  });
});
