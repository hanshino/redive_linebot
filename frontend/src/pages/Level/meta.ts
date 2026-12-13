import {
  FlameIcon,
  LanguagesIcon,
  MessageCircleHeartIcon,
  ShieldIcon,
  SproutIcon,
  WavesIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react";
import type { RestrictionMeta, RewardMeta } from "@/types/api";

// 試煉、祝福、天氣的顯示文字。名稱與說明以 API 為準，這裡只翻譯機器格式。

const pct = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;

export function restrictionText(m: RestrictionMeta) {
  switch (m?.type) {
    case "xp_multiplier":
      return `期間經驗 ×${m.value}`;
    case "cooldown_shift_multiplier":
      return "期間冷卻變長";
    case "group_bonus_disabled":
      return "期間沒有群組加成";
    default:
      return null;
  }
}

export function rewardText(m: RewardMeta) {
  switch (m?.type) {
    case "permanent_xp_multiplier":
      return `永久經驗 +${pct(m.value ?? 0)}`;
    case "cooldown_tier_override":
      return "永久縮短冷卻";
    case "group_bonus_double":
      return "永久群組加成翻倍";
    case "trigger_achievement":
      return "解鎖「啟程」成就";
    default:
      return null;
  }
}

export const BLESSING_ICONS: Record<string, LucideIcon> = {
  language_gift: LanguagesIcon,
  swift_tongue: ZapIcon,
  ember_afterglow: FlameIcon,
  whispering: MessageCircleHeartIcon,
  rhythm_spring: WavesIcon,
  star_guard: ShieldIcon,
  greenhouse: SproutIcon,
};

export const BUILD_NAMES: Record<string, string> = {
  blessing_breeze: "疾風之道",
  blessing_torrent: "洪流之道",
  blessing_temperature: "溫度兼融",
  blessing_solitude: "孤獨之道",
};

/** 天氣效果 → 一句話；看不懂的效果不顯示 */
export function weatherEffectTexts(effects: Record<string, unknown> | undefined) {
  const out: string[] = [];
  const n = (k: string) => (typeof effects?.[k] === "number" ? (effects[k] as number) : null);
  const signed = (v: number) => (v >= 1 ? `+${pct(v - 1)}` : `−${pct(1 - v)}`);
  const raw = n("raw_xp_mult");
  if (raw != null) out.push(`原始經驗 ${signed(raw)}`);
  const eff = n("effective_xp_mult");
  if (eff != null) out.push(`實得經驗 ${signed(eff)}`);
  const cd = n("cooldown_required_mult");
  if (cd != null) out.push(cd > 1 ? `冷卻多 ${pct(cd - 1)}` : `冷卻少 ${pct(1 - cd)}`);
  const gb = n("group_bonus_mult");
  if (gb != null) out.push(`群組加成 ${signed(gb)}`);
  if (effects?.silence_burst) out.push("隔很久的第一句加倍");
  if (n("exp_to_stone_rate")) out.push("經驗換成女神石");
  return out;
}

/** "剩 3 天" / "剩 5 小時" / "剩 12 分鐘"；過期回 null */
export function timeLeft(iso: string, now: number) {
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return null;
  if (ms >= 86400000) return `剩 ${Math.floor(ms / 86400000)} 天`;
  if (ms >= 3600000) return `剩 ${Math.floor(ms / 3600000)} 小時`;
  return `剩 ${Math.max(1, Math.floor(ms / 60000))} 分鐘`;
}
