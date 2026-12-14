// Standalone-CLI dotenv preload: must run before util/mysql reads process.env.
if (require.main === module) {
  require("dotenv").config({ path: require("path").resolve(__dirname, "../../.env") });
}
const mysql = require("../src/util/mysql");

// Builds every user's year-in-review into year_recap. Run by hand, re-runnable (upsert):
//   node bin/YearRecapBuild.js 2026 --dry-run   # print counts + one sample, write nothing
//   node bin/YearRecapBuild.js 2026
// Dates are compared on the app connection, which is pinned to +08:00 (see util/mysql.js).

const MIN_CHAT_DAYS = 7;
const MIN_PULLS_FOR_LUCK = 100;
const WIN = 1;
const LOSE = 2;
// Order is the tie-break for the highlight card.
const HIGHLIGHT_KEYS = ["chat", "gacha", "janken", "signin", "achievements", "race"];

const num = v => Number(v) || 0;
const dayNo = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86400000;

function groupByUser(rows) {
  const map = new Map();
  for (const row of rows) {
    if (!map.has(row.user_id)) map.set(row.user_id, []);
    map.get(row.user_id).push(row);
  }
  return map;
}

const top = rows => rows.reduce((a, b) => (num(b.c) > num(a.c) ? b : a));

/** @param {{d: string, msg_count: number}[]} days one user's active days, ascending */
function summarizeChat(days) {
  let messages = 0;
  let longestStreak = 0;
  let run = 0;
  let prev = null;
  let peak = days[0];
  for (const day of days) {
    const n = dayNo(day.d);
    run = n === prev + 1 ? run + 1 : 1;
    prev = n;
    longestStreak = Math.max(longestStreak, run);
    messages += num(day.msg_count);
    if (num(day.msg_count) > num(peak.msg_count)) peak = day;
  }
  return {
    messages,
    activeDays: days.length,
    longestStreak,
    peakDate: peak.d,
    peakMessages: num(peak.msg_count),
  };
}

/** Draws neither extend nor break a streak. */
function maxWinStreak(results) {
  let best = 0;
  let run = 0;
  for (const result of results) {
    if (result === WIN) best = Math.max(best, ++run);
    else if (result === LOSE) run = 0;
  }
  return best;
}

/** Map<id, score> → Map<id, 0-99>: the share of entries scoring strictly lower. */
function percentiles(scores) {
  const sorted = [...scores.values()].sort((a, b) => a - b);
  const out = new Map();
  for (const [id, score] of scores) {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < score) lo = mid + 1;
      else hi = mid;
    }
    out.set(id, Math.floor((lo / sorted.length) * 100));
  }
  return out;
}

/** Pure: fetched rows in, Map<userId, payload> out. Sections a user has no data for are absent. */
function assemble(raw) {
  const recaps = new Map();
  const of = userId => {
    if (!recaps.has(userId)) recaps.set(userId, {});
    return recaps.get(userId);
  };

  for (const [userId, days] of groupByUser(raw.chatDays)) of(userId).chat = summarizeChat(days);

  for (const l of raw.lateNights) {
    const chat = recaps.get(l.user_id)?.chat;
    if (chat) chat.lateNights = num(l.c);
  }

  for (const [userId, rows] of groupByUser(raw.keywords)) {
    of(userId).keywords = rows.map(r => ({ keyword: r.keyword, count: num(r.c) }));
  }

  const pool = new Map(raw.pool.map(p => [p.ID, p]));
  for (const g of raw.gacha) {
    const pulls = num(g.pulls);
    const rainbow = num(g.rainbow);
    of(g.user_id).gacha = { pulls, rainbow, rainbowRate: pulls ? rainbow / pulls : 0 };
  }
  for (const f of raw.favorites) {
    const gacha = recaps.get(f.user_id)?.gacha;
    const character = pool.get(f.character_id);
    if (gacha && character) {
      gacha.favorite = { name: character.Name, image: character.HeadImage_Url, count: num(f.c) };
    }
  }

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
    if (janken) janken.favoriteChoice = top(rows).choice;
  }
  for (const [userId, rows] of groupByUser(raw.jankenOpponents)) {
    const janken = recaps.get(userId)?.janken;
    const nemesis = top(rows);
    if (janken) janken.nemesis = { name: nemesis.display_name, matches: num(nemesis.c) };
  }

  for (const s of raw.signin) of(s.user_id).signin = { days: num(s.days), makeup: num(s.makeup) };

  const owners = new Map(raw.achievementOwners.map(r => [r.achievement_id, num(r.c)]));
  const meta = new Map(raw.achievements.map(a => [a.id, a]));
  for (const [userId, rows] of groupByUser(raw.achievementUnlocks)) {
    const rarestId = rows
      .map(r => r.achievement_id)
      .reduce((a, b) => (owners.get(b) < owners.get(a) ? b : a));
    const rarest = meta.get(rarestId);
    of(userId).achievements = {
      unlocked: rows.length,
      rarest: rarest && { name: rarest.name, icon: rarest.icon, owners: owners.get(rarestId) },
    };
  }

  for (const p of raw.prestige) of(p.user_id).prestige = { count: num(p.c) };

  for (const r of raw.race) {
    of(r.user_id).race = {
      bets: num(r.bets),
      hits: num(r.hits),
      maxPayout: num(r.maxPayout),
      net: num(r.net),
    };
  }

  // Drop low-activity users before ranking, so percentiles compare recap holders with each other
  // rather than with everyone who ever unlocked one achievement.
  for (const [userId, recap] of recaps) {
    const eligible =
      recap.chat?.activeDays >= MIN_CHAT_DAYS || recap.gacha || recap.janken || recap.race;
    if (!eligible) recaps.delete(userId);
  }

  const rank = (key, score, field = "percentile", eligible = () => true) => {
    const scores = new Map();
    for (const [userId, recap] of recaps) {
      if (recap[key] && eligible(recap[key])) scores.set(userId, score(recap[key]));
    }
    for (const [userId, p] of percentiles(scores)) recaps.get(userId)[key][field] = p;
  };
  rank("chat", c => c.messages);
  rank("gacha", g => g.pulls);
  // Luck over a handful of pulls is noise, so only rank players with a real sample.
  rank(
    "gacha",
    g => g.rainbowRate,
    "luckPercentile",
    g => g.pulls >= MIN_PULLS_FOR_LUCK
  );
  rank("janken", j => j.matches);
  rank("signin", s => s.days);
  rank("achievements", a => a.unlocked);
  rank("race", r => r.bets);

  for (const recap of recaps.values()) {
    const key = HIGHLIGHT_KEYS.filter(k => recap[k]).reduce((a, b) =>
      recap[b].percentile > recap[a].percentile ? b : a
    );
    recap.highlight = { key, percentile: recap[key].percentile };
  }

  return recaps;
}

async function fetchRaw(year) {
  const range = [`${year}-01-01`, `${year + 1}-01-01`];
  const rows = (sql, bindings = range) => mysql.raw(sql, bindings).then(([result]) => result);
  // Both players of every match, as (user_id, choice, opp).
  const jankenSides = `(
    SELECT user_id, p1_choice AS choice, target_user_id AS opp FROM janken_records
      WHERE created_at >= ? AND created_at < ?
    UNION ALL
    SELECT target_user_id, p2_choice, user_id FROM janken_records
      WHERE created_at >= ? AND created_at < ?
  ) s`;
  const twice = [...range, ...range];

  const [
    chatDays,
    lateNights,
    keywords,
    gacha,
    favorites,
    pool,
    jankenResults,
    jankenChoices,
    jankenOpponents,
    signin,
    achievementUnlocks,
    achievementOwners,
    achievements,
    prestige,
    race,
  ] = await Promise.all([
    rows(
      `SELECT user_id, DATE_FORMAT(date, '%Y-%m-%d') AS d, msg_count FROM chat_exp_daily
        WHERE date >= ? AND date < ? AND msg_count > 0 ORDER BY user_id, date`
    ),
    // chat_exp_events is pruned after 30 days, so this only ever covers the last month before the
    // build. ts is a Taipei-local DATETIME.
    rows(
      `SELECT user_id, COUNT(DISTINCT DATE(ts)) AS c FROM chat_exp_events
        WHERE ts >= ? AND ts < ? AND HOUR(ts) BETWEEN 2 AND 4 GROUP BY user_id`
    ),
    rows(
      `SELECT user_id, keyword, c FROM (
         SELECT user_id, keyword, SUM(message_count) AS c,
                ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY SUM(message_count) DESC, keyword) AS rn
           FROM topic_daily WHERE stat_date >= ? AND stat_date < ? GROUP BY user_id, keyword
       ) t WHERE rn <= 5 ORDER BY user_id, rn`
    ),
    rows(
      `SELECT user_id, SUM(silver + gold + rainbow) AS pulls, SUM(rainbow) AS rainbow
         FROM gacha_record WHERE created_at >= ? AND created_at < ? GROUP BY user_id`
    ),
    rows(
      `SELECT user_id, character_id, c FROM (
         SELECT user_id, character_id, COUNT(*) AS c,
                ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY COUNT(*) DESC, character_id) AS rn
           FROM gacha_record_detail WHERE star = 3 AND created_at >= ? AND created_at < ?
          GROUP BY user_id, character_id
       ) t WHERE rn = 1`
    ),
    rows("SELECT ID, Name, HeadImage_Url FROM gacha_pool", []),
    rows(
      `SELECT r.user_id, r.result FROM janken_result r
         JOIN janken_records m ON m.id = r.record_id
        WHERE m.created_at >= ? AND m.created_at < ? ORDER BY m.created_at, m.id`
    ),
    rows(
      `SELECT user_id, choice, COUNT(*) AS c FROM ${jankenSides}
        WHERE choice IS NOT NULL GROUP BY user_id, choice`,
      twice
    ),
    rows(
      `SELECT g.user_id, g.c, u.display_name FROM (
         SELECT user_id, opp, COUNT(*) AS c FROM ${jankenSides} GROUP BY user_id, opp
       ) g LEFT JOIN user u ON u.platform_id = g.opp`,
      twice
    ),
    rows(
      `SELECT user_id, COUNT(*) AS days, SUM(source = 'makeup') AS makeup FROM signin_ledger
        WHERE signin_date >= ? AND signin_date < ? GROUP BY user_id`
    ),
    rows(
      "SELECT user_id, achievement_id FROM user_achievements WHERE unlocked_at >= ? AND unlocked_at < ?"
    ),
    rows("SELECT achievement_id, COUNT(*) AS c FROM user_achievements GROUP BY achievement_id", []),
    rows("SELECT id, name, icon FROM achievements", []),
    rows(
      `SELECT user_id, COUNT(*) AS c FROM user_prestige_history
        WHERE prestiged_at >= ? AND prestiged_at < ? GROUP BY user_id`
    ),
    rows(
      `SELECT user_id, COUNT(*) AS bets, SUM(payout > 0) AS hits, MAX(payout) AS maxPayout,
              SUM(payout) - SUM(amount) AS net
         FROM race_bet WHERE created_at >= ? AND created_at < ? GROUP BY user_id`
    ),
  ]);

  return {
    chatDays,
    lateNights,
    keywords,
    gacha,
    favorites,
    pool,
    jankenResults,
    jankenChoices,
    jankenOpponents,
    signin,
    achievementUnlocks,
    achievementOwners,
    achievements,
    prestige,
    race,
  };
}

async function main({ year = new Date().getFullYear(), dryRun = false } = {}) {
  const recaps = assemble(await fetchRaw(year));
  const entries = [...recaps];

  const sections = {};
  for (const [, recap] of entries) {
    for (const key of Object.keys(recap)) sections[key] = (sections[key] || 0) + 1;
  }
  console.log(`[YearRecapBuild] ${year}: ${entries.length} users`, sections);

  if (dryRun) {
    const richest = entries.reduce(
      (a, b) => (Object.keys(b[1]).length > Object.keys(a[1]).length ? b : a),
      entries[0]
    );
    if (richest) console.log(JSON.stringify(richest[1], null, 2));
    return entries.length;
  }

  for (let i = 0; i < entries.length; i += 200) {
    const batch = entries.slice(i, i + 200).map(([userId, payload]) => ({
      user_id: userId,
      year,
      payload: JSON.stringify(payload),
    }));
    await mysql("year_recap")
      .insert(batch)
      .onConflict(["user_id", "year"])
      .merge({ payload: mysql.raw("VALUES(payload)"), updated_at: mysql.fn.now() });
  }
  return entries.length;
}

module.exports = main;
Object.assign(module.exports, { assemble, summarizeChat, maxWinStreak, percentiles });

if (require.main === module) {
  const args = process.argv.slice(2);
  const year = Number(args.find(a => /^\d{4}$/.test(a))) || undefined;
  main({ year, dryRun: args.includes("--dry-run") })
    .then(() => process.exit(0))
    .catch(err => {
      console.error("[YearRecapBuild]", err);
      process.exit(1);
    });
}
