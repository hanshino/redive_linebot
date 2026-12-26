// LINE Flex bubble for `#經驗歷程` — shows today's XP summary and last event breakdown.

import { chunk } from "lodash";
import moment from "moment";
import {
  card,
  chip,
  column,
  heading,
  iconChip,
  note,
  openUri,
  panel,
  primaryButton,
  rich,
  row,
  span,
  stoneChip,
  withIcon,
  withStone,
} from "../../util/flexKit";
import type { IconName } from "../../util/flexIcon";
import type { FlexBubble, FlexNode } from "../../util/flexNode";
import { ACTION, CHERRY, PAPER, RARITY, REWARD, SUCCESS } from "../common/theme";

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

interface Tone {
  bg: string;
  fg: string;
}

interface StatusLine {
  icon?: IconName;
  text: string;
  color: string;
}

interface Segment {
  flex: number;
  color: string;
}

// 鍊金之霧 converts exp into god stones: violet marks it as a different
// currency, so it never reads as the pudding yellow "exp you kept".
const ALCHEMY = RARITY.rare;

const TONES = {
  plain: { bg: PAPER.inset, fg: PAPER.textMuted },
  bonus: { bg: PAPER.slot, fg: PAPER.text },
  good: { bg: SUCCESS.main, fg: ACTION.text },
  reward: { bg: REWARD.bg, fg: REWARD.ink },
  bad: { bg: CHERRY.main, fg: ACTION.text },
  alchemy: { bg: ALCHEMY, fg: ACTION.text },
} satisfies Record<string, Tone>;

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

function tierStatusLine({ tier, tier1_upper, raw_exp }: TodayXp): StatusLine {
  if (tier === 1) {
    return { text: `滿速 0–${String(tier1_upper)} · 尚未進入遞減`, color: SUCCESS.main };
  }
  if (tier === 2) {
    return {
      icon: "triangle-alert",
      text: `已進入遞減第 2 階 · 經驗 ×0.30 · 原始 ${String(raw_exp)}`,
      color: REWARD.ink,
    };
  }
  return {
    icon: "triangle-alert",
    text: `遞減第 3 階 · 幾乎不漲 · 原始 ${String(raw_exp)}`,
    color: CHERRY.main,
  };
}

/** Today's raw exp split by tier: full speed, reduced and nearly nothing. */
function tierBar(
  { raw_exp, tier1_upper, tier2_upper }: TodayXp,
  fullColor: string,
  reducedColor: string
): FlexNode {
  const scale = Math.max(raw_exp, Math.round(tier2_upper * 1.4));
  const t1 = Math.round((Math.min(raw_exp, tier1_upper) / scale) * 100);
  const t2 = Math.round(
    (Math.min(Math.max(0, raw_exp - tier1_upper), tier2_upper - tier1_upper) / scale) * 100
  );
  const t3 = Math.round((Math.max(0, raw_exp - tier2_upper) / scale) * 100);
  const segments: Segment[] = [
    { flex: t1, color: fullColor },
    { flex: t2, color: reducedColor },
    { flex: t3, color: PAPER.textMuted },
    { flex: Math.max(0, 100 - t1 - t2 - t3), color: PAPER.inset },
  ];
  return row(
    segments
      .filter(({ flex }) => flex > 0)
      .map(({ flex, color }) => column([], { flex, backgroundColor: color })),
    { height: "10px", cornerRadius: "5px", borderWidth: "1px", borderColor: PAPER.frame }
  );
}

// 「1 XP = 1 女神石」 reads like machinery; at 1:1 say it in words. Any other rate
// keeps the numeric form, which is the only way it stays true.
function alchemyRateText(rate: number | null): string {
  if (rate === null || rate === 0) return "經驗鍊成女神石";
  return rate === 1 ? "經驗 1:1 鍊成女神石" : `${String(rate)} XP 鍊成 1 女神石`;
}

function toneChip(text: string, { bg, fg }: Tone, icon?: IconName): FlexNode {
  return icon === undefined ? chip(text, bg, fg) : iconChip(icon, text, bg, fg);
}

function buildLastEventChips(ev: LastEvent): FlexNode[] {
  if (ev.base_xp === null) {
    return [toneChip("舊版資料 · 無乘數明細", TONES.plain)];
  }
  const out: FlexNode[] = [];
  if (ev.honeymoon_mult !== null && ev.honeymoon_mult > 1)
    out.push(toneChip(`蜜月 ×${ev.honeymoon_mult.toFixed(2)}`, TONES.good, "heart"));
  const star = trialStar(ev.modifiers["active_trial_star"]);
  if (star !== null && ev.trial_mult !== null) {
    out.push(toneChip(`★${star} ×${ev.trial_mult.toFixed(2)}`, TONES.reward));
  }
  if (ev.blessing1_mult !== null && ev.blessing1_mult > 1)
    out.push(toneChip(`暖流 ×${ev.blessing1_mult.toFixed(2)}`, TONES.bonus, "languages"));
  if (ev.group_bonus !== null && ev.group_bonus > 1)
    out.push(toneChip(`群組 ×${ev.group_bonus.toFixed(2)}`, TONES.bonus));
  if (ev.diminish_factor !== null && ev.diminish_factor < 1) {
    const tier3 = ev.diminish_factor <= 0.05;
    out.push(
      toneChip(`已遞減 ×${ev.diminish_factor.toFixed(2)}`, tier3 ? TONES.bad : TONES.reward)
    );
  }
  if (ev.permanent_mult !== null && ev.permanent_mult > 1)
    out.push(toneChip(`永久 ×${ev.permanent_mult.toFixed(2)}`, TONES.bonus));
  // Under 鍊金之霧 the event's effective_exp is intact but goes to 女神石, not
  // levels. Say so, otherwise the number reads as level progress it never made.
  const weatherEffects = field(ev.modifiers["weather"], "effects");
  const isAlchemy = Boolean(field(weatherEffects, "exp_to_stone_rate"));
  if (isAlchemy) {
    out.push(
      ev.weather_protected === true
        ? toneChip("成長護符 · 正常入帳", TONES.good, "shield")
        : stoneChip("鍊成女神石", TONES.alchemy.bg, TONES.alchemy.fg)
    );
  }
  if (out.length === 0) out.push(toneChip("正常獲取", TONES.plain));
  return out;
}

const CHIPS_PER_ROW = 2;

function lastEventPanel(ev: LastEvent | null, groupName: string | null): FlexNode {
  if (!ev) return panel([note("今日尚無聊天紀錄", { align: "center" })]);

  const time = moment(ev.ts).format("HH:mm");
  const groupLabel =
    groupName === null || groupName === "" ? `…${ev.group_id.slice(-4).toLowerCase()}` : groupName;
  const color =
    ev.effective_exp === 0
      ? CHERRY.main
      : ev.effective_exp < ev.raw_exp / 2
        ? REWARD.ink
        : PAPER.text;

  return panel([
    row(
      [
        rich(
          [
            span(time, { weight: "bold", color: PAPER.text, size: "sm" }),
            span(`  ·  ${groupLabel}`),
          ],
          { flex: 1 }
        ),
        rich(
          [
            span(String(ev.raw_exp), { weight: "bold" }),
            span(" → "),
            span(String(ev.effective_exp), { weight: "bold", color, size: "md" }),
          ],
          { align: "end", flex: 0 }
        ),
      ],
      { alignItems: "center" }
    ),
    ...chunk(buildLastEventChips(ev), CHIPS_PER_ROW).map(chips => row(chips, { spacing: "xs" })),
  ]);
}

function yieldText({ raw_exp, effective_exp }: TodayXp, alchemy: Alchemy | null): FlexNode {
  if (!alchemy) {
    return rich([
      span(String(effective_exp), { weight: "bold", color: PAPER.text, size: "xxl" }),
      span(` / 原始 ${String(raw_exp)}`),
    ]);
  }
  // 4-figure days are normal and 5-figure ones happen, so separate the
  // thousands and step the size down before the suffix gets squeezed off.
  const stoneText = groupDigits(alchemy.stones);
  const size = stoneText.length >= 7 ? "lg" : stoneText.length >= 5 ? "xl" : "xxl";
  const line = rich(
    [
      span(stoneText, { weight: "bold", color: ALCHEMY, size }),
      // At 1:1 the XP figure is the same number again: spend the line on the
      // trade-off instead, which is the part the player cannot see elsewhere.
      span(
        alchemy.rate === 1 ? "  今日經驗不累積等級" : `  由 ${groupDigits(alchemy.exp)} XP 鍊成`
      ),
    ],
    { flex: 1 }
  );
  return withStone(line, {}, size);
}

function todaySection(today: TodayXp): FlexNode {
  // On an alchemy day the day's yield is stones, not level exp: lead with the
  // stone count so the card never reads as "0 of something". Diminishing returns
  // still apply, so the bar keeps its maths and only changes colour.
  const alchemy = alchemyState(today);
  const status: StatusLine = alchemy
    ? { icon: "cloud-fog", text: `鍊金之霧 · ${alchemyRateText(alchemy.rate)}`, color: ALCHEMY }
    : tierStatusLine(today);
  const statusText = note(status.text, { color: status.color, weight: "bold" });

  return column(
    [
      row([
        note(alchemy ? "今日鍊成" : "累計實得", { flex: 1 }),
        note(`${String(today.msg_count)} 則訊息`, { flex: 0, wrap: false }),
      ]),
      yieldText(today, alchemy),
      alchemy ? tierBar(today, ALCHEMY, PAPER.textMuted) : tierBar(today, REWARD.main, REWARD.ink),
      status.icon === undefined ? statusText : withIcon(status.icon, statusText),
    ],
    { spacing: "sm" }
  );
}

export function build({ summary, groupName, liffUri }: XpHistoryCard): {
  altText: string;
  contents: FlexBubble;
} {
  const { today, last_event } = summary;
  const day = moment(today.date);
  const star = trialStar(today.active_trial_star);
  return {
    altText: "今日經驗歷程",
    contents: card({
      title: "今日經驗",
      aside:
        star === null ? `${day.format("MM/DD")} ${WEEKDAYS.charAt(day.day())}` : `★${star} 試煉中`,
      body: [todaySection(today), heading("最近一則"), lastEventPanel(last_event, groupName)],
      actions: [primaryButton("查看完整歷程", openUri("查看完整歷程", liffUri))],
    }),
  };
}
