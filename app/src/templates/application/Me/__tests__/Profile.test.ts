import * as Profile from "../Profile";
import { stub } from "../../../../../__tests__/helpers/partial";
import type { FlexNode } from "../../../common";

const baseInput: Profile.ProfileCard = {
  displayName: "Tester",
  pictureUrl: "https://example.com/avatar.png",
  level: 42,
  expRate: 60,
  expCurrent: 1200,
  expNext: 2000,
  today: { gacha: false, janken: false, weeklyCompleted: 0 },
  signin: { streak: 7, monthCount: 5, daysInMonth: 31, total: 42 },
  signinUri: "https://liff.line.me/test-liff-id/signin",
  subscriptionPanel: null,
  subscriptionBadge: null,
  xpHistoryUri: "https://liff.line.me/test-liff-id/xp-history",
};

interface UriAction {
  type: string;
  label: string;
  uri: string;
}

function findNode<T>(node: unknown, predicate: (node: FlexNode) => T | null): T | null {
  if (typeof node !== "object" || node === null) return null;
  if (!Array.isArray(node)) {
    const hit = predicate(node as FlexNode);
    if (hit !== null) return hit;
  }
  for (const child of Object.values(node)) {
    const found = findNode(child, predicate);
    if (found !== null) return found;
  }
  return null;
}

const findText = (root: unknown, pred: (text: string) => boolean): string | null =>
  findNode(root, n => {
    const { text } = n;
    return n.type === "text" && typeof text === "string" && pred(text) ? text : null;
  });

/** The first action with this label. */
const findAction = (root: unknown, label: string): UriAction | null =>
  findNode(root, n => {
    const action = n["action"] as UriAction | undefined;
    return action?.label === label ? action : null;
  });

describe("Me/Profile.build", () => {
  it("renders Lv pill without legacy range/rank text", () => {
    const bubble = Profile.build(baseInput);
    const pillText = findText(bubble, t => t.startsWith("Lv."));
    expect(pillText).toBe("Lv.42");
    // legacy "Rank #N" row must be gone
    const rankRow = findText(bubble, t => t.startsWith("Rank #"));
    expect(rankRow).toBeNull();
  });

  it("omits flag row when flags is empty / undefined", () => {
    const bubble = Profile.build({ ...baseInput, flags: [] });
    const flagRow = findText(bubble, t => /蜜月|試煉|覺醒|轉生/.test(t));
    expect(flagRow).toBeNull();
  });

  it("renders 蜜月 flag when fresh user", () => {
    const bubble = Profile.build({ ...baseInput, flags: ["🌱 蜜月 +20% XP"] });
    const flagRow = findText(bubble, t => t.includes("蜜月"));
    expect(flagRow).toBe("🌱 蜜月 +20% XP");
  });

  it("joins multiple flags with middle dot", () => {
    const bubble = Profile.build({
      ...baseInput,
      flags: ["⚔️ ★4 試煉中", "★★★ 轉生 3 次"],
    });
    const flagRow = findText(bubble, t => t.includes("試煉") || t.includes("轉生"));
    expect(flagRow).toBe("⚔️ ★4 試煉中 · ★★★ 轉生 3 次");
  });

  it("renders 覺醒者 flag without trial when awakened", () => {
    const bubble = Profile.build({ ...baseInput, level: 100, flags: ["✨ 覺醒者"] });
    const flagRow = findText(bubble, t => t.includes("覺醒"));
    expect(flagRow).toBe("✨ 覺醒者");
  });

  it("filters out falsy flag entries", () => {
    const bubble = Profile.build({
      ...baseInput,
      flags: ["★ 轉生 1 次", null, undefined, ""],
    });
    const flagRow = findText(bubble, t => t.includes("轉生"));
    expect(flagRow).toBe("★ 轉生 1 次");
  });

  it("renders 經驗歷程 CTA as a uri action pointing at the LIFF URL", () => {
    const bubble = Profile.build(baseInput);
    const action = findAction(bubble, "查看經驗歷程");
    expect(action).toEqual({
      type: "uri",
      label: "查看經驗歷程",
      uri: baseInput.xpHistoryUri,
    });
  });

  describe("signin panel", () => {
    it("renders the streak from SigninService summary", () => {
      const bubble = Profile.build(baseInput);
      const spans = findNode(bubble, n => {
        const contents = n["contents"] as FlexNode[] | undefined;
        return n.type === "text" && contents?.some(s => s["text"] === " 天") === true
          ? contents
          : null;
      });
      expect(spans?.[0]?.["text"]).toBe("7");
    });

    it("renders month progress and lifetime total", () => {
      const bubble = Profile.build(baseInput);
      expect(findText(bubble, t => t.startsWith("本月"))).toBe("本月 5/31 天");
      expect(findText(bubble, t => t.startsWith("累積"))).toBe("累積 42 天");
    });

    it("falls back to zeros when the summary is missing", () => {
      const bubble = Profile.build(stub({ ...baseInput, signin: undefined }));
      expect(findText(bubble, t => t.startsWith("本月"))).toBe("本月 0/0 天");
      expect(findText(bubble, t => t.startsWith("累積"))).toBe("累積 0 天");
    });

    it("renders 簽到月曆 CTA as a uri action pointing at the LIFF URL", () => {
      const bubble = Profile.build(baseInput);
      const action = findAction(bubble, "查看簽到月曆");
      expect(action).toEqual({
        type: "uri",
        label: "查看簽到月曆",
        uri: baseInput.signinUri,
      });
    });

    it("keeps the XP history CTA alongside the new signin CTA", () => {
      const bubble = Profile.build(baseInput);
      const xp = findAction(bubble, "查看經驗歷程");
      expect(xp?.uri).toBe(baseInput.xpHistoryUri);
    });
  });

  describe("daily cap bar", () => {
    it("omits the daily-cap bar when caps are missing", () => {
      const bubble = Profile.build(baseInput);
      const capText = findText(bubble, t => t.includes("今日經驗區段"));
      expect(capText).toBeNull();
    });

    it("renders 滿速 zone when daily raw is below tier1", () => {
      const bubble = Profile.build({
        ...baseInput,
        dailyRaw: 250,
        tier1Upper: 400,
        tier2Upper: 1000,
      });
      const labelText = findText(bubble, t => t.startsWith("今日經驗"));
      expect(labelText).toBe("今日經驗區段");
      const valueText = findText(bubble, t => /^\d+\s*\/\s*\d+/.test(t));
      expect(valueText).toBe("250 / 400 · 🟢 滿速");
    });

    it("renders 30% zone when daily raw is between tier1 and tier2", () => {
      const bubble = Profile.build({
        ...baseInput,
        dailyRaw: 700,
        tier1Upper: 400,
        tier2Upper: 1000,
      });
      const valueText = findText(bubble, t => /^\d+\s*\/\s*\d+/.test(t));
      expect(valueText).toBe("700 / 1000 · 🟡 30%");
    });

    it("renders 3% 微量 zone without misleading divisor when daily raw exceeds tier2", () => {
      const bubble = Profile.build({
        ...baseInput,
        dailyRaw: 1500,
        tier1Upper: 400,
        tier2Upper: 1000,
      });
      const valueText = findText(bubble, t => t.includes("微量"));
      expect(valueText).toBe("1500 · 🔴 3% 微量");
    });

    it("uses expanded caps when blessings widen the tiers", () => {
      const bubble = Profile.build({
        ...baseInput,
        dailyRaw: 500,
        tier1Upper: 600, // blessing 4
        tier2Upper: 1200, // blessing 5
      });
      const valueText = findText(bubble, t => /^\d+\s*\/\s*\d+/.test(t));
      expect(valueText).toBe("500 / 600 · 🟢 滿速");
    });
  });
});
