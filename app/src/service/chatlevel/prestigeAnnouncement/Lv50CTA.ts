import type { FlexBubble, FlexNode } from "../../../util/flexNode";
import { PALETTE, PRESTIGE, SURFACE, TINT } from "../../../util/flexTheme";
import {
  type AnnouncedPlayer,
  type FlexAnnouncement,
  PRESTIGE_GOLD,
  PRESTIGE_LILAC,
  PRESTIGE_PURPLE,
  avatarBubble,
  levelBadge,
  playerName,
} from "./_shared";

export interface Lv50CTAInput extends AnnouncedPlayer {
  /** Current level (display only, normally 50). */
  level: number;
  /** Drives the honeymoon chip. */
  prestigeCount: number;
  /** Prestige page LIFF URL. */
  liffUri: string;
}

interface HeroInput extends Pick<Lv50CTAInput, "pictureUrl" | "level" | "liffUri"> {
  displayName: string;
}

interface TrialChip {
  star: number;
  name: string;
  desc: string;
  fg: string;
  starColor: string;
  descColor: string;
  bg: string;
  borderColor: string;
}

function buildHeroBubble({ displayName, pictureUrl, level, liffUri }: HeroInput): FlexBubble {
  return {
    type: "bubble",
    hero: {
      type: "box",
      layout: "vertical",
      backgroundColor: PRESTIGE_PURPLE,
      paddingAll: "20px",
      paddingTop: "14px",
      paddingBottom: "16px",
      spacing: "sm",
      contents: [
        {
          type: "box",
          layout: "baseline",
          spacing: "xs",
          contents: [
            { type: "text", text: "🎉", size: "xs", flex: 0 },
            {
              type: "text",
              text: `恭喜 ${displayName} 達成 Lv.${String(level)}`,
              color: PRESTIGE_GOLD,
              size: "xs",
              weight: "bold",
            },
          ],
        },
        {
          type: "text",
          text: "✨ 轉生系統解放",
          color: PRESTIGE_GOLD,
          size: "xl",
          weight: "bold",
          margin: "xs",
        },
        {
          type: "text",
          text: `${displayName}，你的試煉之路已開啟`,
          color: PRESTIGE_LILAC,
          size: "xs",
        },
        {
          type: "box",
          layout: "horizontal",
          spacing: "sm",
          margin: "md",
          alignItems: "center",
          contents: [
            avatarBubble(pictureUrl),
            {
              type: "text",
              text: displayName,
              color: PALETTE.white,
              size: "sm",
              weight: "bold",
              flex: 0,
              gravity: "center",
            },
            levelBadge(`Lv.${String(level)}`),
          ],
        },
      ],
    },
    body: {
      type: "box",
      layout: "vertical",
      spacing: "md",
      paddingAll: "20px",
      contents: [
        {
          type: "text",
          text: "什麼是轉生？",
          color: PRESTIGE_PURPLE,
          size: "md",
          weight: "bold",
        },
        {
          type: "text",
          text: "Lv.100 達標後可挑戰試煉並選擇祝福，完成後等級歸零、獲得永久強化。",
          color: SURFACE.textMuted,
          size: "sm",
          wrap: true,
        },
        {
          type: "text",
          text: "累計 5 次轉生 → ✨ 覺醒者（最終態，封頂）。",
          color: SURFACE.textMuted,
          size: "sm",
          wrap: true,
        },
        {
          type: "separator",
          color: PRESTIGE.lilacSoft,
          margin: "md",
        },
        {
          type: "text",
          text: "下一張 → 五項試煉介紹",
          color: SURFACE.textMuted,
          size: "xs",
          align: "center",
          margin: "sm",
        },
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      paddingAll: "16px",
      paddingTop: "8px",
      contents: [
        {
          type: "button",
          style: "primary",
          color: PRESTIGE_GOLD,
          height: "sm",
          action: {
            type: "uri",
            label: "前往挑戰試煉",
            uri: liffUri,
          },
        },
      ],
    },
    styles: {
      footer: {
        backgroundColor: PALETTE.white,
      },
    },
  };
}

function trialChip({
  star,
  name,
  desc,
  fg,
  starColor,
  descColor,
  bg,
  borderColor,
}: TrialChip): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    backgroundColor: bg,
    cornerRadius: "8px",
    paddingAll: "10px",
    borderWidth: "1px",
    borderColor,
    contents: [
      {
        type: "box",
        layout: "baseline",
        spacing: "sm",
        contents: [
          {
            type: "text",
            text: `★${String(star)}`,
            color: starColor,
            size: "sm",
            weight: "bold",
            flex: 0,
          },
          { type: "text", text: name, color: fg, size: "sm", weight: "bold", flex: 0 },
          { type: "text", text: desc, color: descColor, size: "xs" },
        ],
      },
    ],
  };
}

function buildTrialsBubble({ showHoneymoon }: { showHoneymoon: boolean }): FlexBubble {
  const chips = [
    trialChip({
      star: 1,
      name: "啟程",
      desc: "暖身，無限制",
      fg: SURFACE.text,
      starColor: TINT.slate.main,
      descColor: TINT.slate.desc,
      bg: TINT.slate.bg,
      borderColor: TINT.slate.border,
    }),
    trialChip({
      star: 2,
      name: "刻苦",
      desc: "XP ×0.7，永久 +10%",
      fg: SURFACE.text,
      starColor: TINT.blue.main,
      descColor: TINT.blue.desc,
      bg: TINT.blue.bg,
      borderColor: TINT.blue.border,
    }),
    trialChip({
      star: 3,
      name: "律動",
      desc: "冷卻 ×1.33，中段 tier ↑",
      fg: SURFACE.text,
      starColor: TINT.green.main,
      descColor: TINT.green.desc,
      bg: TINT.green.bg,
      borderColor: TINT.green.border,
    }),
    trialChip({
      star: 4,
      name: "孤鳴",
      desc: "群組加成失效，通過後翻倍",
      fg: SURFACE.text,
      starColor: TINT.purple.main,
      descColor: TINT.purple.desc,
      bg: TINT.purple.bg,
      borderColor: TINT.purple.border,
    }),
    trialChip({
      star: 5,
      name: "覺悟",
      desc: "XP ×0.5，+15% + 覺醒",
      fg: SURFACE.text,
      starColor: TINT.amber.main,
      descColor: TINT.amber.desc,
      bg: TINT.amber.bg,
      borderColor: TINT.amber.border,
    }),
  ];

  const bodyContents: FlexNode[] = [
    ...chips,
    {
      type: "text",
      text: "自由選順序 · 60 天為期 · 期間 XP 同時計入等級與試煉進度",
      color: SURFACE.textMuted,
      size: "xs",
      wrap: true,
      margin: "md",
    },
  ];

  if (showHoneymoon) {
    bodyContents.push({
      type: "box",
      layout: "horizontal",
      backgroundColor: PRESTIGE.successBg,
      cornerRadius: "999px",
      paddingAll: "8px",
      borderWidth: "1px",
      borderColor: PRESTIGE.successBorder,
      margin: "md",
      contents: [
        {
          type: "text",
          text: "🌱 蜜月加成中 · XP +20%",
          color: PRESTIGE.successInk,
          size: "xs",
          weight: "bold",
          align: "center",
        },
      ],
    });
  }

  return {
    type: "bubble",
    hero: {
      type: "box",
      layout: "vertical",
      backgroundColor: PRESTIGE_PURPLE,
      paddingAll: "20px",
      paddingTop: "18px",
      paddingBottom: "16px",
      spacing: "xs",
      contents: [
        {
          type: "text",
          text: "⚔ 五項試煉",
          color: PRESTIGE_GOLD,
          size: "xl",
          weight: "bold",
        },
        {
          type: "text",
          text: "通過試煉 · 解鎖永久強化",
          color: PRESTIGE_LILAC,
          size: "xs",
        },
      ],
    },
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      paddingAll: "20px",
      contents: bodyContents,
    },
  };
}

/** Build the Lv.50 CTA flex carousel for a freshly-promoted player. */
export function build({
  displayName,
  pictureUrl,
  level,
  prestigeCount,
  liffUri,
}: Lv50CTAInput): FlexAnnouncement {
  const safeName = playerName(displayName);
  return {
    altText: `${safeName} 已達成 Lv.${String(level)}，可前往 LIFF 開始挑戰試煉`,
    contents: {
      type: "carousel",
      contents: [
        buildHeroBubble({ displayName: safeName, pictureUrl, level, liffUri }),
        buildTrialsBubble({ showHoneymoon: prestigeCount === 0 }),
      ],
    },
  };
}
