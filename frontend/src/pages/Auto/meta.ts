import type { AutoHistoryItem, AutoMatchDay, GachaMode, Hand } from "@/types/api";

export const HAND: Record<Hand, string> = { rock: "石頭", paper: "布", scissors: "剪刀" };

export const GACHA_MODES: { key: GachaMode; label: string }[] = [
  { key: "normal", label: "普通" },
  { key: "pickup", label: "消耗" },
  { key: "ensure", label: "保證" },
  { key: "europe", label: "歐洲" },
];

const H8 = 8 * 3600 * 1000;

/** DATE 欄位序列化成台北午夜的 ISO（或純日期字串）→ 台北日期 YYYY-MM-DD */
export const taipeiDate = (iso: string) =>
  new Date(new Date(iso).getTime() + H8).toISOString().slice(0, 10);

export const shortDate = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

/** 距離下一個台北 21:00 的毫秒數 */
export function msTo21(now: number) {
  const t = new Date(now + H8);
  const target = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), 21) - H8;
  return target > now ? target - now : target + 86400000 - now;
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
};

export const stones = (n: number) => `◆${n.toLocaleString()}`;

const RESULT = { win: "勝", lose: "負", draw: "平手" } as const;

/** 自動配對那一晚：一個短標籤＋一句話 */
export function matchSummary(day: AutoMatchDay): { chip: string; text: string; win?: boolean } {
  const m = day.match;
  if (day.status === "completed" && m) {
    const s = m.settlement;
    const name =
      !m.opponent.displayName || m.opponent.displayName === "unknown"
        ? "未知玩家"
        : m.opponent.displayName;
    const net =
      s.betAmount > 0
        ? m.result === "win"
          ? `，+${stones(s.betAmount - s.fee)}`
          : m.result === "lose"
            ? `，−${stones(s.betAmount)}`
            : "，下注退回"
        : "";
    return {
      chip: RESULT[m.result],
      text: `${HAND[m.choice]}對${HAND[m.opponentChoice]}，對手 ${name}${net}`,
      win: m.result === "win",
    };
  }
  const key = `${day.status}:${day.reason}`;
  const map: Record<string, [string, string]> = {
    "bye:no_opponent": ["輪空", "沒配到對手，不扣女神石，下一場優先配對"],
    "failed:match_failed": ["沒完成", "這一場沒完成，不扣女神石"],
    "failed:not_started": ["還沒結算", "還沒有結算結果"],
    "failed:result_unavailable": ["暫無資料", "結算資料暫時讀不到，晚點再看"],
    "not_executed:run_not_executed": ["沒跑", "這次沒有執行配對，不會補跑"],
    "not_executed:not_in_run": ["沒排入", "這次沒有排入配對"],
    "not_executed:not_participating": ["沒開", "開啟後下一個 21:00 就會配對"],
  };
  const [chip, text] = map[key] ?? ["未知", "目前無法顯示這一場的狀態"];
  return { chip, text };
}

type GachaItem = Extract<AutoHistoryItem, { type: "gacha" }>;

export function gachaSummary(g: GachaItem): { chip: string; text: string } {
  if (g.status === "skipped") return { chip: "略過", text: "抽卡次數已經先用完了" };
  if (g.status === "failed") return { chip: "失敗", text: "這次沒抽成，不扣女神石" };
  const r = g.summary.reward_summary;
  if (!r) return { chip: "完成", text: `抽了 ${g.summary.pulls_made} 次` };
  const parts = [
    r.rareCount["3"] ? `${r.rareCount["3"]} 彩` : "",
    r.rareCount["2"] ? `${r.rareCount["2"]} 金` : "",
    r.rareCount["1"] ? `${r.rareCount["1"]} 銀` : "",
  ].filter(Boolean);
  const fallback =
    r.fallback_reason === "insufficient_stone"
      ? "，女神石不夠的那幾輪改成普通抽"
      : r.fallback_reason === "europe_unavailable"
        ? "，歐洲活動結束，改成普通抽"
        : "";
  return {
    chip: "完成",
    text:
      (parts.join("、") || `抽了 ${g.summary.pulls_made} 次`) +
      (r.newCharactersCount ? `，新角 ${r.newCharactersCount}` : "") +
      fallback,
  };
}
