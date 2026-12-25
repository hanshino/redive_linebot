// Turns the year's fetched rows into one recap per user. Pure: no database, no clock.
import type { RecapSource } from "../../model/yearrecap/YearRecapSource";

const MIN_CHAT_DAYS = 7;
const MIN_PULLS_FOR_LUCK = 100;
const WIN = 1;
const LOSE = 2;
// Order is the tie-break for the highlight card.
const HIGHLIGHT_KEYS = ["chat", "gacha", "janken", "signin", "achievements", "race"] as const;

/** A section that is ranked against the other recap holders'. */
interface Ranked {
  /** 0-99: the share of recap holders scoring strictly lower. */
  percentile?: number;
}

export interface ChatSummary {
  messages: number;
  activeDays: number;
  longestStreak: number;
  /** YYYY-MM-DD */
  peakDate: string;
  peakMessages: number;
}

/** What a user did in a year. Sections they have no data for are absent. */
export interface Recap {
  chat?: ChatSummary & Ranked & { lateNights?: number };
  keywords?: { keyword: string; count: number }[];
  gacha?: Ranked & {
    pulls: number;
    rainbow: number;
    rainbowRate: number;
    favorite?: { name: string; image: string; count: number };
    /** Only over a real sample of pulls. */
    luckPercentile?: number;
  };
  janken?: Ranked & {
    matches: number;
    wins: number;
    loses: number;
    draws: number;
    maxStreak: number;
    favoriteChoice?: string;
    nemesis?: { name: string | null; matches: number };
  };
  signin?: Ranked & { days: number; makeup: number };
  achievements?: Ranked & {
    unlocked: number;
    rarest?: { name: string; icon: string; owners: number | undefined };
  };
  prestige?: { count: number };
  race?: Ranked & { bets: number; hits: number; maxPayout: number; net: number };
  highlight?: { key: (typeof HIGHLIGHT_KEYS)[number]; percentile: number };
}

/** A COUNT or SUM: a decimal string where mysql2 returns one, null over nothing. */
const num = (value: number | string | null): number => Number(value) || 0;

/** The day's number since the epoch, for a YYYY-MM-DD. */
const dayNo = (d: string): number =>
  Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 86400000;

function groupByUser<T extends { user_id: string }>(rows: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const group = map.get(row.user_id);
    if (group) group.push(row);
    else map.set(row.user_id, [row]);
  }
  return map;
}

/** The row with the highest count, the first of them on a tie. */
function top<T extends { c: number | string }>(rows: readonly T[]): T | undefined {
  let best: T | undefined;
  for (const row of rows) {
    if (!best || num(row.c) > num(best.c)) best = row;
  }
  return best;
}

/** @param days one user's active days, ascending */
export function summarizeChat(
  days: readonly { d: string; msg_count: number | string }[]
): ChatSummary {
  let messages = 0;
  let longestStreak = 0;
  let run = 0;
  let prev: number | null = null;
  let peak = { date: "", messages: -1 };
  for (const day of days) {
    const n = dayNo(day.d);
    const count = num(day.msg_count);
    run = prev !== null && n === prev + 1 ? run + 1 : 1;
    prev = n;
    longestStreak = Math.max(longestStreak, run);
    messages += count;
    if (count > peak.messages) peak = { date: day.d, messages: count };
  }
  return {
    messages,
    activeDays: days.length,
    longestStreak,
    peakDate: peak.date,
    peakMessages: peak.messages,
  };
}

/** Draws neither extend nor break a streak. */
export function maxWinStreak(results: readonly number[]): number {
  let best = 0;
  let run = 0;
  for (const result of results) {
    if (result === WIN) best = Math.max(best, ++run);
    else if (result === LOSE) run = 0;
  }
  return best;
}

/** Map<id, score> → Map<id, 0-99>: the share of entries scoring strictly lower. */
export function percentiles<K>(scores: ReadonlyMap<K, number>): Map<K, number> {
  const sorted = [...scores.values()].sort((a, b) => a - b);
  // The first position of a score in the sorted list is how many entries score lower.
  const lower = new Map<number, number>();
  sorted.forEach((score, index) => {
    if (!lower.has(score)) lower.set(score, index);
  });
  return new Map(
    [...scores].map(([id, score]) => [
      id,
      Math.floor(((lower.get(score) ?? 0) / sorted.length) * 100),
    ])
  );
}

/** Hands each section that takes part its percentile among them. */
function rank<T extends object>(
  recaps: ReadonlyMap<string, Recap>,
  sectionOf: (recap: Recap) => T | undefined,
  score: (section: T) => number,
  assign: (section: T, percentile: number) => void
): void {
  const scores = new Map<T, number>();
  for (const recap of recaps.values()) {
    const section = sectionOf(recap);
    if (section) scores.set(section, score(section));
  }
  for (const [section, percentile] of percentiles(scores)) assign(section, percentile);
}

function setPercentile(section: Ranked, percentile: number): void {
  section.percentile = percentile;
}

function isEligible({ chat, gacha, janken, race }: Recap): boolean {
  return (
    (chat !== undefined && chat.activeDays >= MIN_CHAT_DAYS) ||
    gacha !== undefined ||
    janken !== undefined ||
    race !== undefined
  );
}

function highlightOf(recap: Recap): Recap["highlight"] {
  let best: Recap["highlight"];
  for (const key of HIGHLIGHT_KEYS) {
    const percentile = recap[key]?.percentile;
    if (percentile !== undefined && (!best || percentile > best.percentile)) {
      best = { key, percentile };
    }
  }
  return best;
}

function addChat(recaps: Map<string, Recap>, raw: RecapSource): void {
  const of = recapGetter(recaps);
  for (const [userId, days] of groupByUser(raw.chatDays)) of(userId).chat = summarizeChat(days);

  for (const row of raw.lateNights) {
    const chat = recaps.get(row.user_id)?.chat;
    if (chat) chat.lateNights = num(row.c);
  }

  for (const [userId, rows] of groupByUser(raw.keywords)) {
    of(userId).keywords = rows.map(r => ({ keyword: r.keyword, count: num(r.c) }));
  }
}

function addGacha(recaps: Map<string, Recap>, raw: RecapSource): void {
  const of = recapGetter(recaps);
  const pool = new Map(raw.pool.map(character => [character.ID, character]));
  for (const row of raw.gacha) {
    const pulls = num(row.pulls);
    const rainbow = num(row.rainbow);
    of(row.user_id).gacha = { pulls, rainbow, rainbowRate: pulls === 0 ? 0 : rainbow / pulls };
  }
  for (const row of raw.favorites) {
    const gacha = recaps.get(row.user_id)?.gacha;
    const character = pool.get(row.character_id);
    if (gacha && character) {
      gacha.favorite = { name: character.Name, image: character.HeadImage_Url, count: num(row.c) };
    }
  }
}

function addJanken(recaps: Map<string, Recap>, raw: RecapSource): void {
  const of = recapGetter(recaps);
  for (const [userId, rows] of groupByUser(raw.jankenResults)) {
    const results = rows.map(r => r.result);
    const wins = results.filter(r => r === WIN).length;
    const loses = results.filter(r => r === LOSE).length;
    of(userId).janken = {
      matches: results.length,
      wins,
      loses,
      draws: results.length - wins - loses,
      maxStreak: maxWinStreak(results),
    };
  }
  for (const [userId, rows] of groupByUser(raw.jankenChoices)) {
    const janken = recaps.get(userId)?.janken;
    const favorite = top(rows);
    if (janken && favorite) janken.favoriteChoice = favorite.choice;
  }
  for (const [userId, rows] of groupByUser(raw.jankenOpponents)) {
    const janken = recaps.get(userId)?.janken;
    const nemesis = top(rows);
    if (janken && nemesis) {
      janken.nemesis = { name: nemesis.display_name, matches: num(nemesis.c) };
    }
  }
}

function addAchievements(recaps: Map<string, Recap>, raw: RecapSource): void {
  const of = recapGetter(recaps);
  const owners = new Map(raw.achievementOwners.map(r => [r.achievement_id, num(r.c)]));
  const meta = new Map(raw.achievements.map(a => [a.id, a]));
  const ownersOf = (id: number): number => owners.get(id) ?? NaN;
  for (const [userId, rows] of groupByUser(raw.achievementUnlocks)) {
    const rarestId = rows
      .map(r => r.achievement_id)
      .reduce((a, b) => (ownersOf(b) < ownersOf(a) ? b : a));
    const rarest = meta.get(rarestId);
    of(userId).achievements = {
      unlocked: rows.length,
      ...(rarest && {
        rarest: { name: rarest.name, icon: rarest.icon, owners: owners.get(rarestId) },
      }),
    };
  }
}

/** Reads a user's recap, starting an empty one the first time. */
function recapGetter(recaps: Map<string, Recap>): (userId: string) => Recap {
  return userId => {
    const existing = recaps.get(userId);
    if (existing) return existing;
    const recap: Recap = {};
    recaps.set(userId, recap);
    return recap;
  };
}

/** Fetched rows in, user id → recap out. */
export function assemble(raw: RecapSource): Map<string, Recap> {
  const recaps = new Map<string, Recap>();
  const of = recapGetter(recaps);

  addChat(recaps, raw);
  addGacha(recaps, raw);
  addJanken(recaps, raw);
  for (const row of raw.signin) {
    of(row.user_id).signin = { days: num(row.days), makeup: num(row.makeup) };
  }
  addAchievements(recaps, raw);
  for (const row of raw.prestige) of(row.user_id).prestige = { count: num(row.c) };
  for (const row of raw.race) {
    of(row.user_id).race = {
      bets: num(row.bets),
      hits: num(row.hits),
      maxPayout: num(row.maxPayout),
      net: num(row.net),
    };
  }

  // Drop low-activity users before ranking, so percentiles compare recap holders with each other
  // rather than with everyone who ever unlocked one achievement.
  for (const [userId, recap] of recaps) {
    if (!isEligible(recap)) recaps.delete(userId);
  }

  rank(
    recaps,
    r => r.chat,
    c => c.messages,
    setPercentile
  );
  rank(
    recaps,
    r => r.gacha,
    g => g.pulls,
    setPercentile
  );
  // Luck over a handful of pulls is noise, so only rank players with a real sample.
  rank(
    recaps,
    r => (r.gacha && r.gacha.pulls >= MIN_PULLS_FOR_LUCK ? r.gacha : undefined),
    g => g.rainbowRate,
    (gacha, percentile) => {
      gacha.luckPercentile = percentile;
    }
  );
  rank(
    recaps,
    r => r.janken,
    j => j.matches,
    setPercentile
  );
  rank(
    recaps,
    r => r.signin,
    s => s.days,
    setPercentile
  );
  rank(
    recaps,
    r => r.achievements,
    a => a.unlocked,
    setPercentile
  );
  rank(
    recaps,
    r => r.race,
    r => r.bets,
    setPercentile
  );

  for (const recap of recaps.values()) {
    const highlight = highlightOf(recap);
    if (highlight) recap.highlight = highlight;
  }

  return recaps;
}
