/**
 * What a weather does to chat XP: the `effects` snapshot on its row, copied from config. It is
 * read back from JSON, so each field is checked where it is used.
 */
export interface WeatherEffects {
  readonly exp_to_stone_rate?: unknown;
  readonly exp_to_stone_daily_cap?: unknown;
  readonly silence_burst?: unknown;
  readonly [field: string]: unknown;
}

/** One step of `silence_burst`: the multiplier after a silence of at least `gapMs`. */
export interface SilenceTier {
  gapMs: number;
  mult: number;
}

const EFFECT_LABELS: Readonly<Record<string, string>> = {
  cooldown_required_mult: "冷卻時間需求",
  raw_xp_mult: "原始經驗",
  effective_xp_mult: "最終經驗",
  group_bonus_mult: "群組加成",
  exp_to_stone_rate: "經驗轉女神石",
  silence_burst: "久違發言",
};

function isSilenceTier(value: unknown): value is SilenceTier {
  return (
    typeof value === "object" &&
    value !== null &&
    "gapMs" in value &&
    typeof value.gapMs === "number" &&
    "mult" in value &&
    typeof value.mult === "number"
  );
}

/** The tiers of a `silence_burst` effect, in their config order. */
export function silenceTiers(value: unknown): SilenceTier[] {
  return Array.isArray(value) ? value.filter(isSilenceTier) : [];
}

export function describeEffects(effects: WeatherEffects | null | undefined): string[] {
  return (
    Object.entries(effects ?? {})
      // Safety rail only; do not show the daily mint cap as a weather effect.
      .filter(([field]) => field !== "exp_to_stone_daily_cap")
      .map(([field, value]) => {
        const label = EFFECT_LABELS[field] ?? field;
        // Not a multiplier: it's a conversion ratio (N exp → 1 stone), so the
        // ×-1-as-percentage formatting below would render nonsense (+4900%).
        if (field === "exp_to_stone_rate") return `${label} ${String(value)}:1`;
        if (field === "silence_burst") {
          const top = Math.max(...silenceTiers(value).map(t => t.mult));
          return `${label} 最高 ×${String(top)}`;
        }
        const pct = Math.round((Number(value) - 1) * 100);
        return `${label} ${pct >= 0 ? "+" : ""}${String(pct)}%`;
      })
  );
}
