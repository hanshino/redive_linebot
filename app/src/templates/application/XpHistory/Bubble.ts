// LINE Flex bubble for `#經驗歷程` — shows today's XP summary and last event breakdown.

import moment from "moment";
import type { FlexBubble, FlexNode } from "../../../util/flexNode";
import { OVERLAY, PALETTE, SEMANTIC, SURFACE, TINT } from "../../common/theme";

interface TodayXp {
  /** YYYY-MM-DD */
  date: string;
  raw_exp: number;
  effective_exp: number;
  alchemy_exp?: number;
  alchemy_rate?: number | null;
  alchemy_stones?: number;
  msg_count: number;
  tier: number;
  tier1_upper: number;
  tier2_upper: number;
  /** Read back from the last event's JSON. */
  active_trial_star: unknown;
}

/** The latest XP event. Events from before the breakdown columns hold null in them. */
interface LastEvent {
  ts: Date | string;
  group_id: string;
  raw_exp: number;
  effective_exp: number;
  group_bonus: number | null;
  base_xp: number | null;
  blessing1_mult: number | null;
  honeymoon_mult: number | null;
  diminish_factor: number | null;
  trial_mult: number | null;
  permanent_mult: number | null;
  modifiers: Readonly<Record<string, unknown>>;
  weather_protected?: boolean;
}

export interface XpHistoryCard {
  summary: { today: TodayXp; last_event: LastEvent | null };
  groupName: string | null;
  liffUri: string;
}

interface Alchemy {
  exp: number;
  rate: number | null;
  stones: number;
}

interface TierColors {
  t1: string;
  t2: string;
}

interface Segment {
  flex: number;
  color: string;
}

interface ChipColors {
  bg: string;
  fg: string;
  border?: string;
}

const COLORS = {
  cyanStart: PALETTE.cyan700,
  cyanEnd: PALETTE.cyan600,
  amber: PALETTE.amber400,
  amberDeep: PALETTE.amber500,
  amberText: PALETTE.amber300,
  amberTint: TINT.gold.bg,
  amberTintDeep: TINT.gold.ink,
  white: PALETTE.white,
  whiteOverlay: OVERLAY.onColorSoft,
  greenTint: TINT.mint.bg,
  greenDeep: TINT.mint.ink,
  cyanTint: TINT.cyan.bg,
  redTint: TINT.red.bg,
  redDeep: TINT.red.ink,
  red: SEMANTIC.danger.main,
  redSoft: "#FCA5A5",
  greyTint: TINT.grey.bg,
  greyText: TINT.grey.ink,
  grey: TINT.grey.main,
  deep: TINT.amber.deep,
  muted: SURFACE.textMuted,
  warmBg: SURFACE.bgAlt,
  // 鍊金之霧 converts exp into god stones — violet marks it as a different
  // currency, so it never reads as the amber "exp you kept".
  violetText: TINT.violet.desc,
  violetMid: TINT.violet.main,
  violetTint: TINT.violet.bg,
  violetDeep: TINT.violet.ink,
  permanentTint: "#F3E8FF",
  permanentDeep: "#6B21A8",
};

const WEEKDAYS = "日一二三四五六";

// Stone counts run to four and occasionally five figures now.
function groupDigits(n: number): string {
  return n.toLocaleString("en-US");
}

/** The star of a running trial, or null when the event was not under one. */
function trialStar(value: unknown): string | null {
  return (typeof value === "number" && value !== 0) || (typeof value === "string" && value !== "")
    ? String(value)
    : null;
}

/** `value[key]` when `value` is an object. */
function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? new Map<string, unknown>(Object.entries(value)).get(key)
    : undefined;
}

// 鍊金之霧: exp is diverted into 女神石 instead of levels. Fields may be absent
// on cached/older summaries — treat that as an ordinary day.
function alchemyState({
  alchemy_exp: exp = 0,
  alchemy_rate: rate = null,
  alchemy_stones: stones = 0,
}: TodayXp): Alchemy | null {
  return exp > 0 ? { exp, rate, stones } : null;
}

function tierStatusLine({ tier, tier1_upper, raw_exp }: TodayXp): { text: string; color: string } {
  if (tier === 1) {
    return { text: `滿速 0–${String(tier1_upper)} · 尚未進入遞減`, color: COLORS.amberText };
  }
  if (tier === 2) {
    return {
      text: `⚠ 已進入遞減第 2 階 · 經驗 ×0.30 · 原始 ${String(raw_exp)}`,
      color: COLORS.amberText,
    };
  }
  return { text: `⚠ 遞減第 3 階 · 幾乎不漲 · 原始 ${String(raw_exp)}`, color: COLORS.redSoft };
}

function barBox(segs: readonly Segment[]): FlexNode {
  return {
    type: "box",
    layout: "horizontal",
    spacing: "xs",
    height: "8px",
    contents: segs.map(s => ({
      type: "box",
      layout: "vertical",
      flex: s.flex,
      backgroundColor: s.color,
      cornerRadius: "md",
      contents: [],
    })),
  };
}

function progressBar({ raw_exp, tier1_upper, tier2_upper }: TodayXp, colors: TierColors): FlexNode {
  const scale = Math.max(raw_exp, Math.round(tier2_upper * 1.4));
  const t1 = Math.round((Math.min(raw_exp, tier1_upper) / scale) * 100);
  const t2 = Math.round(
    (Math.min(Math.max(0, raw_exp - tier1_upper), tier2_upper - tier1_upper) / scale) * 100
  );
  const t3 = Math.round((Math.max(0, raw_exp - tier2_upper) / scale) * 100);
  const rest = Math.max(0, 100 - t1 - t2 - t3);

  const segs: Segment[] = [];
  if (t1 > 0) segs.push({ flex: t1, color: colors.t1 });
  if (t2 > 0) segs.push({ flex: t2, color: colors.t2 });
  if (t3 > 0) segs.push({ flex: t3, color: COLORS.grey });
  if (rest > 0) segs.push({ flex: rest, color: COLORS.whiteOverlay });

  return barBox(segs);
}

// Diminishing returns still apply under 鍊金之霧 — the pipeline diverts exp to
// stones *after* the tier factor, so the tier bar predicts minting just as well
// as it predicts levelling. Same maths, violet paint.
const NORMAL_BAR: TierColors = { t1: COLORS.amber, t2: COLORS.amberDeep };
const ALCHEMY_BAR: TierColors = { t1: COLORS.violetText, t2: COLORS.violetMid };

// 「1 XP = 💎1」 reads like machinery; at 1:1 say it in words. Any other rate
// keeps the numeric form, which is the only way it stays true.
function alchemyRateText(rate: number | null): string {
  if (rate === null || rate === 0) return "經驗鍊成女神石";
  return rate === 1 ? "經驗 1:1 鍊成女神石" : `${String(rate)} XP 鍊成 💎1`;
}

function chipBox(text: string, { bg, fg, border }: ChipColors): FlexNode {
  const out: FlexNode = {
    type: "box",
    layout: "vertical",
    backgroundColor: bg,
    cornerRadius: "xl",
    paddingStart: "sm",
    paddingEnd: "sm",
    paddingTop: "2px",
    paddingBottom: "2px",
    flex: 0,
    contents: [{ type: "text", text, size: "xs", color: fg, weight: "bold" }],
  };
  if (border !== undefined) {
    out["borderColor"] = border;
    out["borderWidth"] = "1px";
  }
  return out;
}

function buildLastEventChips(ev: LastEvent): FlexNode[] {
  if (ev.base_xp === null) {
    return [chipBox("舊版資料 · 無乘數明細", { bg: COLORS.greyTint, fg: COLORS.greyText })];
  }
  const out: FlexNode[] = [];
  if (ev.honeymoon_mult !== null && ev.honeymoon_mult > 1)
    out.push(
      chipBox(`🌱 蜜月 ×${ev.honeymoon_mult.toFixed(2)}`, {
        bg: COLORS.greenTint,
        fg: COLORS.greenDeep,
      })
    );
  const star = trialStar(ev.modifiers["active_trial_star"]);
  if (star !== null && ev.trial_mult !== null) {
    out.push(
      chipBox(`★${star} ×${ev.trial_mult.toFixed(2)}`, {
        bg: COLORS.amberTint,
        fg: COLORS.amberTintDeep,
      })
    );
  }
  if (ev.blessing1_mult !== null && ev.blessing1_mult > 1)
    out.push(
      chipBox(`🗣 暖流 ×${ev.blessing1_mult.toFixed(2)}`, {
        bg: COLORS.cyanTint,
        fg: COLORS.cyanStart,
      })
    );
  if (ev.group_bonus !== null && ev.group_bonus > 1)
    out.push(
      chipBox(`群組 ×${ev.group_bonus.toFixed(2)}`, { bg: COLORS.cyanTint, fg: COLORS.cyanStart })
    );
  if (ev.diminish_factor !== null && ev.diminish_factor < 1) {
    const tier3 = ev.diminish_factor <= 0.05;
    out.push(
      chipBox(
        `已遞減 ×${ev.diminish_factor.toFixed(2)}`,
        tier3
          ? { bg: COLORS.redTint, fg: COLORS.redDeep, border: COLORS.red }
          : { bg: COLORS.amberTint, fg: COLORS.amberTintDeep }
      )
    );
  }
  if (ev.permanent_mult !== null && ev.permanent_mult > 1)
    out.push(
      chipBox(`永久 ×${ev.permanent_mult.toFixed(2)}`, {
        bg: COLORS.permanentTint,
        fg: COLORS.permanentDeep,
      })
    );
  // Under 鍊金之霧 the event's effective_exp is intact but goes to 女神石, not
  // levels. Say so, otherwise the number reads as level progress it never made.
  const weatherEffects = field(ev.modifiers["weather"], "effects");
  const isAlchemy = Boolean(field(weatherEffects, "exp_to_stone_rate"));
  if (isAlchemy) {
    out.push(
      ev.weather_protected === true
        ? chipBox("🛡 成長護符 · 正常入帳", { bg: COLORS.greenTint, fg: COLORS.greenDeep })
        : chipBox("💎 鍊成女神石", { bg: COLORS.violetTint, fg: COLORS.violetDeep })
    );
  }
  if (out.length === 0) out.push(chipBox("正常獲取", { bg: COLORS.greyTint, fg: COLORS.greyText }));
  return out;
}

function buildLastEventCard(ev: LastEvent | null, groupName: string | null): FlexNode {
  if (!ev) {
    return {
      type: "text",
      text: "今日尚無聊天紀錄",
      size: "sm",
      color: COLORS.muted,
      align: "center",
      margin: "md",
    };
  }
  const accent =
    ev.diminish_factor === 0.03
      ? COLORS.red
      : ev.diminish_factor === 0.3
        ? COLORS.amberDeep
        : ev.base_xp === null
          ? COLORS.grey
          : COLORS.cyanEnd;

  const time = moment(ev.ts).format("HH:mm");
  const groupLabel =
    groupName === null || groupName === "" ? `…${ev.group_id.slice(-4).toLowerCase()}` : groupName;
  const effColor =
    ev.effective_exp === 0
      ? COLORS.red
      : ev.effective_exp < ev.raw_exp / 2
        ? COLORS.amberDeep
        : COLORS.deep;

  return {
    type: "box",
    layout: "horizontal",
    margin: "sm",
    backgroundColor: COLORS.warmBg,
    cornerRadius: "md",
    contents: [
      { type: "box", layout: "vertical", width: "3px", backgroundColor: accent, contents: [] },
      {
        type: "box",
        layout: "vertical",
        paddingAll: "md",
        flex: 1,
        contents: [
          {
            type: "box",
            layout: "horizontal",
            alignItems: "center",
            contents: [
              {
                type: "text",
                contents: [
                  { type: "span", text: time, weight: "bold", color: COLORS.deep, size: "sm" },
                  { type: "span", text: `  ·  ${groupLabel}`, color: COLORS.muted, size: "xs" },
                ],
                flex: 1,
              },
              {
                type: "text",
                contents: [
                  {
                    type: "span",
                    text: String(ev.raw_exp),
                    weight: "bold",
                    color: COLORS.muted,
                    size: "xs",
                  },
                  { type: "span", text: " → ", color: COLORS.muted, size: "xs" },
                  {
                    type: "span",
                    text: String(ev.effective_exp),
                    weight: "bold",
                    color: effColor,
                    size: "md",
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
            spacing: "xs",
            margin: "sm",
            contents: buildLastEventChips(ev),
          },
        ],
      },
    ],
  };
}

function buildHeader(today: TodayXp): FlexNode {
  const { date, raw_exp, effective_exp, msg_count } = today;
  const m = moment(date);
  const star = trialStar(today.active_trial_star);
  const datePill =
    star === null ? `${m.format("MM/DD")} ${WEEKDAYS.charAt(m.day())}` : `⚔ ★${star} 試煉中`;

  const alchemy = alchemyState(today);
  const status = alchemy
    ? {
        text: `🌫 鍊金之霧 · ${alchemyRateText(alchemy.rate)}`,
        color: COLORS.violetText,
      }
    : tierStatusLine(today);

  // On an alchemy day the day's yield is stones, not level exp — lead with the
  // stone count so the header never reads as "0 of something".
  const yieldLabel = alchemy ? "今日鍊成" : "累計實得";
  // 4-figure days are normal now and 5-figure ones happen, so separate the
  // thousands and step the size down before the suffix gets squeezed off.
  const stoneText = alchemy ? groupDigits(alchemy.stones) : "";
  const stoneSize = stoneText.length >= 7 ? "lg" : stoneText.length >= 5 ? "xl" : "xxl";
  const yieldSpans = alchemy
    ? [
        { type: "span", text: "💎 ", color: COLORS.violetText, size: "md" },
        {
          type: "span",
          text: stoneText,
          weight: "bold",
          color: COLORS.violetText,
          size: stoneSize,
        },
        {
          type: "span",
          // At 1:1 the XP figure is the same number again — spend the line on the
          // trade-off instead, which is the part the player cannot see elsewhere.
          text:
            alchemy.rate === 1
              ? "  今日經驗不累積等級"
              : `  由 ${groupDigits(alchemy.exp)} XP 鍊成`,
          color: COLORS.white,
          size: "xs",
        },
      ]
    : [
        {
          type: "span",
          text: String(effective_exp),
          weight: "bold",
          color: COLORS.amberText,
          size: "xxl",
        },
        { type: "span", text: ` / 原始 ${String(raw_exp)}`, color: COLORS.white, size: "xs" },
      ];

  return {
    type: "box",
    layout: "vertical",
    paddingAll: "lg",
    background: {
      type: "linearGradient",
      angle: "135deg",
      startColor: COLORS.cyanStart,
      endColor: COLORS.cyanEnd,
    },
    backgroundColor: COLORS.cyanStart,
    contents: [
      {
        type: "box",
        layout: "horizontal",
        alignItems: "center",
        contents: [
          {
            type: "text",
            text: "📊 今日經驗",
            weight: "bold",
            size: "md",
            color: COLORS.white,
            flex: 1,
          },
          {
            type: "text",
            text: datePill,
            size: "xs",
            color: COLORS.amberText,
            weight: "bold",
            align: "end",
            flex: 0,
          },
        ],
      },
      {
        type: "box",
        layout: "horizontal",
        margin: "md",
        alignItems: "flex-end",
        contents: [
          {
            type: "box",
            layout: "vertical",
            flex: 1,
            contents: [
              { type: "text", text: yieldLabel, size: "xs", color: COLORS.white },
              {
                type: "text",
                contents: yieldSpans,
              },
            ],
          },
          {
            type: "box",
            layout: "vertical",
            flex: 0,
            contents: [
              { type: "text", text: "訊息", size: "xs", color: COLORS.white, align: "end" },
              {
                type: "text",
                text: String(msg_count),
                weight: "bold",
                color: COLORS.white,
                size: "lg",
                align: "end",
              },
            ],
          },
        ],
      },
      {
        type: "box",
        layout: "vertical",
        margin: "md",
        contents: [
          progressBar(today, alchemy ? ALCHEMY_BAR : NORMAL_BAR),
          {
            type: "text",
            text: status.text,
            size: "xs",
            color: status.color,
            weight: "bold",
            margin: "xs",
          },
        ],
      },
    ],
  };
}

export function build({ summary, groupName, liffUri }: XpHistoryCard): {
  altText: string;
  contents: FlexBubble;
} {
  const lastEventBlock = {
    type: "box",
    layout: "vertical",
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
    contents: [
      { type: "text", text: "最近一則", size: "xs", color: COLORS.muted, weight: "bold" },
      buildLastEventCard(summary.last_event, groupName),
    ],
  };

  const ctaBlock = {
    type: "box",
    layout: "vertical",
    paddingAll: "lg",
    paddingTop: "md",
    contents: [
      {
        type: "box",
        layout: "vertical",
        backgroundColor: COLORS.amber,
        cornerRadius: "md",
        paddingTop: "md",
        paddingBottom: "md",
        action: { type: "uri", label: "查看完整歷程", uri: liffUri },
        contents: [
          {
            type: "text",
            text: "📊 查看完整歷程",
            size: "sm",
            color: COLORS.deep,
            weight: "bold",
            align: "center",
          },
        ],
      },
    ],
  };

  return {
    altText: "📊 今日經驗歷程",
    contents: {
      type: "bubble",
      size: "mega",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "none",
        paddingAll: "none",
        contents: [buildHeader(summary.today), lastEventBlock, ctaBlock],
      },
    },
  };
}
