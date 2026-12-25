import { mysql } from "../../src/util/mysql";
import * as lineUtil from "../../src/lib/line";
import { renderTemplate, getDisplayName } from "../../src/service/achievementNotifier";
import { notifyUnlocks } from "../../src/controller/application/unlockNotice";

jest.mock("../../src/lib/bot", () => {
  // One client for every call: the service takes it when it loads.
  const client = { getUserProfile: jest.fn() };
  return { getClient: () => client };
});
jest.mock("../../src/lib/line", () => ({
  getGroupMemberProfile: jest.fn(),
}));
jest.mock("../../src/util/Logger", () => ({
  DefaultLogger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() },
}));
jest.mock("../../src/util/mysql");

const { getUserProfile: getUserProfileMock } = jest
  .requireMock<{ getClient: () => { getUserProfile: jest.Mock } }>("../../src/lib/bot")
  .getClient();

describe("achievementNotifier", () => {
  describe("renderTemplate", () => {
    it("uses the with-reward default when notify_message is null and reward > 0", () => {
      const out = renderTemplate(
        { name: "夜貓子", icon: "🌙", reward_stones: 50, notify_message: null },
        "Alice"
      );
      expect(out).toBe("🎉 Alice 解鎖成就「🌙 夜貓子」！獲得 50 顆女神石");
    });

    it("uses the no-reward default when notify_message is null and reward is 0", () => {
      const out = renderTemplate(
        { name: "彩蛋", icon: "🥚", reward_stones: 0, notify_message: null },
        "Bob"
      );
      expect(out).toBe("🎉 Bob 解鎖成就「🥚 彩蛋」！");
    });

    it("substitutes placeholders in a custom notify_message", () => {
      const out = renderTemplate(
        {
          name: "測試",
          icon: "🧪",
          reward_stones: 10,
          notify_message: "{user} -> {name} ({icon}) +{reward}",
        },
        "Carol"
      );
      expect(out).toBe("Carol -> 測試 (🧪) +10");
    });

    it("replaces repeated placeholders globally", () => {
      const out = renderTemplate(
        {
          name: "重複",
          icon: "🔁",
          reward_stones: 1,
          notify_message: "{user} {user} {name} {name}",
        },
        "Dan"
      );
      expect(out).toBe("Dan Dan 重複 重複");
    });
  });

  describe("notifyUnlocks", () => {
    let context: { replyText: jest.Mock };

    beforeEach(() => {
      context = { replyText: jest.fn() };
      jest.mocked(mysql.raw).mockResolvedValue([[{ display_name: "Eve" }]]);
    });

    it("does nothing when no achievement opts in", async () => {
      await notifyUnlocks(context, "user1", [
        { notify_on_unlock: false, name: "X", icon: "X", reward_stones: 0, notify_message: null },
      ]);
      expect(context.replyText).not.toHaveBeenCalled();
    });

    it("skips user lookup when list is empty", async () => {
      await notifyUnlocks(context, "user1", []);
      expect(context.replyText).not.toHaveBeenCalled();
      expect(mysql.raw).not.toHaveBeenCalled();
    });

    it("replies once per opt-in achievement", async () => {
      await notifyUnlocks(context, "user1", [
        {
          notify_on_unlock: true,
          name: "A",
          icon: "🅰",
          reward_stones: 10,
          notify_message: null,
        },
        {
          notify_on_unlock: false,
          name: "B",
          icon: "🅱",
          reward_stones: 0,
          notify_message: null,
        },
        {
          notify_on_unlock: true,
          name: "C",
          icon: "🇨",
          reward_stones: 0,
          notify_message: null,
        },
      ]);
      expect(context.replyText).toHaveBeenCalledTimes(2);
      expect(context.replyText).toHaveBeenNthCalledWith(
        1,
        "🎉 Eve 解鎖成就「🅰 A」！獲得 10 顆女神石"
      );
      expect(context.replyText).toHaveBeenNthCalledWith(2, "🎉 Eve 解鎖成就「🇨 C」！");
    });

    it("uses fallback display name 玩家 when all lookups fail", async () => {
      jest.mocked(mysql.raw).mockResolvedValue([[]]);
      jest.mocked(lineUtil.getGroupMemberProfile).mockRejectedValue(new Error("no group"));
      getUserProfileMock.mockRejectedValue(new Error("not friends"));
      await notifyUnlocks(context, "missing-user", [
        {
          notify_on_unlock: true,
          name: "Z",
          icon: "🅉",
          reward_stones: 0,
          notify_message: null,
        },
      ]);
      expect(context.replyText).toHaveBeenCalledWith("🎉 玩家 解鎖成就「🅉 Z」！");
    });

    it("falls back to getUserProfile when DB row is missing", async () => {
      jest.mocked(mysql.raw).mockResolvedValue([[]]);
      getUserProfileMock.mockResolvedValue({ displayName: "直通阿明" });
      await notifyUnlocks(context, "U1", [
        {
          notify_on_unlock: true,
          name: "Z",
          icon: "🅉",
          reward_stones: 0,
          notify_message: null,
        },
      ]);
      expect(context.replyText).toHaveBeenCalledWith("🎉 直通阿明 解鎖成就「🅉 Z」！");
    });

    it("swallows internal errors so the middleware chain never breaks", async () => {
      jest.mocked(mysql.raw).mockImplementation(() => {
        throw new Error("db down");
      });
      jest.mocked(lineUtil.getGroupMemberProfile).mockRejectedValue(new Error("no group"));
      getUserProfileMock.mockRejectedValue(new Error("nope"));
      await expect(
        notifyUnlocks(context, "user1", [
          {
            notify_on_unlock: true,
            name: "A",
            icon: "🅰",
            reward_stones: 0,
            notify_message: null,
          },
        ])
      ).resolves.toBeUndefined();
    });
  });

  describe("getDisplayName fallback chain", () => {
    beforeEach(() => {
      jest.clearAllMocks();
    });

    it("DB hit short-circuits LINE API calls", async () => {
      jest.mocked(mysql.raw).mockResolvedValue([[{ display_name: "DB名" }]]);
      const name = await getDisplayName("U1", "G1");
      expect(name).toBe("DB名");
      expect(lineUtil.getGroupMemberProfile).not.toHaveBeenCalled();
      expect(getUserProfileMock).not.toHaveBeenCalled();
    });

    it("DB miss + groupId → getGroupMemberProfile", async () => {
      jest.mocked(mysql.raw).mockResolvedValue([[]]);
      jest.mocked(lineUtil.getGroupMemberProfile).mockResolvedValue({ displayName: "群組名" });
      const name = await getDisplayName("U1", "G1");
      expect(name).toBe("群組名");
      expect(lineUtil.getGroupMemberProfile).toHaveBeenCalledWith("G1", "U1");
      expect(getUserProfileMock).not.toHaveBeenCalled();
    });

    it("DB miss + no groupId → getUserProfile", async () => {
      jest.mocked(mysql.raw).mockResolvedValue([[]]);
      getUserProfileMock.mockResolvedValue({ displayName: "直通名" });
      const name = await getDisplayName("U1", undefined);
      expect(name).toBe("直通名");
      expect(lineUtil.getGroupMemberProfile).not.toHaveBeenCalled();
      expect(getUserProfileMock).toHaveBeenCalledWith("U1");
    });

    it("getGroupMemberProfile fails → getUserProfile", async () => {
      jest.mocked(mysql.raw).mockResolvedValue([[]]);
      jest.mocked(lineUtil.getGroupMemberProfile).mockRejectedValue(new Error("403"));
      getUserProfileMock.mockResolvedValue({ displayName: "救援名" });
      const name = await getDisplayName("U1", "G1");
      expect(name).toBe("救援名");
    });

    it("all fail → 玩家", async () => {
      jest.mocked(mysql.raw).mockRejectedValue(new Error("db"));
      jest.mocked(lineUtil.getGroupMemberProfile).mockRejectedValue(new Error("403"));
      getUserProfileMock.mockRejectedValue(new Error("404"));
      const name = await getDisplayName("U1", "G1");
      expect(name).toBe("玩家");
    });

    it("works without a group id argument", async () => {
      jest.mocked(mysql.raw).mockResolvedValue([[]]);
      getUserProfileMock.mockResolvedValue({ displayName: "無 ctx 名" });
      const name = await getDisplayName("U1");
      expect(name).toBe("無 ctx 名");
    });
  });
});
