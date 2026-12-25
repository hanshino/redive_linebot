import type { FlexBubble, FlexNode } from "../../../util/flexNode";
import { humanNumber } from "../../../util/humanNumber";
import { buildLinkPill, buildSubPanel, COLORS, type SubscriptionPanel } from "./_shared";

/** Today's raw XP against the tier limits; without the limits the bar is left out. */
interface DailyCap {
  dailyRaw?: number | undefined;
  tier1Upper?: number | undefined;
  tier2Upper?: number | undefined;
}

interface Hero extends DailyCap {
  displayName: string;
  pictureUrl: string;
  level: number;
  /** % to the next level, 0–100 */
  expRate: number;
  expCurrent: number;
  /** 0 at the level cap */
  expNext: number;
  /** Prestige status flags ("✨ 覺醒者", "⚔️ ★N 試煉中", …); empty entries are skipped. */
  flags?: readonly (string | null | undefined)[];
}

interface TodayQuests {
  gacha: boolean;
  janken: boolean;
  weeklyCompleted: number;
}

interface SigninCounts {
  streak: number;
  monthCount: number;
  daysInMonth: number;
  total: number;
}

interface SubscriptionBadge {
  text: string;
}

export interface ProfileCard extends Hero {
  today: TodayQuests;
  signin?: SigninCounts;
  /** 簽到月曆 LIFF 連結 */
  signinUri: string;
  xpHistoryUri: string;
  /** The user's only subscription card, shown inline. */
  subscriptionPanel: SubscriptionPanel | null;
  /** Shown instead of the panel when the cards have their own bubble. */
  subscriptionBadge: SubscriptionBadge | null;
}

const STAT_TONES = {
  done: { bg: COLORS.greenBg, fg: COLORS.green500, accent: COLORS.green500 },
  miss: { bg: COLORS.redBg, fg: COLORS.red500, accent: COLORS.red500 },
  progress: { bg: COLORS.cyanBg, fg: COLORS.cyan700, accent: COLORS.cyan600 },
};

interface Stat {
  fraction: string;
  icon: string;
  label: string;
  tone: keyof typeof STAT_TONES;
}

const NO_SIGNIN: SigninCounts = { streak: 0, monthCount: 0, daysInMonth: 0, total: 0 };

function buildDailyCap({
  dailyRaw = 0,
  tier1Upper = 0,
  tier2Upper = 0,
}: DailyCap): { head: FlexNode; bar: FlexNode } | null {
  if (tier1Upper === 0 || tier2Upper <= tier1Upper) return null;

  const raw = Math.max(0, Math.floor(dailyRaw));
  const fillPct = Math.max(0, Math.min(100, Math.round((raw / tier2Upper) * 100)));

  let zoneLabel: string;
  let valueText: string;
  if (raw < tier1Upper) {
    zoneLabel = "🟢 滿速";
    valueText = `${String(raw)} / ${String(tier1Upper)} · ${zoneLabel}`;
  } else if (raw < tier2Upper) {
    zoneLabel = "🟡 30%";
    valueText = `${String(raw)} / ${String(tier2Upper)} · ${zoneLabel}`;
  } else {
    zoneLabel = "🔴 3% 微量";
    valueText = `${String(raw)} · ${zoneLabel}`;
  }

  const head = {
    type: "box",
    layout: "horizontal",
    contents: [
      { type: "text", text: "今日經驗區段", size: "xs", color: COLORS.white, flex: 0 },
      {
        type: "text",
        text: valueText,
        size: "xs",
        color: COLORS.amber300,
        weight: "bold",
        align: "end",
      },
    ],
    margin: "sm",
  };

  const bar = {
    type: "box",
    layout: "horizontal",
    contents:
      fillPct > 0
        ? [
            {
              type: "box",
              layout: "vertical",
              contents: [],
              width: `${String(fillPct)}%`,
              backgroundColor: COLORS.amber400,
              cornerRadius: "md",
            },
          ]
        : [],
    backgroundColor: COLORS.whiteOverlay,
    height: "5px",
    cornerRadius: "md",
    margin: "xs",
  };

  return { head, bar };
}

function buildHero({
  displayName,
  pictureUrl,
  level,
  expRate,
  expCurrent,
  expNext,
  flags,
  dailyRaw,
  tier1Upper,
  tier2Upper,
}: Hero): FlexNode {
  const avatar = {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "image",
        url: pictureUrl,
        aspectMode: "cover",
        aspectRatio: "1:1",
        size: "full",
      },
    ],
    cornerRadius: "100px",
    width: "60px",
    height: "60px",
    borderWidth: "2px",
    borderColor: COLORS.white,
    flex: 0,
  };

  const levelPill = {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "text",
        text: `Lv.${String(level)}`,
        weight: "bold",
        size: "xs",
        color: COLORS.textDark,
        align: "center",
      },
    ],
    backgroundColor: COLORS.amber400,
    cornerRadius: "xl",
    paddingStart: "sm",
    paddingEnd: "sm",
    paddingTop: "2px",
    paddingBottom: "2px",
    flex: 0,
  };

  const nameRow = {
    type: "box",
    layout: "horizontal",
    contents: [
      {
        type: "text",
        text: displayName,
        weight: "bold",
        size: "md",
        color: COLORS.white,
        flex: 1,
        gravity: "center",
      },
      levelPill,
    ],
    spacing: "sm",
    alignItems: "center",
  };

  const flagsList = (flags ?? []).filter(flag => typeof flag === "string" && flag !== "");
  const flagRow =
    flagsList.length > 0
      ? {
          type: "text",
          text: flagsList.join(" · "),
          size: "xs",
          color: COLORS.amber300,
          weight: "bold",
          margin: "xs",
          wrap: true,
        }
      : null;

  const ident = {
    type: "box",
    layout: "vertical",
    contents: flagRow ? [nameRow, flagRow] : [nameRow],
    flex: 1,
  };

  const topRow = {
    type: "box",
    layout: "horizontal",
    contents: [avatar, ident],
    spacing: "md",
    alignItems: "center",
  };

  const isMax = expNext === 0 && level > 0;
  const expText = isMax ? "MAX" : `${humanNumber(expCurrent)} / ${humanNumber(expNext)}`;
  const clampedRate = isMax ? 100 : Math.max(0, Math.min(100, expRate));

  const expHead = {
    type: "box",
    layout: "horizontal",
    contents: [
      { type: "text", text: "EXP", size: "xs", color: COLORS.white, flex: 0 },
      {
        type: "text",
        text: expText,
        size: "xs",
        color: COLORS.amber300,
        weight: "bold",
        align: "end",
      },
    ],
    margin: "md",
  };

  const expBar = {
    type: "box",
    layout: "horizontal",
    contents: [
      {
        type: "box",
        layout: "vertical",
        contents: [],
        height: "7px",
        backgroundColor: COLORS.amber400,
        width: `${String(clampedRate)}%`,
        cornerRadius: "md",
      },
    ],
    backgroundColor: COLORS.whiteOverlay,
    height: "7px",
    cornerRadius: "md",
    margin: "xs",
  };

  const heroContents: FlexNode[] = [topRow, expHead, expBar];
  const dailyCap = buildDailyCap({ dailyRaw, tier1Upper, tier2Upper });
  if (dailyCap) heroContents.push(dailyCap.head, dailyCap.bar);

  return {
    type: "box",
    layout: "vertical",
    contents: heroContents,
    paddingAll: "lg",
    background: {
      type: "linearGradient",
      angle: "135deg",
      startColor: COLORS.cyan700,
      endColor: COLORS.cyan600,
    },
    backgroundColor: COLORS.cyan700,
  };
}

function buildSubBadge({ text }: SubscriptionBadge): FlexNode {
  return buildLinkPill({ label: `🎟 訂閱中 · ${text}`, margin: "none" });
}

function buildStat({ fraction, icon, label, tone }: Stat): FlexNode {
  const { bg, fg, accent } = STAT_TONES[tone];

  const leftBar = {
    type: "box",
    layout: "vertical",
    contents: [],
    width: "3px",
    backgroundColor: accent,
  };

  const content = {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "box",
        layout: "baseline",
        contents: [
          { type: "text", text: icon, size: "sm", color: fg, weight: "bold", flex: 0 },
          { type: "text", text: " ", size: "xs", flex: 0 },
          { type: "text", text: fraction, size: "sm", color: fg, weight: "bold", flex: 0 },
        ],
      },
      {
        type: "text",
        text: label,
        size: "xs",
        color: COLORS.textMuted,
        align: "center",
        margin: "xs",
      },
    ],
    backgroundColor: bg,
    paddingAll: "sm",
    flex: 1,
    alignItems: "center",
  };

  return {
    type: "box",
    layout: "horizontal",
    contents: [leftBar, content],
    cornerRadius: "md",
    flex: 1,
  };
}

function buildStatsRow({ gacha, janken, weeklyCompleted }: TodayQuests): FlexNode {
  return {
    type: "box",
    layout: "horizontal",
    contents: [
      buildStat({
        fraction: `${gacha ? "1" : "0"}/1`,
        icon: gacha ? "✓" : "!",
        label: "今日轉蛋",
        tone: gacha ? "done" : "miss",
      }),
      buildStat({
        fraction: `${janken ? "1" : "0"}/1`,
        icon: janken ? "✓" : "!",
        label: "今日猜拳",
        tone: janken ? "done" : "miss",
      }),
      buildStat({
        fraction: `${String(Math.min(weeklyCompleted, 7))}/7`,
        icon: "⋯",
        label: "週任務",
        tone: "progress",
      }),
    ],
    spacing: "sm",
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
  };
}

function buildStreak({ streak, monthCount, daysInMonth, total }: SigninCounts): FlexNode {
  const streakRow = {
    type: "box",
    layout: "horizontal",
    contents: [
      {
        type: "text",
        text: "🔥 連續簽到",
        size: "xs",
        color: COLORS.textMuted,
        flex: 1,
        gravity: "center",
      },
      {
        type: "text",
        contents: [
          {
            type: "span",
            text: String(streak),
            weight: "bold",
            color: COLORS.amber500,
            size: "md",
          },
          { type: "span", text: " 天", color: COLORS.textMuted, size: "xs" },
        ],
        align: "end",
        flex: 0,
      },
    ],
    alignItems: "center",
  };

  const detailRow = {
    type: "box",
    layout: "horizontal",
    contents: [
      {
        type: "text",
        text: `本月 ${String(monthCount)}/${String(daysInMonth)} 天`,
        size: "xs",
        color: COLORS.textMuted,
        flex: 1,
      },
      {
        type: "text",
        text: `累積 ${String(total)} 天`,
        size: "xs",
        color: COLORS.textMuted,
        align: "end",
        flex: 0,
      },
    ],
    margin: "xs",
  };

  return {
    type: "box",
    layout: "vertical",
    contents: [streakRow, detailRow],
    backgroundColor: COLORS.amberBg,
    cornerRadius: "md",
    paddingStart: "md",
    paddingEnd: "md",
    paddingTop: "sm",
    paddingBottom: "sm",
    margin: "md",
  };
}

export function build({
  today,
  signin,
  signinUri,
  subscriptionPanel,
  subscriptionBadge,
  xpHistoryUri,
  ...hero
}: ProfileCard): FlexBubble {
  const bodyContents = [buildHero(hero)];

  if (subscriptionPanel) {
    bodyContents.push(buildSubPanel(subscriptionPanel));
  } else if (subscriptionBadge) {
    bodyContents.push({
      type: "box",
      layout: "vertical",
      contents: [buildSubBadge(subscriptionBadge)],
      paddingStart: "lg",
      paddingEnd: "lg",
      paddingTop: "md",
    });
  }

  bodyContents.push(buildStatsRow(today));
  bodyContents.push({
    type: "box",
    layout: "vertical",
    contents: [buildStreak(signin ?? NO_SIGNIN)],
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingBottom: "md",
  });
  bodyContents.push({
    type: "box",
    layout: "vertical",
    contents: [
      buildLinkPill({
        label: "🗓 查看簽到月曆",
        size: "xs",
        cornerRadius: "md",
        alignItems: "center",
        action: { type: "uri", label: "查看簽到月曆", uri: signinUri },
      }),
      buildLinkPill({
        label: "📈 查看經驗歷程",
        size: "xs",
        cornerRadius: "md",
        alignItems: "center",
        margin: "sm",
        action: { type: "uri", label: "查看經驗歷程", uri: xpHistoryUri },
      }),
    ],
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingBottom: "lg",
  });

  return {
    type: "bubble",
    size: "mega",
    body: {
      type: "box",
      layout: "vertical",
      contents: bodyContents,
      spacing: "none",
      paddingAll: "none",
    },
  };
}
