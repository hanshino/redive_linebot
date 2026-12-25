import type { FlexBubble, FlexNode } from "../../../util/flexNode";
import { buildAccentBar, COLORS } from "./_shared";

interface Wallet {
  godStone: number | string;
  paidStone: number | string;
}

interface JankenRecord {
  win: number | string;
  lose: number | string;
  draw: number | string;
  /** 勝率 %; null before the first decisive match. */
  rate: number | null;
}

export interface ProgressCard extends Wallet {
  characterCurrent: number;
  /** A string when it comes from the Redis cache. */
  characterTotal: number | string;
  /** 0–100 */
  starProgress: number;
  /** Days since the last one; null when there is none. */
  lastRainbowDays?: number | string | null;
  lastHasNewDays?: number | string | null;
  janken: JankenRecord;
}

interface ProgressBlock {
  label: string;
  valueText: string;
  percent: number;
  fillColorStart: string;
  fillColorEnd: string;
  metaText: string;
}

function header(): FlexNode {
  return {
    type: "box",
    layout: "horizontal",
    contents: [
      {
        type: "text",
        text: "布丁世界進度",
        weight: "bold",
        size: "sm",
        color: COLORS.text,
        flex: 1,
      },
      {
        type: "text",
        text: "蒐集 · 戰績",
        size: "xs",
        color: COLORS.textMuted,
        align: "end",
        gravity: "bottom",
        flex: 0,
      },
    ],
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
    paddingBottom: "sm",
    alignItems: "center",
  };
}

function progressBlock({
  label,
  valueText,
  percent,
  fillColorStart,
  fillColorEnd,
  metaText,
}: ProgressBlock): FlexNode {
  const clamped = Math.max(0, Math.min(100, percent));

  const head = {
    type: "box",
    layout: "horizontal",
    contents: [
      { type: "text", text: label, size: "xs", color: COLORS.textMuted, weight: "bold", flex: 1 },
      {
        type: "text",
        text: valueText,
        size: "xs",
        color: COLORS.text,
        weight: "bold",
        align: "end",
        flex: 0,
      },
    ],
  };

  const bar = {
    type: "box",
    layout: "horizontal",
    contents: [
      {
        type: "box",
        layout: "vertical",
        contents: [],
        height: "6px",
        width: `${String(clamped)}%`,
        cornerRadius: "md",
        background: {
          type: "linearGradient",
          angle: "90deg",
          startColor: fillColorStart,
          endColor: fillColorEnd,
        },
        backgroundColor: fillColorStart,
      },
    ],
    backgroundColor: COLORS.track,
    height: "6px",
    cornerRadius: "md",
    margin: "sm",
  };

  const meta = {
    type: "text",
    text: metaText,
    size: "xs",
    color: COLORS.textMuted,
    align: "end",
    margin: "xs",
  };

  return {
    type: "box",
    layout: "vertical",
    contents: [head, bar, meta],
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
    paddingBottom: "md",
    borderWidth: "1px",
    borderColor: COLORS.divider,
    cornerRadius: "none",
  };
}

function divider(): FlexNode {
  return {
    type: "separator",
    color: COLORS.divider,
  };
}

function walletRow({ godStone, paidStone }: Wallet): FlexNode {
  const coin = ({ label, value }: { label: string; value: number | string }): FlexNode => ({
    type: "box",
    layout: "vertical",
    contents: [
      { type: "text", text: label, size: "xs", color: COLORS.textMuted },
      {
        type: "text",
        text: Number(value).toLocaleString("en-US"),
        size: "md",
        color: COLORS.amber500,
        weight: "bold",
        margin: "xs",
      },
    ],
    backgroundColor: COLORS.amberBg,
    cornerRadius: "md",
    paddingAll: "sm",
    flex: 1,
  });

  return {
    type: "box",
    layout: "horizontal",
    contents: [
      coin({ label: "💎 女神石", value: godStone }),
      coin({ label: "💰 付費贊助", value: paidStone }),
    ],
    spacing: "sm",
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
    paddingBottom: "md",
  };
}

function jankenBlock({ win, lose, draw, rate }: JankenRecord): FlexNode {
  const cell = ({
    value,
    label,
    fg,
    bg,
  }: {
    value: number | string;
    label: string;
    fg: string;
    bg: string;
  }): FlexNode => ({
    type: "box",
    layout: "vertical",
    contents: [
      { type: "text", text: String(value), size: "md", color: fg, weight: "bold", align: "center" },
      { type: "text", text: label, size: "xs", color: COLORS.textMuted, align: "center" },
    ],
    backgroundColor: bg,
    cornerRadius: "md",
    paddingTop: "xs",
    paddingBottom: "xs",
    flex: 1,
  });

  const rateDisplay = rate === null ? "-" : `${String(rate)}%`;

  return {
    type: "box",
    layout: "vertical",
    contents: [
      {
        type: "box",
        layout: "horizontal",
        contents: [
          {
            type: "text",
            text: "猜拳戰績",
            size: "xs",
            color: COLORS.textMuted,
            weight: "bold",
            flex: 1,
          },
          {
            type: "text",
            contents: [
              { type: "span", text: "勝率 ", size: "xs", color: COLORS.textMuted },
              {
                type: "span",
                text: rateDisplay,
                size: "xs",
                color: COLORS.cyan700,
                weight: "bold",
              },
            ],
            align: "end",
            flex: 0,
          },
        ],
      },
      {
        type: "box",
        layout: "horizontal",
        contents: [
          cell({ value: win, label: "勝", fg: COLORS.green500, bg: COLORS.greenBg }),
          cell({ value: lose, label: "敗", fg: COLORS.red500, bg: COLORS.redBg }),
          cell({ value: draw, label: "平", fg: COLORS.cyan700, bg: COLORS.cyanBg }),
        ],
        spacing: "sm",
        margin: "sm",
      },
    ],
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
    paddingBottom: "lg",
  };
}

function formatLastDay(days: number | string | null | undefined): string {
  if (days === null || days === undefined) return "-";
  return `${String(days)} 天前`;
}

export function build({
  characterCurrent,
  characterTotal,
  starProgress,
  godStone,
  paidStone,
  lastRainbowDays,
  lastHasNewDays,
  janken,
}: ProgressCard): FlexBubble {
  const total = Number(characterTotal);
  const characterPercent = total > 0 ? Math.round((characterCurrent / total) * 100) : 0;

  const contents = [
    buildAccentBar({ startColor: COLORS.cyan700, endColor: COLORS.cyan400 }),
    header(),
    divider(),
    progressBlock({
      label: "蒐集角色",
      valueText: `${String(characterCurrent)} / ${String(characterTotal)}`,
      percent: characterPercent,
      fillColorStart: COLORS.cyan600,
      fillColorEnd: COLORS.cyan400,
      metaText: `🌈 ${formatLastDay(lastRainbowDays)}上次出彩`,
    }),
    divider(),
    progressBlock({
      label: "累積星數",
      valueText: `${String(starProgress)}%`,
      percent: starProgress,
      fillColorStart: COLORS.amber500,
      fillColorEnd: COLORS.amber400,
      metaText: `✨ ${formatLastDay(lastHasNewDays)}上次出新`,
    }),
    divider(),
    walletRow({ godStone, paidStone }),
    divider(),
    jankenBlock(janken),
  ];

  return {
    type: "bubble",
    size: "mega",
    body: {
      type: "box",
      layout: "vertical",
      contents,
      spacing: "none",
      paddingAll: "none",
    },
  };
}
