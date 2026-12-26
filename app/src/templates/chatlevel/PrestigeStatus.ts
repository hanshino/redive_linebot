// LINE Flex bubble for `#轉生狀態` — single bubble that adapts to 4 scenarios:
// honeymoon (no prestige), in-trial, ready (passed trial waiting to consume),
// awakened (5 prestiges complete).

import { chunk } from "lodash";
import {
  card,
  column,
  heading,
  label,
  lockedButton,
  note,
  openUri,
  panel,
  playerAwning,
  primaryButton,
  progressBar,
  rich,
  row,
  secondaryButton,
  span,
} from "../../util/flexKit";
import type { FlexBubble, FlexNode } from "../../util/flexNode";
import { humanNumber } from "../../util/humanNumber";
import { STAGE, SUCCESS } from "../common/theme";

interface ReadyTrial {
  star: number;
  display_name: string;
}

interface ActiveTrial extends ReadyTrial {
  id: number;
  required_exp: number;
  /** The trial's restriction_meta JSON, parsed. */
  restriction_meta: unknown;
}

interface Blessing {
  slug: string;
  display_name: string;
}

export interface PrestigeStatusCard {
  displayName: string;
  pictureUrl?: string | null | undefined;
  /** 0–5 */
  prestigeCount: number;
  /** prestigeCount >= 5 */
  awakened: boolean;
  /** 0–100 */
  level: number;
  /** XP within the current level */
  expCurrent: number;
  /** XP needed for the next level; 0 at the level cap */
  expNext: number;
  /** 0–100 */
  expRate: number;
  activeTrial: ActiveTrial | null;
  /** 0 to required_exp */
  activeTrialProgress: number;
  activeTrialRemainingDays: number | null;
  /** e.g. "06/11" */
  activeTrialDeadlineLabel: string | null;
  /** Passed but not consumed yet. */
  readyTrial: ReadyTrial | null;
  ownedBlessings: readonly Blessing[];
  /** LIFF base /prestige */
  liffUri: string;
  /** Overrides liffUri for the awakened CTA. */
  liffUriSummary?: string;
}

type Scenario = "awakened" | "ready" | "active" | "honeymoon" | "between";

const TOTAL_BLESSINGS = 7;
const AWAKENED_BLESSINGS_PER_ROW = 3;

const BLESSING_ICONS: Readonly<Record<string, string>> = {
  language_gift: "🗣",
  swift_tongue: "⚡",
  ember_afterglow: "🔥",
  whispering: "💬",
  rhythm_spring: "💧",
  star_guard: "✦",
  greenhouse: "🌿",
};

const BLESSING_SHORT_DESC: Readonly<Record<string, string>> = {
  language_gift: "單句基礎 XP +8%",
  swift_tongue: "冷卻滿速 6s → 5s",
  ember_afterglow: "冷卻初段緩衝",
  whispering: "日 XP 滿速 0–600",
  rhythm_spring: "日 XP 30% 區 400–1200",
  star_guard: "群組加成 0.02 → 0.025",
  greenhouse: "群組 <10 人 ×1.3",
};

function nameOf(displayName: string): string {
  return displayName === "" ? "玩家" : displayName;
}

function blessingIcon(slug: string): string {
  return BLESSING_ICONS[slug] ?? "·";
}

function formatTrialRestriction(restrictionMeta: unknown): { label: string; value: string } | null {
  if (typeof restrictionMeta !== "object" || restrictionMeta === null) return null;
  const { type, value }: { type?: unknown; value?: unknown } = restrictionMeta;
  switch (type) {
    case "xp_multiplier":
      return { label: "XP", value: `×${String(value)}` };
    case "cooldown_shift_multiplier":
      return { label: "冷卻", value: `×${String(value)}` };
    case "group_bonus_disabled":
      return { label: "群組", value: "加成失效" };
    default:
      return null;
  }
}

/** `name` on the left, a line of emphasised and muted parts on the right. */
function statRow(name: string, spans: readonly FlexNode[]): FlexNode {
  return row(
    [
      note(name, "stage", { flex: 0, wrap: false, gravity: "center" }),
      rich(spans, "stage", { align: "end", gravity: "center", flex: 1 }),
    ],
    { alignItems: "center", spacing: "sm" }
  );
}

function strong(text: string, color: string = STAGE.accent): FlexNode {
  return span(text, { weight: "bold", size: "sm", color });
}

function honeymoonPanel(): FlexNode {
  return panel(
    [
      statRow("🌱 蜜月加成", [strong("+20%", SUCCESS.onStage), span(" XP")]),
      note("首次轉生前限定 · 達 Lv.100 後選擇試煉、再轉生即可永久強化", "stage"),
    ],
    "stage"
  );
}

function awakenedPanel(): FlexNode {
  return panel([statRow("✨ 覺醒態", [strong("永久"), span(" · 無試煉")])], "stage");
}

function activeTrialPanel(
  { star, display_name, required_exp, restriction_meta }: ActiveTrial,
  {
    activeTrialProgress,
    activeTrialRemainingDays,
    activeTrialDeadlineLabel,
  }: Pick<
    PrestigeStatusCard,
    "activeTrialProgress" | "activeTrialRemainingDays" | "activeTrialDeadlineLabel"
  >
): FlexNode {
  const restriction = formatTrialRestriction(restriction_meta);
  const percent = required_exp > 0 ? Math.round((activeTrialProgress / required_exp) * 100) : 0;
  const deadline =
    activeTrialDeadlineLabel === null ? " 天" : ` 天 · 至 ${activeTrialDeadlineLabel}`;
  return panel(
    [
      row(
        [
          heading(`⚔️ ★${String(star)} ${display_name}`, "stage", { flex: 1 }),
          ...(restriction
            ? [
                rich([span(restriction.label), strong(` ${restriction.value}`)], "stage", {
                  align: "end",
                  flex: 0,
                }),
              ]
            : []),
        ],
        { alignItems: "center" }
      ),
      statRow("進度", [
        strong(activeTrialProgress.toLocaleString("en-US")),
        span(` / ${required_exp.toLocaleString("en-US")}`),
      ]),
      progressBar(percent, "stage"),
      statRow("剩餘", [strong(String(activeTrialRemainingDays ?? 0)), span(deadline)]),
    ],
    "stage"
  );
}

function readyTrialPanel({ star, display_name }: ReadyTrial, atMaxLevel: boolean): FlexNode {
  return panel(
    [
      row([
        heading(`🪄 ★${String(star)} ${display_name} 已通過`, "stage", { flex: 1 }),
        label("✓", "stage", { color: SUCCESS.onStage, weight: "bold", flex: 0 }),
      ]),
      note(
        atMaxLevel
          ? "消費這次通過記錄即可轉生 · 等級歸零，再選一個祝福永久強化"
          : "通過記錄已保留 · 達 Lv.100 後轉生：等級歸零，再選一個祝福永久強化",
        "stage"
      ),
    ],
    "stage"
  );
}

/** One bar per blessing, in BLESSING_ICONS order; a ready player's next slot is outlined. */
function blessingBars(ownedSlugs: readonly string[], isReady: boolean): FlexNode {
  const slugs = Object.keys(BLESSING_ICONS);
  const nextSlug = isReady ? slugs.find(slug => !ownedSlugs.includes(slug)) : undefined;
  return row(
    slugs.map(slug =>
      column([], {
        height: "8px",
        flex: 1,
        cornerRadius: "4px",
        backgroundColor: ownedSlugs.includes(slug) ? STAGE.accent : STAGE.inset,
        ...(slug === nextSlug ? { borderColor: STAGE.accent, borderWidth: "1px" } : {}),
      })
    ),
    { spacing: "xs" }
  );
}

function blessingCount(count: number, isReady: boolean, isAwakened: boolean): FlexNode[] {
  const outOf = ` / ${String(TOTAL_BLESSINGS)}`;
  if (isAwakened) {
    return [strong(`✓ ${String(count)}`, SUCCESS.onStage), span(`${outOf}  ·  全收集`)];
  }
  if (count === 0) return [strong("0", STAGE.textMuted), span(outOf)];
  return [strong(String(count)), span(isReady ? `${outOf}  ·  下一個 +1` : outOf)];
}

function blessingName({ slug, display_name }: Blessing): string {
  return `${blessingIcon(slug)} ${display_name}`;
}

function blessingRows(blessings: readonly Blessing[], isAwakened: boolean): FlexNode[] {
  if (blessings.length === 0) {
    return [note("○ 尚未獲得任何祝福", "stage", { align: "center" })];
  }
  if (isAwakened) {
    return [
      ...chunk(blessings, AWAKENED_BLESSINGS_PER_ROW).map(group =>
        note(group.map(blessingName).join("  "), "stage", { color: STAGE.text })
      ),
      note("全部祝福已永久生效", "stage"),
    ];
  }
  return blessings.map(blessing =>
    row(
      [
        note(blessingName(blessing), "stage", {
          color: STAGE.text,
          weight: "bold",
          wrap: false,
          flex: 0,
        }),
        note(BLESSING_SHORT_DESC[blessing.slug] ?? blessing.display_name, "stage", {
          align: "end",
          flex: 1,
        }),
      ],
      { spacing: "md" }
    )
  );
}

function footerButton(
  scenario: Scenario,
  atMaxLevel: boolean,
  { liffUri, liffUriSummary = liffUri }: Pick<PrestigeStatusCard, "liffUri" | "liffUriSummary">
): FlexNode {
  switch (scenario) {
    case "honeymoon":
    case "between":
      return lockedButton("達 Lv.100 解鎖試煉", "stage");
    case "ready":
      // Passed the trial but not yet Lv.100: prestige() will reject (NOT_LEVEL_100),
      // so don't offer the actionable CTA — point them at the remaining level grind.
      return atMaxLevel
        ? primaryButton("🪄 立即轉生", openUri("立即轉生", liffUri))
        : lockedButton("達 Lv.100 即可轉生", "stage");
    case "awakened":
      return secondaryButton("了解祝福組合", openUri("了解祝福組合", liffUriSummary), "stage");
    case "active":
      return secondaryButton("了解試煉詳情", openUri("了解試煉詳情", liffUri), "stage");
  }
}

function expText(
  { expCurrent, expNext }: Pick<PrestigeStatusCard, "expCurrent" | "expNext">,
  readyAtMax: boolean
): string {
  const current = humanNumber(expCurrent);
  if (readyAtMax)
    return `MAX · ${current} / ${humanNumber(expCurrent === 0 ? expNext : expCurrent)}`;
  return expNext === 0 && expCurrent > 0 ? "MAX" : `${current} / ${humanNumber(expNext)}`;
}

function resolveScenario({
  awakened,
  readyTrial,
  activeTrial,
  prestigeCount,
}: Pick<
  PrestigeStatusCard,
  "awakened" | "readyTrial" | "activeTrial" | "prestigeCount"
>): Scenario {
  if (awakened) return "awakened";
  if (readyTrial) return "ready";
  if (activeTrial) return "active";
  if (prestigeCount === 0) return "honeymoon";
  return "between"; // prestige 1+ but no active trial yet
}

function buildFlag({
  scenario,
  prestigeCount,
  activeTrial,
  atMaxLevel,
}: Pick<PrestigeStatusCard, "prestigeCount" | "activeTrial"> & {
  scenario: Scenario;
  atMaxLevel: boolean;
}): string | null {
  const count =
    prestigeCount > 0 ? `${"★".repeat(prestigeCount)} 轉生 ${String(prestigeCount)} 次` : null;
  const countSuffix = count === null ? "" : `  ·  ${count}`;
  switch (scenario) {
    case "awakened":
      return "★★★★★ 轉生 5 次 · 試煉旅程已完成";
    case "ready":
      return `🪄 試煉通過 · ${atMaxLevel ? "可立即轉生" : "達 Lv.100 後可轉生"}${countSuffix}`;
    case "active":
      return `⚔️ ★${String(activeTrial?.star)} 試煉中${countSuffix}`;
    case "honeymoon":
      return "🌱 蜜月期";
    case "between":
      return count;
  }
}

export function build(input: PrestigeStatusCard): { altText: string; contents: FlexBubble } {
  const { activeTrial, readyTrial, ownedBlessings } = input;
  const scenario = resolveScenario(input);

  const isReady = scenario === "ready";
  const isAwakened = scenario === "awakened";
  // A passed trial only becomes consumable at Lv.100 (PrestigeService.prestige
  // throws NOT_LEVEL_100 below cap), yet a trial can be passed as early as ~Lv.57
  // because completion is gated on trial XP (required_exp ~10k), not on level.
  // So the "ready" scenario does NOT imply the player is maxed — gate every
  // MAX/100 readout on the real level instead of on the scenario.
  const atMaxLevel = input.level >= 100;
  const readyAtMax = isReady && atMaxLevel;

  let badge = `Lv.${String(input.level)}`;
  if (isAwakened) badge = "✨ 覺醒者";
  else if (readyAtMax) badge = "Lv.100 MAX";

  const body: FlexNode[] = [
    column(
      [
        statRow("EXP", [strong(expText(input, readyAtMax))]),
        progressBar(readyAtMax ? 100 : input.expRate, "stage"),
      ],
      { spacing: "xs" }
    ),
  ];
  if (scenario === "honeymoon") body.push(honeymoonPanel());
  else if (isAwakened) body.push(awakenedPanel());
  else if (scenario === "active" && activeTrial) body.push(activeTrialPanel(activeTrial, input));
  else if (isReady && readyTrial) body.push(readyTrialPanel(readyTrial, atMaxLevel));

  body.push(
    statRow("祝福收集", blessingCount(ownedBlessings.length, isReady, isAwakened)),
    blessingBars(
      ownedBlessings.map(({ slug }) => slug),
      isReady
    ),
    ...blessingRows(ownedBlessings, isAwakened)
  );

  return {
    altText: `${nameOf(input.displayName)} 的轉生狀態`,
    contents: card({
      ground: "stage",
      title: playerAwning({
        displayName: nameOf(input.displayName),
        pictureUrl: input.pictureUrl,
        badge,
        detail: buildFlag({
          scenario,
          prestigeCount: input.prestigeCount,
          activeTrial,
          atMaxLevel,
        }),
      }),
      body,
      actions: [footerButton(scenario, atMaxLevel, input)],
    }),
  };
}

// Exposed for unit tests.
export const _internal = { resolveScenario, buildFlag, formatTrialRestriction };
