import {
  BackpackIcon,
  GemIcon,
  HeartHandshakeIcon,
  MedalIcon,
  SparklesIcon,
  type LucideIcon,
} from "lucide-react";
import { BUILD_NAMES } from "@/pages/Level/meta";
import type {
  CountRankRow,
  GodStoneRankRow,
  LevelRankRow,
  MyRanks,
  SupportMe,
  SupportRankRow,
} from "@/types/api";

export type BoardKey = "level" | "gacha" | "godStone" | "achievement" | "support";

export interface Board {
  key: BoardKey;
  label: string;
  icon: LucideIcon;
  /** 我沒上榜時的一句話 */
  absent: string;
}

// 舊版 /rankings 的分頁鍵沿用為 ?tab= 的值，深連結不必改
export const BOARDS: Board[] = [
  { key: "level", label: "等級", icon: SparklesIcon, absent: "在群組說話累積經驗就會上榜" },
  { key: "gacha", label: "收集", icon: BackpackIcon, absent: "還沒收集到角色" },
  { key: "godStone", label: "女神石", icon: GemIcon, absent: "還沒有女神石" },
  { key: "achievement", label: "成就", icon: MedalIcon, absent: "還沒解鎖成就" },
  { key: "support", label: "支持", icon: HeartHandshakeIcon, absent: "" },
];

export const boardOf = (tab: string | null): BoardKey =>
  BOARDS.find(b => b.key === tab)?.key ?? "level";

/** 畫面用的一列 */
export interface Row {
  rank: number;
  name: string;
  pictureUrl: string | null;
  /** 排序用的分數（同分並列、認「我」用） */
  score: number;
  value: string;
  sub?: string;
}

/** 我在這一榜的位置；null = 沒上榜 */
export interface Mine {
  rank: number;
  score: number;
  value: string;
}

const stones = (n: number) => `◆${n.toLocaleString()}`;

// 同分同名次（1, 2, 2, 4）：跟後端算「我」的名次用同一套規則
function competition<T>(rows: T[], score: (r: T) => number) {
  let prev = NaN;
  let rank = 0;
  return rows.map((r, i) => {
    const s = score(r);
    if (s !== prev) rank = i + 1;
    prev = s;
    return { r, s, rank };
  });
}

export function levelRows(data: LevelRankRow[]): Row[] {
  return data.map(d => ({
    rank: d.rank,
    name: d.displayName,
    pictureUrl: d.pictureUrl ?? null,
    score: d.experience,
    value: `Lv.${d.level}`,
    sub:
      [
        d.awakened ? "已覺醒" : d.prestigeCount > 0 ? `轉生 ${d.prestigeCount} 次` : null,
        d.buildTag ? BUILD_NAMES[`blessing_${d.buildTag}`] : null,
      ]
        .filter(Boolean)
        .join("，") || undefined,
  }));
}

export function countRows(data: CountRankRow[], unit: string): Row[] {
  return competition(data, d => Number(d.cnt)).map(({ r, s, rank }) => ({
    rank,
    name: r.displayName,
    pictureUrl: r.pictureUrl ?? null,
    score: s,
    value: `${s.toLocaleString()} ${unit}`,
  }));
}

export function stoneRows(data: GodStoneRankRow[]): Row[] {
  return competition(data, d => Number(d.amount)).map(({ r, s, rank }) => ({
    rank,
    name: r.displayName,
    pictureUrl: r.pictureUrl ?? null,
    score: s,
    value: stones(s),
  }));
}

export function supportRows(data: SupportRankRow[]): Row[] {
  return data.map(d => ({
    rank: d.rank,
    name: d.display_name,
    pictureUrl: d.picture_url ?? null,
    score: d.months,
    value: `${d.months} 個月`,
  }));
}

export function mineOf(key: BoardKey, me: MyRanks | null, support: SupportMe | null): Mine | null {
  if (key === "support") {
    if (!support?.has_support || support.hidden || support.rank === null) return null;
    return { rank: support.rank, score: support.months, value: `${support.months} 個月` };
  }
  if (!me) return null;
  if (key === "level") {
    const m = me.level;
    return m && { rank: m.rank, score: m.experience, value: `Lv.${m.level}` };
  }
  const m = me[key];
  if (!m) return null;
  const value =
    key === "godStone"
      ? stones(m.value)
      : `${m.value.toLocaleString()} ${key === "gacha" ? "隻" : "個"}`;
  return { rank: m.rank, score: m.value, value };
}

/** 這一列是不是我：名次與分數都對上才算（同名次的並列者不會被誤認） */
export const isMine = (row: Row, mine: Mine | null) =>
  !!mine && row.rank === mine.rank && row.score === mine.score;
