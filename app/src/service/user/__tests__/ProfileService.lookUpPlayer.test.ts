import * as lineUtil from "../../../lib/line";
import * as UserModel from "../../../model/user/User";
import { lookUpPlayer } from "../ProfileService";

jest.mock("../../../lib/bot", () => {
  const client = { getUserProfile: jest.fn() };
  return { getClient: () => client };
});
jest.mock("../../../lib/line", () => ({ getGroupMemberProfile: jest.fn() }));
jest.mock("../../../model/user/User", () => ({ getProfile: jest.fn() }));

const { getUserProfile } = jest
  .requireMock<{ getClient: () => { getUserProfile: jest.Mock } }>("../../../lib/bot")
  .getClient();
const getProfile = jest.mocked(UserModel.getProfile);
const getGroupMemberProfile = jest.mocked(lineUtil.getGroupMemberProfile);

beforeEach(() => {
  getProfile.mockReset().mockResolvedValue(null);
  getGroupMemberProfile.mockReset().mockRejectedValue(new Error("403"));
  getUserProfile.mockReset().mockRejectedValue(new Error("404"));
});

it("takes the stored profile without asking LINE", async () => {
  getProfile.mockResolvedValue({ displayName: "DB名", pictureUrl: "https://example.com/a.png" });

  await expect(lookUpPlayer("U1", "G1")).resolves.toEqual({
    displayName: "DB名",
    pictureUrl: "https://example.com/a.png",
  });
  expect(getGroupMemberProfile).not.toHaveBeenCalled();
  expect(getUserProfile).not.toHaveBeenCalled();
});

it("asks LINE for the group member when there is no stored profile", async () => {
  getGroupMemberProfile.mockResolvedValue({ displayName: "群組名" });

  await expect(lookUpPlayer("U1", "G1")).resolves.toEqual({
    displayName: "群組名",
    pictureUrl: null,
  });
  expect(getGroupMemberProfile).toHaveBeenCalledWith("G1", "U1");
  expect(getUserProfile).not.toHaveBeenCalled();
});

it.each([undefined, null, ""])("asks LINE by id when the group is %p", async groupId => {
  getUserProfile.mockResolvedValue({ displayName: "直通名" });

  expect((await lookUpPlayer("U1", groupId)).displayName).toBe("直通名");
  expect(getGroupMemberProfile).not.toHaveBeenCalled();
});

it("moves on when a lookup fails", async () => {
  getProfile.mockRejectedValue(new Error("db"));
  getUserProfile.mockResolvedValue({ displayName: "救援名" });

  expect((await lookUpPlayer("U1", "G1")).displayName).toBe("救援名");
});

it("answers 玩家 when nobody knows the player", async () => {
  await expect(lookUpPlayer("U1", "G1")).resolves.toEqual({
    displayName: "玩家",
    pictureUrl: null,
  });
});

it("does not wait for a LINE that never answers", async () => {
  jest.useFakeTimers();
  try {
    const never = new Promise<never>(() => undefined);
    getGroupMemberProfile.mockReturnValue(never);
    getUserProfile.mockReturnValue(never);

    const player = lookUpPlayer("U1", "G1");
    await jest.advanceTimersByTimeAsync(4000);
    expect((await player).displayName).toBe("玩家");
  } finally {
    jest.useRealTimers();
  }
});
