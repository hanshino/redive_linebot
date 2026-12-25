// LINE Flex bubble for `#轉生狀態` — single bubble that adapts to 4 scenarios:
// honeymoon (no prestige), in-trial, ready (passed trial waiting to consume),
// awakened (5 prestiges complete). Visual language mirrors Me/Profile.

import type { FlexBubble, FlexNode } from "../../../util/flexNode";
import { humanNumber } from "../../../util/humanNumber";
import { FALLBACK_AVATAR, SEMANTIC } from "../../common/theme";
import { COLORS } from "../Me/_shared";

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
const GREEN_ACCENT = SEMANTIC.success.main; // ✓ marks and honeymoon +20% emphasis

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

function buildAvatar(pictureUrl: string | null | undefined, borderColor: string): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    width: "60px",
    height: "60px",
    cornerRadius: "100px",
    borderWidth: "2px",
    borderColor,
    flex: 0,
    contents: [
      {
        type: "image",
        url: pictureUrl === "" ? FALLBACK_AVATAR : (pictureUrl ?? FALLBACK_AVATAR),
        aspectMode: "cover",
        aspectRatio: "1:1",
        size: "full",
      },
    ],
  };
}

function buildLevelPill({ text, bg, fg }: { text: string; bg: string; fg: string }): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    backgroundColor: bg,
    cornerRadius: "xl",
    paddingStart: "sm",
    paddingEnd: "sm",
    paddingTop: "2px",
    paddingBottom: "2px",
    flex: 0,
    contents: [{ type: "text", text, weight: "bold", size: "xs", color: fg, align: "center" }],
  };
}

function buildHoneymoonChip(): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
    contents: [
      {
        type: "box",
        layout: "horizontal",
        backgroundColor: COLORS.greenBg,
        cornerRadius: "md",
        paddingStart: "md",
        paddingEnd: "md",
        paddingTop: "sm",
        paddingBottom: "sm",
        alignItems: "center",
        contents: [
          {
            type: "text",
            text: "🌱 蜜月加成",
            size: "xs",
            color: COLORS.textMuted,
            flex: 1,
            gravity: "center",
          },
          {
            type: "text",
            contents: [
              { type: "span", text: "+20%", weight: "bold", color: GREEN_ACCENT, size: "md" },
              { type: "span", text: " XP", color: COLORS.textMuted, size: "xs" },
            ],
            align: "end",
            flex: 0,
          },
        ],
      },
      {
        type: "text",
        text: "首次轉生前限定 · 達 Lv.100 後選擇試煉、再轉生即可永久強化",
        size: "xs",
        color: COLORS.textMuted,
        wrap: true,
        margin: "sm",
      },
    ],
  };
}

function buildAwakenedChip(): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
    contents: [
      {
        type: "box",
        layout: "horizontal",
        backgroundColor: COLORS.amberBg,
        cornerRadius: "md",
        paddingStart: "md",
        paddingEnd: "md",
        paddingTop: "sm",
        paddingBottom: "sm",
        alignItems: "center",
        contents: [
          {
            type: "text",
            text: "✨ 覺醒態",
            size: "xs",
            color: COLORS.textDark,
            weight: "bold",
            flex: 1,
            gravity: "center",
          },
          {
            type: "text",
            contents: [
              { type: "span", text: "永久", weight: "bold", color: COLORS.amber500, size: "sm" },
              { type: "span", text: " · 無試煉", color: COLORS.textMuted, size: "xs" },
            ],
            align: "end",
            flex: 0,
          },
        ],
      },
    ],
  };
}

function buildTrialActiveCard({
  activeTrial,
  progress,
  remainingDays,
  deadlineLabel,
}: {
  activeTrial: ActiveTrial;
  progress: number;
  remainingDays: number;
  deadlineLabel: string | null;
}): FlexNode {
  const requiredExp = activeTrial.required_exp;
  const restriction = formatTrialRestriction(activeTrial.restriction_meta);
  const progressPct =
    requiredExp > 0 ? Math.max(0, Math.min(100, Math.round((progress / requiredExp) * 100))) : 0;

  const headerRight = restriction
    ? {
        type: "text",
        contents: [
          { type: "span", text: restriction.label, color: COLORS.textMuted, size: "xs" },
          {
            type: "span",
            text: ` ${restriction.value}`,
            weight: "bold",
            color: COLORS.amber500,
            size: "xs",
          },
        ],
        align: "end",
        flex: 0,
      }
    : null;

  return {
    type: "box",
    layout: "vertical",
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
    contents: [
      {
        type: "box",
        layout: "horizontal",
        backgroundColor: COLORS.amberBg,
        cornerRadius: "md",
        contents: [
          {
            type: "box",
            layout: "vertical",
            width: "3px",
            backgroundColor: COLORS.amber400,
            contents: [],
          },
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
                    text: `⚔️ ★${String(activeTrial.star)} ${activeTrial.display_name}`,
                    size: "sm",
                    weight: "bold",
                    color: COLORS.textDark,
                    flex: 1,
                  },
                  ...(headerRight ? [headerRight] : []),
                ],
              },
              {
                type: "box",
                layout: "horizontal",
                margin: "sm",
                contents: [
                  { type: "text", text: "進度", size: "xs", color: COLORS.textMuted, flex: 0 },
                  {
                    type: "text",
                    contents: [
                      {
                        type: "span",
                        text: progress.toLocaleString("en-US"),
                        weight: "bold",
                        color: COLORS.amber500,
                        size: "xs",
                      },
                      {
                        type: "span",
                        text: ` / ${requiredExp.toLocaleString("en-US")}`,
                        color: COLORS.textMuted,
                        size: "xs",
                      },
                    ],
                    align: "end",
                  },
                ],
              },
              {
                type: "box",
                layout: "horizontal",
                backgroundColor: COLORS.white,
                height: "5px",
                cornerRadius: "md",
                margin: "xs",
                contents: [
                  {
                    type: "box",
                    layout: "vertical",
                    height: "5px",
                    width: `${String(progressPct)}%`,
                    backgroundColor: COLORS.amber400,
                    cornerRadius: "md",
                    contents: [],
                  },
                ],
              },
              {
                type: "box",
                layout: "horizontal",
                margin: "sm",
                contents: [
                  { type: "text", text: "剩餘", size: "xs", color: COLORS.textMuted, flex: 0 },
                  {
                    type: "text",
                    contents: [
                      {
                        type: "span",
                        text: String(remainingDays),
                        weight: "bold",
                        color: COLORS.amber500,
                        size: "sm",
                      },
                      {
                        type: "span",
                        text: deadlineLabel === null ? " 天" : ` 天 · 至 ${deadlineLabel}`,
                        color: COLORS.textMuted,
                        size: "xs",
                      },
                    ],
                    align: "end",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

function buildTrialReadyCard({
  readyTrial,
  atMaxLevel,
}: {
  readyTrial: ReadyTrial;
  atMaxLevel: boolean;
}): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
    contents: [
      {
        type: "box",
        layout: "horizontal",
        backgroundColor: COLORS.amberBg,
        cornerRadius: "md",
        contents: [
          {
            type: "box",
            layout: "vertical",
            width: "3px",
            backgroundColor: COLORS.amber500,
            contents: [],
          },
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
                    text: `🪄 ★${String(readyTrial.star)} ${readyTrial.display_name} 已通過`,
                    size: "sm",
                    weight: "bold",
                    color: COLORS.textDark,
                    flex: 1,
                  },
                  {
                    type: "text",
                    text: "✓",
                    size: "md",
                    weight: "bold",
                    color: GREEN_ACCENT,
                    flex: 0,
                  },
                ],
              },
              {
                type: "text",
                text: atMaxLevel
                  ? "消費這次通過記錄即可轉生 · 等級歸零，再選一個祝福永久強化"
                  : "通過記錄已保留 · 達 Lv.100 後轉生：等級歸零，再選一個祝福永久強化",
                size: "xs",
                color: COLORS.textMuted,
                wrap: true,
                margin: "xs",
              },
            ],
          },
        ],
      },
    ],
  };
}

/** One bar per blessing, in BLESSING_ICONS order; a ready player's next slot is outlined. */
function buildBlessingGrid(ownedSlugs: readonly string[], isReady: boolean): FlexNode[] {
  const slugs = Object.keys(BLESSING_ICONS);
  const nextSlug = isReady ? slugs.find(slug => !ownedSlugs.includes(slug)) : undefined;
  return slugs.map(slug => ({
    type: "box",
    layout: "vertical",
    height: "4px",
    backgroundColor: ownedSlugs.includes(slug) ? COLORS.amber400 : COLORS.track,
    ...(slug === nextSlug ? { borderColor: COLORS.amber400, borderWidth: "1px" } : {}),
    cornerRadius: "md",
    flex: 1,
    contents: [],
  }));
}

function buildBlessingsSection({
  ownedBlessings,
  isReady,
  isAwakened,
}: {
  ownedBlessings: readonly Blessing[];
  isReady: boolean;
  isAwakened: boolean;
}): FlexNode {
  const ownedSlugs = ownedBlessings.map(b => b.slug);
  const ownedCount = ownedBlessings.length;

  let counterText: FlexNode;
  if (isAwakened) {
    counterText = {
      type: "text",
      contents: [
        {
          type: "span",
          text: `✓ ${String(ownedCount)}`,
          weight: "bold",
          color: GREEN_ACCENT,
          size: "sm",
        },
        {
          type: "span",
          text: ` / ${String(TOTAL_BLESSINGS)}  ·  全收集`,
          color: COLORS.amber500,
          size: "xs",
          weight: "bold",
        },
      ],
      align: "end",
      flex: 0,
    };
  } else if (ownedCount === 0) {
    counterText = {
      type: "text",
      contents: [
        { type: "span", text: "0", weight: "bold", color: COLORS.textMuted, size: "sm" },
        {
          type: "span",
          text: ` / ${String(TOTAL_BLESSINGS)}`,
          color: COLORS.textMuted,
          size: "xs",
        },
      ],
      align: "end",
      flex: 0,
    };
  } else {
    const tail = isReady ? "  ·  下一個 +1" : "";
    counterText = {
      type: "text",
      contents: [
        {
          type: "span",
          text: String(ownedCount),
          weight: "bold",
          color: COLORS.amber500,
          size: "sm",
        },
        {
          type: "span",
          text: ` / ${String(TOTAL_BLESSINGS)}${tail}`,
          color: COLORS.textMuted,
          size: "xs",
        },
      ],
      align: "end",
      flex: 0,
    };
  }

  const grid = {
    type: "box",
    layout: "horizontal",
    spacing: "xs",
    margin: "sm",
    contents: buildBlessingGrid(ownedSlugs, isReady),
  };

  let listOrEmpty: FlexNode;
  if (ownedCount === 0) {
    listOrEmpty = {
      type: "text",
      text: "○ 尚未獲得任何祝福",
      size: "xs",
      color: COLORS.textMuted,
      margin: "sm",
      align: "center",
    };
  } else if (isAwakened) {
    // grouped 3 + 3 + 1 layout
    const rows: FlexNode[] = [];
    for (let i = 0; i < ownedBlessings.length; i += 3) {
      const group = ownedBlessings.slice(i, i + 3);
      const isLastSingleRow = group.length === 1 && i === ownedBlessings.length - 1;
      const groupText = group.map(b => `${blessingIcon(b.slug)} ${b.display_name}`).join("  ");
      const contents: FlexNode[] = [
        {
          type: "text",
          text: "✓",
          size: "xs",
          color: GREEN_ACCENT,
          weight: "bold",
          flex: 0,
        },
        {
          type: "text",
          text: groupText,
          size: "xs",
          color: COLORS.textDark,
          weight: "bold",
          flex: isLastSingleRow ? 0 : 1,
          ...(isLastSingleRow ? {} : { wrap: true }),
        },
      ];
      if (isLastSingleRow) {
        contents.push({
          type: "text",
          text: "全部祝福已永久生效",
          size: "xs",
          color: COLORS.textMuted,
          flex: 1,
          align: "end",
        });
      }
      rows.push({ type: "box", layout: "baseline", spacing: "sm", contents });
    }
    listOrEmpty = {
      type: "box",
      layout: "vertical",
      spacing: "xs",
      margin: "sm",
      contents: rows,
    };
  } else {
    listOrEmpty = {
      type: "box",
      layout: "vertical",
      spacing: "xs",
      margin: "sm",
      contents: ownedBlessings.map(b => ({
        type: "box",
        layout: "baseline",
        spacing: "sm",
        contents: [
          { type: "text", text: "✓", size: "xs", color: GREEN_ACCENT, weight: "bold", flex: 0 },
          {
            type: "text",
            text: `${blessingIcon(b.slug)} ${b.display_name}`,
            size: "xs",
            color: COLORS.textDark,
            weight: "bold",
            flex: 0,
          },
          {
            type: "text",
            text: BLESSING_SHORT_DESC[b.slug] ?? b.display_name,
            size: "xs",
            color: COLORS.textMuted,
            flex: 1,
          },
        ],
      })),
    };
  }

  return {
    type: "box",
    layout: "vertical",
    paddingStart: "lg",
    paddingEnd: "lg",
    paddingTop: "md",
    contents: [
      {
        type: "box",
        layout: "horizontal",
        alignItems: "center",
        contents: [
          {
            type: "text",
            text: "祝福收集",
            size: "xs",
            color: COLORS.textMuted,
            flex: 1,
            gravity: "center",
          },
          counterText,
        ],
      },
      grid,
      listOrEmpty,
    ],
  };
}

function buildFooter({
  scenario,
  liffUri,
  liffUriSummary = liffUri,
  atMaxLevel,
}: {
  scenario: Scenario;
  liffUri: string;
  liffUriSummary: string | undefined;
  atMaxLevel: boolean;
}): FlexNode {
  if (scenario === "honeymoon" || scenario === "between") {
    return {
      type: "box",
      layout: "vertical",
      paddingAll: "lg",
      paddingTop: "md",
      contents: [
        {
          type: "box",
          layout: "vertical",
          backgroundColor: COLORS.track,
          cornerRadius: "md",
          paddingTop: "md",
          paddingBottom: "md",
          contents: [
            {
              type: "text",
              text: "達 Lv.100 解鎖試煉",
              size: "sm",
              color: COLORS.textMuted,
              weight: "bold",
              align: "center",
            },
          ],
        },
      ],
    };
  }

  if (scenario === "ready") {
    // Passed the trial but not yet Lv.100: prestige() will reject (NOT_LEVEL_100),
    // so don't offer the actionable CTA — point them at the remaining level grind.
    if (!atMaxLevel) {
      return {
        type: "box",
        layout: "vertical",
        paddingAll: "lg",
        paddingTop: "md",
        contents: [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: COLORS.track,
            cornerRadius: "md",
            paddingTop: "md",
            paddingBottom: "md",
            contents: [
              {
                type: "text",
                text: "達 Lv.100 即可轉生",
                size: "sm",
                color: COLORS.textMuted,
                weight: "bold",
                align: "center",
              },
            ],
          },
        ],
      };
    }
    return {
      type: "box",
      layout: "vertical",
      paddingAll: "lg",
      paddingTop: "md",
      contents: [
        {
          type: "box",
          layout: "vertical",
          backgroundColor: COLORS.amber400,
          cornerRadius: "md",
          paddingTop: "md",
          paddingBottom: "md",
          action: { type: "uri", label: "立即轉生", uri: liffUri },
          contents: [
            {
              type: "text",
              text: "🪄 立即轉生",
              size: "sm",
              color: COLORS.textDark,
              weight: "bold",
              align: "center",
            },
          ],
        },
      ],
    };
  }

  if (scenario === "awakened") {
    return {
      type: "box",
      layout: "vertical",
      paddingAll: "lg",
      paddingTop: "md",
      contents: [
        {
          type: "box",
          layout: "vertical",
          backgroundColor: COLORS.cyanBg,
          cornerRadius: "md",
          paddingTop: "md",
          paddingBottom: "md",
          action: { type: "uri", label: "了解祝福組合", uri: liffUriSummary },
          contents: [
            {
              type: "text",
              text: "了解祝福組合",
              size: "sm",
              color: COLORS.cyan700,
              weight: "bold",
              align: "center",
            },
          ],
        },
      ],
    };
  }

  // active trial
  return {
    type: "box",
    layout: "vertical",
    paddingAll: "lg",
    paddingTop: "md",
    contents: [
      {
        type: "box",
        layout: "vertical",
        backgroundColor: COLORS.cyanBg,
        cornerRadius: "md",
        paddingTop: "md",
        paddingBottom: "md",
        action: { type: "uri", label: "了解試煉詳情", uri: liffUri },
        contents: [
          {
            type: "text",
            text: "了解試煉詳情",
            size: "sm",
            color: COLORS.cyan700,
            weight: "bold",
            align: "center",
          },
        ],
      },
    ],
  };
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
  const { activeTrial, readyTrial } = input;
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

  const flagText = buildFlag({
    scenario,
    prestigeCount: input.prestigeCount,
    activeTrial,
    atMaxLevel,
  });

  const heroLevelDisplay = (() => {
    if (isAwakened) return "✨ 覺醒者";
    if (readyAtMax) return "Lv.100 MAX";
    return `Lv.${String(input.level)}`;
  })();

  const hero = buildHeroExplicit({
    displayName: input.displayName,
    pictureUrl: input.pictureUrl,
    flagText,
    expCurrent: input.expCurrent,
    expNext: input.expNext,
    expRate: input.expRate,
    levelText: heroLevelDisplay,
    isReady,
    isAwakened,
    readyAtMax,
  });

  const sections: FlexNode[] = [hero];

  if (scenario === "honeymoon") {
    sections.push(buildHoneymoonChip());
  } else if (scenario === "active" && activeTrial) {
    sections.push(
      buildTrialActiveCard({
        activeTrial,
        progress: input.activeTrialProgress,
        remainingDays: input.activeTrialRemainingDays ?? 0,
        deadlineLabel: input.activeTrialDeadlineLabel,
      })
    );
  } else if (scenario === "ready" && readyTrial) {
    sections.push(buildTrialReadyCard({ readyTrial, atMaxLevel }));
  } else if (scenario === "awakened") {
    sections.push(buildAwakenedChip());
  }

  sections.push(
    buildBlessingsSection({
      ownedBlessings: input.ownedBlessings,
      isReady,
      isAwakened,
    })
  );

  sections.push(
    buildFooter({
      scenario,
      liffUri: input.liffUri,
      liffUriSummary: input.liffUriSummary,
      atMaxLevel,
    })
  );

  return {
    altText: `${nameOf(input.displayName)} 的轉生狀態`,
    contents: {
      type: "bubble",
      size: "mega",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "none",
        paddingAll: "none",
        contents: sections,
      },
    },
  };
}

// Hero builder takes pre-resolved level text so it doesn't need to recompute
function buildHeroExplicit({
  displayName,
  pictureUrl,
  flagText,
  expCurrent,
  expNext,
  expRate,
  levelText,
  isReady,
  isAwakened,
  readyAtMax,
}: Pick<PrestigeStatusCard, "displayName" | "pictureUrl" | "expCurrent" | "expNext" | "expRate"> & {
  flagText: string | null;
  levelText: string;
  isReady: boolean;
  isAwakened: boolean;
  readyAtMax: boolean;
}): FlexNode {
  const avatarBorder = isReady || isAwakened ? COLORS.amber400 : COLORS.white;

  let levelPillBg = COLORS.amber400;
  let levelPillFg = COLORS.textDark;
  if (isAwakened) {
    levelPillBg = COLORS.textDark;
    levelPillFg = COLORS.amber400;
  }

  const isMax = expNext === 0 && expCurrent > 0;
  const expText = readyAtMax
    ? `MAX · ${humanNumber(expCurrent)} / ${humanNumber(expCurrent === 0 ? expNext : expCurrent)}`
    : isMax
      ? "MAX"
      : `${humanNumber(expCurrent)} / ${humanNumber(expNext)}`;
  const clampedRate = readyAtMax ? 100 : Math.max(0, Math.min(100, expRate));

  const heroBg = isAwakened
    ? {
        type: "linearGradient",
        angle: "135deg",
        startColor: COLORS.cyan700,
        centerColor: COLORS.cyan600,
        centerPosition: "55%",
        endColor: COLORS.amber500,
      }
    : {
        type: "linearGradient",
        angle: "135deg",
        startColor: COLORS.cyan700,
        endColor: COLORS.cyan600,
      };

  const flagRow =
    flagText !== null
      ? {
          type: "text",
          text: flagText,
          size: "xs",
          color: COLORS.amber300,
          weight: "bold",
          margin: "xs",
          wrap: true,
        }
      : null;

  return {
    type: "box",
    layout: "vertical",
    paddingAll: "lg",
    background: heroBg,
    backgroundColor: COLORS.cyan700,
    contents: [
      {
        type: "box",
        layout: "horizontal",
        spacing: "md",
        alignItems: "center",
        contents: [
          buildAvatar(pictureUrl, avatarBorder),
          {
            type: "box",
            layout: "vertical",
            flex: 1,
            contents: [
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                alignItems: "center",
                contents: [
                  {
                    type: "text",
                    text: nameOf(displayName),
                    weight: "bold",
                    size: "md",
                    color: COLORS.white,
                    flex: 1,
                    gravity: "center",
                  },
                  buildLevelPill({ text: levelText, bg: levelPillBg, fg: levelPillFg }),
                ],
              },
              ...(flagRow ? [flagRow] : []),
            ],
          },
        ],
      },
      {
        type: "box",
        layout: "horizontal",
        margin: "md",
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
      },
      {
        type: "box",
        layout: "horizontal",
        backgroundColor: COLORS.whiteOverlay,
        height: "7px",
        cornerRadius: "md",
        margin: "xs",
        contents: [
          {
            type: "box",
            layout: "vertical",
            height: "7px",
            width: `${String(clampedRate)}%`,
            backgroundColor: COLORS.amber400,
            cornerRadius: "md",
            contents: [],
          },
        ],
      },
    ],
  };
}

// Exposed for unit tests.
export const _internal = { resolveScenario, buildFlag, formatTrialRestriction };
