import { getLiffUri, type FlexBubble, type FlexNode } from "../common";
import { FEATURE, RARITY, SURFACE } from "../common/theme";

interface AchievementItem {
  icon: string;
  name: string;
}

interface RecentUnlock extends AchievementItem {
  rarity: number;
  unlocked_at: Date;
}

interface NearCompletion extends AchievementItem {
  current_value: number;
  target_value: number;
}

interface TitleItem extends AchievementItem {
  rarity: number;
}

export interface AchievementSummary {
  total: number;
  unlocked: number;
  percentage: number;
  recentUnlocks: readonly RecentUnlock[];
  nearCompletion: readonly NearCompletion[];
  displayName?: string | undefined;
}

interface RarityStyle {
  main: string;
  bg: string;
  label: string;
}

const ACCENT = FEATURE.achievement;

const COMMON: RarityStyle = { ...RARITY.common, label: "普通" };
const RARITY_CONFIG: readonly RarityStyle[] = [
  COMMON,
  { ...RARITY.rare, label: "稀有" },
  { ...RARITY.epic, label: "史詩" },
  { ...RARITY.legendary, label: "傳說" },
];

export function generateSummaryFlex({
  total,
  unlocked,
  percentage,
  recentUnlocks,
  nearCompletion,
  displayName,
}: AchievementSummary): FlexBubble {
  const contents: FlexNode[] = [
    generateHeaderSection(unlocked, total, percentage),
    { type: "separator", margin: "lg" },
  ];

  if (recentUnlocks.length > 0) {
    contents.push(generateRecentSection(recentUnlocks));
    contents.push({ type: "separator", margin: "lg" });
  }

  if (nearCompletion.length > 0) {
    contents.push(generateNearCompletionSection(nearCompletion));
    contents.push({ type: "separator", margin: "lg" });
  }

  return {
    type: "bubble",
    size: "mega",
    header: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "text",
          text:
            displayName === undefined || displayName === "" ? "成就系統" : `${displayName} 的成就`,
          weight: "bold",
          size: "xl",
          color: ACCENT.contrast,
          wrap: true,
        },
      ],
      backgroundColor: ACCENT.main,
      paddingAll: "lg",
    },
    body: {
      type: "box",
      layout: "vertical",
      contents,
      spacing: "lg",
      paddingAll: "lg",
    },
    footer: {
      type: "box",
      layout: "vertical",
      contents: [
        {
          type: "button",
          action: {
            type: "uri",
            label: "查看所有成就 →",
            uri: getLiffUri("full", "/achievements"),
          },
          style: "primary",
          color: ACCENT.main,
        },
      ],
    },
  };
}

function generateHeaderSection(unlocked: number, total: number, percentage: number): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "text",
        text: `${String(unlocked)} / ${String(total)}`,
        size: "xxl",
        weight: "bold",
        align: "center",
      },
      {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "box",
            layout: "vertical",
            contents: [{ type: "filler" }],
            width: `${String(percentage)}%`,
            backgroundColor: ACCENT.main,
            height: "6px",
            cornerRadius: "3px",
          },
        ],
        backgroundColor: SURFACE.bgMuted,
        height: "6px",
        cornerRadius: "3px",
        margin: "md",
      },
      {
        type: "text",
        text: `${String(percentage)}% 完成`,
        size: "xs",
        color: SURFACE.textMuted,
        align: "center",
        margin: "sm",
      },
    ],
  };
}

function generateRecentSection(recentUnlocks: readonly RecentUnlock[]): FlexNode {
  const items = recentUnlocks.map(achievement => {
    const rarity = RARITY_CONFIG[achievement.rarity] ?? COMMON;
    const timeAgo = getTimeAgo(achievement.unlocked_at);

    return {
      type: "box",
      layout: "horizontal",
      contents: [
        { type: "text", text: achievement.icon, flex: 1, align: "center", gravity: "center" },
        {
          type: "box",
          layout: "vertical",
          flex: 6,
          contents: [
            { type: "text", text: achievement.name, size: "sm", weight: "bold" },
            { type: "text", text: timeAgo, size: "xs", color: SURFACE.textMuted },
          ],
        },
        {
          type: "text",
          text: `★ ${rarity.label}`,
          size: "xs",
          color: rarity.main,
          flex: 2,
          align: "end",
          gravity: "center",
        },
      ],
      spacing: "sm",
    };
  });

  return {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "text",
        text: "最近解鎖",
        size: "xs",
        color: SURFACE.textMuted,
        weight: "bold",
        margin: "md",
      },
      ...items,
    ],
    spacing: "md",
  };
}

function generateNearCompletionSection(nearCompletion: readonly NearCompletion[]): FlexNode {
  const items = nearCompletion.map(achievement => {
    const pct = Math.min(
      Math.round((achievement.current_value / achievement.target_value) * 100),
      99
    );

    return {
      type: "box",
      layout: "horizontal",
      contents: [
        { type: "text", text: achievement.icon, flex: 1, align: "center", gravity: "center" },
        {
          type: "box",
          layout: "vertical",
          flex: 7,
          contents: [
            { type: "text", text: achievement.name, size: "sm" },
            {
              type: "box",
              layout: "vertical",
              contents: [
                {
                  type: "box",
                  layout: "vertical",
                  contents: [{ type: "filler" }],
                  width: `${String(pct)}%`,
                  backgroundColor: ACCENT.light,
                  height: "4px",
                  cornerRadius: "2px",
                },
              ],
              backgroundColor: SURFACE.bgMuted,
              height: "4px",
              cornerRadius: "2px",
              margin: "sm",
            },
          ],
        },
        {
          type: "text",
          text: `${String(pct)}%`,
          size: "xs",
          color: SURFACE.textMuted,
          flex: 1,
          align: "end",
          gravity: "center",
        },
      ],
      spacing: "sm",
    };
  });

  return {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "text",
        text: "即將達成",
        size: "xs",
        color: SURFACE.textMuted,
        weight: "bold",
        margin: "md",
      },
      ...items,
    ],
    spacing: "md",
  };
}

export function generateTitlesFlex(titles: readonly TitleItem[]): FlexBubble {
  const rows = titles.map(title => {
    const rarity = RARITY_CONFIG[title.rarity] ?? COMMON;
    return {
      type: "box",
      layout: "horizontal",
      contents: [
        { type: "text", text: title.icon, flex: 1, align: "center", gravity: "center" },
        { type: "text", text: title.name, size: "sm", flex: 5, gravity: "center" },
        {
          type: "text",
          text: rarity.label,
          size: "xs",
          color: rarity.main,
          flex: 2,
          align: "end",
          gravity: "center",
        },
      ],
      backgroundColor: rarity.bg,
      paddingAll: "sm",
      cornerRadius: "md",
    };
  });

  return {
    type: "bubble",
    header: {
      type: "box",
      layout: "vertical",
      contents: [
        { type: "text", text: "我的稱號", weight: "bold", size: "lg", color: ACCENT.contrast },
      ],
      backgroundColor: ACCENT.main,
      paddingAll: "lg",
    },
    body: {
      type: "box",
      layout: "vertical",
      contents: rows,
      spacing: "sm",
      paddingAll: "lg",
    },
  };
}

export function generateNoDataText(): string {
  return "還沒有任何成就，快去探索各種功能吧！";
}

export function generateNoTitlesText(): string {
  return "目前沒有持有任何稱號";
}

function getTimeAgo(date: Date): string {
  const diff = Date.now() - new Date(date).getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days === 0) return "今天";
  if (days === 1) return "昨天";
  if (days < 7) return `${String(days)} 天前`;
  if (days < 30) return `${String(Math.floor(days / 7))} 週前`;
  return `${String(Math.floor(days / 30))} 月前`;
}
