#!/usr/bin/env node
/* seed-local: rich LOCAL dev data for the v2 LIFF frontend review.
 * Run:    cd app && SEED_TESTER_ID=U... node scripts/seed-local.js
 * Remove: cd app && SEED_TESTER_ID=U... node scripts/seed-local.js --remove
 * SEED_TESTER_ID is your own LINE userId (GET /api/me); that account gets admin, stones,
 * characters, groups and so on. Refuses to run unless DB_HOST / REDIS_HOST are local.
 * Only touches rows it created: fake users U5eed…, fake groups C5eed…, plus tester rows / race rows
 * recorded in .seed-local-manifest.json next to this file (git-ignored). */
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { createRequire } = require("module");
const APP = path.resolve(__dirname, "..");
const appReq = createRequire(APP + "/package.json");
appReq("dotenv").config({ path: path.join(APP, "../.env"), quiet: true });
if (!["localhost", "127.0.0.1", "mysql"].includes(process.env.DB_HOST))
  throw new Error("refusing: DB_HOST not local");
if (!["localhost", "127.0.0.1", "redis"].includes(process.env.REDIS_HOST))
  throw new Error("refusing: REDIS_HOST not local");
const knex = appReq("knex")(require(path.join(APP, "knexfile.js")));
const MANIFEST = path.join(__dirname, ".seed-local-manifest.json");
const TESTER = process.env.SEED_TESTER_ID;
if (!/^U[a-f0-9]{32}$/.test(TESTER || ""))
  throw new Error("set SEED_TESTER_ID to your LINE userId (U + 32 hex)");
const TAG = "seed-local";
const REMOVE = process.argv.includes("--remove");

// ---------- deterministic rng ----------
let _s = 20261214;
const rnd = () => {
  _s |= 0;
  _s = (_s + 0x6d2b79f5) | 0;
  let t = Math.imul(_s ^ (_s >>> 15), 1 | _s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = a => a[Math.floor(rnd() * a.length)];
const shuffle = a => {
  const c = [...a];
  for (let i = c.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [c[i], c[j]] = [c[j], c[i]];
  }
  return c;
};
const uuid = () => crypto.randomUUID();

// ---------- time ----------
const NOW = new Date();
const at = (daysAgo, h = 12, m = 0, s = 0) => {
  const d = new Date(NOW);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(h, m, s, 0);
  return d;
};
const minsAgo = n => new Date(NOW.getTime() - n * 60000);
const ymd = d => {
  const p = n => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
};
const TODAY = ymd(NOW);

// ---------- ids ----------
const fakeUser = n => "U5eed" + "0".repeat(26) + n.toString(16).padStart(2, "0");
const fakeGroup = s => "C5eed" + "0".repeat(26) + s;
const AV = id => "https://chieru.hanshino.dev/assets/units/head/" + id + ".png";
const NAMES = [
  "草莓大福",
  "抹茶拿鐵",
  "焦糖布丁",
  "可可亞",
  "鬆餅騎士",
  "星野夜空",
  "白玉湯圓",
  "夏日汽水",
  "薄荷糖",
  "珍珠奶茶",
  "蜜桃烏龍",
  "栗子蒙布朗",
  "黑糖粉粿",
  "檸檬塔",
  "芋頭西米露",
  "杏仁豆腐",
  "紅豆餅",
  "楓糖鬆餅",
  "蛋黃酥",
  "牛奶糖",
  "布朗尼",
  "提拉米蘇",
  "雪花冰",
  "鳳梨酥",
];
const UNIT_IDS = [
  100161, 100261, 100361, 100461, 100561, 100661, 100761, 100861, 100961, 101061, 101161, 101261,
  101361, 101461, 101561, 101661, 101761, 101861, 102061, 102161, 102261, 102361, 102561, 102661,
];
const FAKES = NAMES.map((name, i) => ({ id: fakeUser(i + 1), name, pic: AV(UNIT_IDS[i]) }));
const GROUPS = [
  {
    id: fakeGroup("a1"),
    name: "布丁屋總部",
    pic: AV(105961),
    members: FAKES.slice(0, 14).map(f => f.id),
    left: [FAKES[14].id, FAKES[15].id],
  },
  {
    id: fakeGroup("a2"),
    name: "鬆餅騎士團・戰隊",
    pic: AV(101261),
    members: FAKES.slice(4, 15).map(f => f.id),
    left: [FAKES[20].id],
  },
  {
    id: fakeGroup("a3"),
    name: "深夜閒聊室",
    pic: AV(102861),
    members: FAKES.slice(15, 24).map(f => f.id),
    left: [],
  },
];
const FAKE_LIKE = "U5eed" + "0".repeat(26) + "%";
const GROUP_LIKE = "C5eed" + "0".repeat(26) + "%";

// ---------- manifest (tester-owned / shared-table rows we created) ----------
let manifest = fs.existsSync(MANIFEST)
  ? JSON.parse(fs.readFileSync(MANIFEST, "utf8"))
  : { rows: [], restore: [] };
const track = (table, where) => manifest.rows.push({ table, where });
async function ins(table, row) {
  const [id] = await knex(table).insert(row);
  return id;
}
async function insT(table, row, pk = "id") {
  // insert + track by auto-increment pk
  const id = await ins(table, row);
  track(table, { [pk]: id });
  return id;
}
async function bulk(table, rows) {
  for (let i = 0; i < rows.length; i += 500) await knex(table).insert(rows.slice(i, i + 500));
}

// ---------- 女神石 (the 帳本's own tables) ----------
// Seeded 分錄 are queued and written together, tagged in `note` so --remove can find them;
// each player's 餘額-after column and 餘額 row are then rebuilt from their 分錄.
const stoneQueue = [];
const stone = (userId, amount, kind, at, ref = null) =>
  stoneQueue.push({
    user_id: userId,
    amount,
    balance_after: 0,
    kind,
    ref: ref === null ? null : String(ref),
    note: TAG,
    created_at: at,
  });
async function rebuildStones(userIds) {
  if (!userIds.length) return;
  await knex.raw(
    `UPDATE stone_ledger_entry e
       JOIN (SELECT id, SUM(amount) OVER (PARTITION BY user_id ORDER BY id) AS running
               FROM stone_ledger_entry WHERE user_id IN (?)) t ON t.id = e.id
        SET e.balance_after = t.running`,
    [userIds]
  );
  await knex("stone_balance").whereIn("user_id", userIds).del();
  await knex.raw(
    `INSERT INTO stone_balance (user_id, balance)
     SELECT user_id, SUM(amount) FROM stone_ledger_entry WHERE user_id IN (?) GROUP BY user_id`,
    [userIds]
  );
}
async function writeStones() {
  const rows = stoneQueue.splice(0).sort((a, b) => a.created_at - b.created_at);
  await bulk("stone_ledger_entry", rows);
  await rebuildStones([...new Set(rows.map(r => r.user_id))]);
}
async function removeStones() {
  const users = await knex("stone_ledger_entry").where({ note: TAG }).distinct("user_id");
  await knex("stone_ledger_entry").where({ note: TAG }).del();
  await rebuildStones(users.map(r => r.user_id));
}

// ---------- redis ----------
async function withRedis(fn) {
  const redis = appReq("redis").createClient({
    socket: { host: process.env.REDIS_HOST, port: process.env.REDIS_PORT },
    password: process.env.REDIS_PASSWORD,
  });
  await redis.connect();
  try {
    return await fn(redis);
  } finally {
    await redis.quit();
  }
}
async function delPattern(redis, pattern) {
  let n = 0;
  for await (const key of redis.scanIterator({ MATCH: pattern, COUNT: 500 })) {
    const keys = Array.isArray(key) ? key : [key];
    for (const k of keys) {
      await redis.del(k);
      n++;
    }
  }
  return n;
}

// ================= REMOVE =================
async function removeAll() {
  await removeFakes();
  await removeStones();
  // manifest rows (reverse order so children go first)
  for (const r of [...manifest.rows].reverse()) {
    await knex(r.table)
      .where(r.where)
      .del()
      .catch(e => console.warn("del fail", r.table, e.message));
  }
  for (const r of manifest.restore || []) {
    const vals = Object.fromEntries(
      Object.entries(r.values).map(([k, v]) => [
        k,
        typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v) : v,
      ])
    );
    await knex(r.table).where(r.where).update(vals);
  }
  await removeFakeUsers();
  manifest = { rows: [], restore: [] };
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
  const keys = await withRedis(async r => {
    let n = 0;
    for (const p of ["*C5eed000000*", "*U5eed000000*", "achievement:ranking:*", "gacha:rank:*"])
      n += await delPattern(r, p);
    return n;
  });
  console.log("removed seed-local rows; redis keys deleted:", keys);
}

async function removeFakes() {
  const fakeUserIds = (await knex("user").where("platform_id", "like", FAKE_LIKE).select("id")).map(
    r => r.id
  );
  // world boss (children first)
  const contribIds = (
    await knex("world_boss_contribution").where("user_id", "like", FAKE_LIKE).select("id")
  ).map(r => r.id);
  await knex("world_boss_score_event")
    .where("beneficiary_user_id", "like", FAKE_LIKE)
    .orWhereIn("contribution_id", contribIds)
    .del();
  if (contribIds.length)
    await knex("world_boss_round_effect")
      .whereIn("consumed_by_contribution_id", contribIds)
      .update({ consumed_by_contribution_id: null });
  await knex("world_boss_round_effect").where("source_user_id", "like", FAKE_LIKE).del();
  await knex("world_boss_contribution").whereIn("id", contribIds).del();
  // janken
  const recIds = (
    await knex("janken_records")
      .where("user_id", "like", FAKE_LIKE)
      .orWhere("target_user_id", "like", FAKE_LIKE)
      .select("id")
  ).map(r => r.id);
  await knex("janken_result").whereIn("record_id", recIds).del();
  await knex("janken_records").whereIn("id", recIds).del();
  await knex("janken_auto_match_participant").where("user_id", "like", FAKE_LIKE).del();
  for (const t of [
    "janken_rating",
    "janken_season_snapshot",
    "janken_daily_reward_log",
    "janken_auto_fate_log",
  ])
    await knex(t).where("user_id", "like", FAKE_LIKE).del();
  await knex("janken_pair_stats")
    .where("player_a", "like", FAKE_LIKE)
    .orWhere("player_b", "like", FAKE_LIKE)
    .del();
  // market / race
  await knex("public_market")
    .where("seller_id", "like", FAKE_LIKE)
    .orWhere("buyer_id", "like", FAKE_LIKE)
    .del();
  await knex("race_bet").where("user_id", "like", FAKE_LIKE).del();
  // sponsorship
  if (fakeUserIds.length) {
    const spIds = (await knex("sponsorship").whereIn("user_id", fakeUserIds).select("id")).map(
      r => r.id
    );
    await knex("subscribe_card_coupon").whereIn("sponsorship_id", spIds).del();
    await knex("sponsorship_audit").whereIn("sponsorship_id", spIds).del();
    await knex("sponsorship").whereIn("id", spIds).del();
    await knex("minigame_level").whereIn("user_id", fakeUserIds).del();
  }
  // groups
  const gmIds = (await knex("guild_members").where("GuildId", "like", GROUP_LIKE).select("ID")).map(
    r => r.ID
  );
  await knex("message_record").whereIn("ID", gmIds).del();
  for (const [t, c] of [
    ["guild_members", "GuildId"],
    ["guild", "GuildId"],
    ["guild_config", "GuildId"],
    ["customer_order", "SourceId"],
    ["topic_daily", "group_id"],
    ["guild_battle_finish", "GuildId"],
    ["chat_exp_events", "group_id"],
  ])
    await knex(t).where(c, "like", GROUP_LIKE).del();
  // plain per-user tables
  for (const [t, c] of [
    ["chat_exp_events", "user_id"],
    ["chat_exp_daily", "user_id"],
    ["chat_user_data", "user_id"],
    ["inventory", "userId"],
    ["user_achievements", "user_id"],
    ["user_achievement_progress", "user_id"],
    ["user_blessings", "user_id"],
    ["subscribe_user", "user_id"],
    ["signin_ledger", "user_id"],
    ["topic_daily", "user_id"],
    ["auto_gacha_job_log", "user_id"],
    ["auto_world_boss_job_log", "user_id"],
  ])
    await knex(t).where(c, "like", FAKE_LIKE).del();
}

async function removeFakeUsers() {
  // sponsorship rows of fake users were deleted in removeFakes; user rows go last (FK from sponsorship)
  await knex("user").where("platform_id", "like", FAKE_LIKE).del();
}

// ================= SEED =================
const counts = {};
const add = (k, n = 1) => (counts[k] = (counts[k] || 0) + n);

async function seed() {
  // ---- 0. gacha_pool head image fix (one-way, not tracked) ----
  const rel = await knex("gacha_pool")
    .where("HeadImage_Url", "like", "/static/images/unit/icon_unit_%")
    .select("ID", "HeadImage_Url");
  for (const r of rel) {
    const m = r.HeadImage_Url.match(/icon_unit_(\d+)\.png$/);
    if (m)
      await knex("gacha_pool")
        .where({ ID: r.ID })
        .update({
          HeadImage_Url: "https://chieru.hanshino.dev/assets/units/head/" + m[1] + ".png",
        });
  }
  counts.gachaPoolUrlFixed = rel.length;

  // ---- 1. admin ----
  const adm = await knex("admin").where({ userId: TESTER }).first();
  if (!adm) {
    await insT("admin", { userId: TESTER, privilege: "9" }, "ID");
    counts.admin = "inserted privilege 9";
  } else counts.admin = "already admin (privilege " + adm.privilege + ")";

  // ---- fake users ----
  const uid = {}; // platform -> user.id
  for (const [i, f] of FAKES.entries()) {
    uid[f.id] = await ins("user", {
      platform: "line",
      platform_id: f.id,
      status: 1,
      created_at: at(120 - i * 3),
      display_name: f.name,
      picture_url: f.pic,
      language: "zh-Hant",
      hide_support_ranking: 0,
    });
  }
  const tUser = await knex("user").where({ platform_id: TESTER }).first();
  uid[TESTER] = tUser.id;
  add("fakeUsers", FAKES.length);
  const nameOf = id => (id === TESTER ? "罕罕" : FAKES.find(f => f.id === id).name);
  const picOf = id => (id === TESTER ? tUser.picture_url : FAKES.find(f => f.id === id).pic);

  // ---- 2. groups ----
  const KEYWORDS = [
    "公會戰",
    "布丁",
    "轉蛋",
    "抽卡",
    "女神石",
    "世界王",
    "猜拳",
    "賽馬",
    "晚餐",
    "加班",
    "可可蘿",
    "佩可",
    "凱留",
    "new year",
    "限定",
    "保底",
    "補簽",
    "月卡",
    "交易所",
    "彩虹",
    "颱風",
    "宵夜",
    "咖啡",
    "睡覺",
    "週末",
  ];
  const redisSets = [];
  for (const [gi, g] of GROUPS.entries()) {
    await knex("guild").insert({
      GuildId: g.id,
      name: g.name,
      Status: 1,
      CreateDTM: at(200 - gi * 30),
    });
    await knex("guild_config").insert({
      GuildId: g.id,
      Config: JSON.stringify({
        Gacha: "Y",
        Battle: gi === 1 ? "Y" : "N",
        GlobalOrder: "Y",
        CustomerOrder: "Y",
        WorldBossAttack: gi === 0 ? "Y" : "N",
        PrincessCharacter: "Y",
        PrincessInformation: "Y",
      }),
      modifyDTM: at(3),
      DiscordWebhook: null,
      WelcomeMessage: gi === 0 ? "歡迎 {member} 來到布丁屋！記得先看記事本喔～" : null,
      SenderName: gi === 1 ? "鬆餅騎士團長" : null,
      SenderIcon: gi === 1 ? AV(101261) : null,
    });
    const all = [TESTER, ...g.members];
    const members = [...all.map(u => ({ u, status: 1 })), ...g.left.map(u => ({ u, status: 0 }))];
    for (const [mi, m] of members.entries()) {
      const speak =
        m.u === TESTER ? 820 - gi * 230 : Math.max(3, Math.round(1600 / (mi + 1)) + ri(0, 120));
      const lastAgo =
        m.status === 0 ? ri(15, 40) * 24 * 60 : m.u === TESTER ? 20 + gi * 300 : ri(5, 4000);
      const gmId = await ins("guild_members", {
        GuildId: g.id,
        UserId: m.u,
        Status: m.status,
        JoinedDTM: at(ri(60, 190)),
        LeftDTM: m.status === 0 ? at(ri(10, 30)) : null,
        SpeakTimes: speak,
        LastSpeakDTM: minsAgo(lastAgo),
      });
      const img = Math.round(speak * 0.08),
        stk = Math.round(speak * 0.15),
        vid = Math.round(speak * 0.01),
        uns = Math.round(speak * 0.02);
      await knex("message_record").insert({
        ID: gmId,
        MR_TEXT: speak - img - stk - vid,
        MR_IMAGE: img,
        MR_STICKER: stk,
        MR_VIDEO: vid,
        MR_UNSEND: uns,
        MR_MODIFYDTM: minsAgo(lastAgo),
      });
      redisSets.push([
        "line:member-profile:" + g.id + ":" + m.u,
        { userId: m.u, displayName: nameOf(m.u), pictureUrl: picOf(m.u), language: "zh-Hant" },
      ]);
      add("guildMembers");
    }
    redisSets.push([
      "line:group-summary:" + g.id,
      { groupId: g.id, groupName: g.name, pictureUrl: g.pic },
    ]);
    redisSets.push(["line:group-count:" + g.id, { count: all.length + ri(0, 3) }]);

    // custom orders
    const orders = [
      {
        key: "早安",
        touch: "1",
        replies: [
          ["text", "早安～今天也要記得簽到喔！☀️"],
          ["sticker", JSON.stringify({ packageId: "11537", stickerId: "52002734" })],
        ],
      },
      {
        key: "布丁",
        touch: "2",
        replies: [
          ["image", AV(105961)],
          ["text", "有人在叫布丁嗎？🍮"],
        ],
      },
      { key: "公會戰", touch: "2", replies: [["text", "三刀記得出完！出完打 #三刀 回報 ⚔️"]] },
      {
        key: "晚安",
        touch: "1",
        replies: [["sticker", JSON.stringify({ packageId: "11538", stickerId: "51626494" })]],
      },
      {
        key: "抽爆了",
        touch: "2",
        replies: [
          ["image", AV(100861)],
          ["text", "保底見 QQ"],
          ["sticker", JSON.stringify({ packageId: "11539", stickerId: "52114110" })],
        ],
        status: 0,
      },
    ].slice(0, gi === 2 ? 3 : 5);
    for (const o of orders) {
      const orderKey = crypto.randomBytes(8).toString("hex");
      for (const [no, [type, reply]] of o.replies.entries()) {
        const creator = gi === 0 ? TESTER : pick(g.members);
        await knex("customer_order").insert({
          No: no,
          SourceId: g.id,
          OrderKey: orderKey,
          CusOrder: o.key,
          Status: o.status ?? 1,
          TouchType: o.touch,
          MessageType: type,
          Reply: reply,
          CreateDTM: at(ri(10, 90)),
          CreateUser: creator,
          ModifyDTM: at(ri(1, 9)),
          ModifyUser: creator,
          SenderName: o.key === "布丁" ? "布丁小幫手" : null,
          SenderIcon: o.key === "布丁" ? AV(105961) : null,
          TouchDTM: o.status === 0 ? null : minsAgo(ri(30, 6000)),
        });
        add("customOrderRows");
      }
    }

    // topic_daily (30 days)
    const topic = new Map();
    for (let d = 0; d < 30; d++) {
      const date = ymd(at(d));
      for (const u of shuffle(all)
        .slice(0, ri(3, 7))
        .concat(d % 2 === 0 ? [TESTER] : [])) {
        for (const kw of shuffle(KEYWORDS).slice(0, ri(2, 4))) {
          const k = [u, date, kw].join("|");
          topic.set(k, {
            group_id: g.id,
            user_id: u,
            stat_date: date,
            keyword: kw,
            message_count: ri(1, kw === "布丁" || kw === "公會戰" ? 14 : 6),
          });
        }
      }
    }
    await bulk("topic_daily", [...topic.values()]);
    add("topicDailyRows", topic.size);

    // guild battle signs (this month) for the 戰隊 group
    if (gi === 1) {
      const rows = [];
      for (let day = 1; day <= NOW.getDate(); day++) {
        for (const u of all) {
          if (rnd() < 0.15) continue;
          const n = day === NOW.getDate() ? ri(0, 1) : ri(1, 3);
          for (let k = 0; k < n; k++)
            rows.push({
              GuildId: g.id,
              UserId: u,
              CreateDTM: new Date(
                NOW.getFullYear(),
                NOW.getMonth(),
                day,
                Math.min(23, 5 + k * 4 + ri(0, 3)),
                ri(0, 59)
              ),
            });
        }
      }
      await bulk(
        "guild_battle_finish",
        rows.filter(r => r.CreateDTM <= NOW)
      );
      add("battleSigns", rows.length);
    }
  }

  // ---- 3. tester personal ----
  const existingCud = await knex("chat_user_data").where({ user_id: TESTER }).first();
  const trialStart = at(20, 21, 4);
  if (!existingCud) {
    await knex("chat_user_data").insert({
      user_id: TESTER,
      prestige_count: 1,
      current_level: 37,
      current_exp: 18355,
      active_trial_id: 2,
      active_trial_started_at: trialStart,
      active_trial_exp_progress: 5480,
    });
    track("chat_user_data", { user_id: TESTER });
  }
  await insT("user_prestige_trials", {
    user_id: TESTER,
    trial_id: 1,
    started_at: at(118),
    ended_at: at(70),
    status: "passed",
    final_exp_progress: 10000,
  });
  await insT("user_prestige_trials", {
    user_id: TESTER,
    trial_id: 2,
    started_at: trialStart,
    ended_at: null,
    status: "active",
    final_exp_progress: 0,
  });
  await insT("user_prestige_history", {
    user_id: TESTER,
    prestige_count_after: 1,
    trial_id: 1,
    blessing_id: 1,
    cycle_started_at: at(185),
    prestiged_at: at(66),
  });
  if (!(await knex("user_blessings").where({ user_id: TESTER, blessing_id: 1 }).first()))
    await insT("user_blessings", {
      user_id: TESTER,
      blessing_id: 1,
      acquired_at_prestige: 1,
      acquired_at: at(66),
    });

  const groupIds = GROUPS.map(g => g.id);
  for (let d = 30; d >= 0; d--) {
    if ([26, 19, 11].includes(d)) continue;
    const date = ymd(at(d));
    if (await knex("chat_exp_daily").where({ user_id: TESTER, date }).first()) continue;
    const msg = d === 0 ? 42 : ri(25, 190);
    const raw = d === 0 ? 1180 : Math.round(msg * ri(6, 9));
    const eff = Math.round(
      Math.min(raw, 400) +
        Math.max(0, Math.min(raw, 1000) - 400) * 0.3 +
        Math.max(0, raw - 1000) * 0.1
    );
    await insT("chat_exp_daily", {
      user_id: TESTER,
      date,
      raw_exp: raw,
      effective_exp: eff,
      alchemy_exp: 0,
      msg_count: msg,
      protected_msg_count: 0,
      honeymoon_active: 0,
      trial_id: d <= 20 ? 2 : null,
    });
    add("testerXpDays");
  }
  const weather = await knex("chat_daily_weather").where({ date: TODAY }).first();
  const wEffects = weather
    ? typeof weather.effects === "string"
      ? JSON.parse(weather.effects)
      : weather.effects
    : null;
  const evRows = [];
  const spanMs = Math.max(5 * 60000, NOW - at(0, 0, 0) - 120000);
  for (let i = 0; i < 42; i++) {
    const ts = new Date(at(0, 0, 0).getTime() + Math.floor((spanMs * i) / 42));
    const cool = i % 6 === 1 ? 0.3 : 1.0;
    const raw = Math.round(28 * cool * (1 + (i % 3) * 0.1));
    evRows.push({
      user_id: TESTER,
      group_id: groupIds[i % 3 === 2 ? 2 : i % 2],
      ts,
      raw_exp: raw,
      effective_exp: Math.round(raw * 1.1),
      cooldown_rate: cool,
      group_bonus: 1.14,
      modifiers: JSON.stringify({
        blessings: [1],
        honeymoon: false,
        active_trial_id: 2,
        active_trial_star: 2,
        permanent_xp_multiplier: 0,
        weather: weather
          ? { name: weather.name, category: weather.category, effects: wEffects }
          : null,
      }),
      base_xp: 26,
      blessing1_mult: 1.08,
      honeymoon_mult: 1,
      diminish_factor: 1,
      trial_mult: 0.7,
      permanent_mult: 1,
      weather_key: weather ? weather.weather_key : null,
      weather_effects: weather ? JSON.stringify(wEffects) : null,
      weather_protected: 0,
    });
  }
  await bulk("chat_exp_events", evRows); // removed via group_id LIKE C5eed…
  add("testerXpEventsToday", evRows.length);

  for (let day = 1; day < NOW.getDate(); day++) {
    if (day === 9) continue;
    const date = ymd(new Date(NOW.getFullYear(), NOW.getMonth(), day));
    if (await knex("signin_ledger").where({ user_id: TESTER, signin_date: date }).first()) continue;
    const makeup = day === 5;
    await insT("signin_ledger", {
      user_id: TESTER,
      signin_date: date,
      source: makeup ? "makeup" : "normal",
      cost_stones: makeup ? 20000 : 0,
      created_at: makeup
        ? at(NOW.getDate() - 7, 22, 10)
        : new Date(NOW.getFullYear(), NOW.getMonth(), day, 8 + (day % 5), 12),
    });
    add("testerSignins");
  }

  if (
    !(await knex("subscribe_user")
      .where({ user_id: TESTER, subscribe_card_key: "month_plus" })
      .first())
  ) {
    await insT("subscribe_user", {
      user_id: TESTER,
      subscribe_card_key: "month_plus",
      start_at: at(10, 20, 0),
      end_at: at(-20, 20, 0),
    });
  }

  const pool = await knex("gacha_pool").where({ Is_Princess: "1" }).select("ID", "Name", "Star");
  const testerHas = new Set(await knex("inventory").where({ userId: TESTER }).pluck("itemId"));
  const byStar = s => pool.filter(p => String(p.Star) === String(s) && !testerHas.has(p.ID));
  const testerChars = [
    ...shuffle(byStar(1)).slice(0, 14),
    ...shuffle(byStar(2)).slice(0, 12),
    ...shuffle(byStar(3)).slice(0, 14),
  ];
  for (const c of testerChars) {
    await insT(
      "inventory",
      {
        userId: TESTER,
        itemId: c.ID,
        itemAmount: 1,
        attributes: JSON.stringify([{ key: "star", value: Number(c.Star) }]),
        note: TAG,
        createDTM: at(ri(1, 150), ri(0, 23), ri(0, 59)),
      },
      "ID"
    );
  }
  add("testerCharacters", testerChars.length);
  const testerOwned = new Set([...testerHas, ...testerChars.map(c => c.ID)]);

  for (const [i, a] of [6, 11, 22, 45, 54, 58, 65].entries()) {
    if (await knex("user_achievements").where({ user_id: TESTER, achievement_id: a }).first())
      continue;
    await insT("user_achievements", {
      user_id: TESTER,
      achievement_id: a,
      unlocked_at: at(80 - i * 11, 21, 30),
    });
    add("testerAchievementsUnlocked");
  }
  for (const [a, v] of [
    [7, 63],
    [9, 40],
    [12, 31],
    [13, 3],
    [55, 6],
    [59, 12],
    [62, 4],
    [34, 7],
  ]) {
    if (
      await knex("user_achievement_progress").where({ user_id: TESTER, achievement_id: a }).first()
    )
      continue;
    await insT("user_achievement_progress", {
      user_id: TESTER,
      achievement_id: a,
      current_value: v,
      updated_at: at(ri(0, 6)),
    });
    add("testerAchievementProgress");
  }

  // ---- fake users: levels, chars, stones, achievements ----
  const fakeLevels = [
    [3, 62],
    [2, 88],
    [2, 41],
    [1, 95],
    [1, 70],
    [1, 33],
    [0, 99],
    [0, 81],
    [0, 64],
    [0, 47],
    [0, 30],
    [0, 22],
    [0, 15],
    [0, 8],
  ];
  const expRows = await knex("chat_exp_unit").select();
  const totalFor = lv => (expRows.find(r => r.unit_level === lv) || { total_exp: 0 }).total_exp;
  for (const [i, [pc, lv]] of fakeLevels.entries()) {
    const f = FAKES[i];
    await knex("chat_user_data").insert({
      user_id: f.id,
      prestige_count: pc,
      current_level: lv,
      current_exp: totalFor(lv) + ri(10, 400),
    });
    for (let b = 0; b < pc; b++)
      await knex("user_blessings").insert({
        user_id: f.id,
        blessing_id: [2, 4, 6, 1, 7][(i + b) % 5],
        acquired_at_prestige: b + 1,
        acquired_at: at(200 - b * 50),
      });
    const daily = [];
    for (let d = 0; d < 14; d++)
      daily.push({
        user_id: f.id,
        date: ymd(at(d)),
        raw_exp: ri(200, 1400),
        effective_exp: ri(150, 600),
        alchemy_exp: 0,
        msg_count: ri(20, 180),
        protected_msg_count: 0,
        honeymoon_active: 0,
      });
    await bulk("chat_exp_daily", daily);
  }
  add("fakeChatLevels", fakeLevels.length);
  const fakeOwned = {};
  for (const [i, f] of FAKES.entries()) {
    const n = i < 12 ? 85 - i * 5 : ri(8, 30);
    const chars = shuffle(pool).slice(0, n);
    fakeOwned[f.id] = new Set(chars.map(c => c.ID));
    await bulk(
      "inventory",
      chars.map(c => ({
        userId: f.id,
        itemId: c.ID,
        itemAmount: 1,
        attributes: JSON.stringify([{ key: "star", value: Number(c.Star) }]),
        note: TAG,
        createDTM: at(ri(1, 200)),
      }))
    );
    stone(f.id, i < 12 ? 152000 - i * 9500 + ri(0, 999) : ri(800, 20000), "legacy", at(30));
    add("fakeCharacterRows", n);
  }
  for (const [i, f] of FAKES.slice(0, 13).entries()) {
    const ach = shuffle([
      1, 2, 6, 7, 9, 11, 12, 13, 20, 22, 26, 33, 36, 45, 54, 58, 61, 63, 65,
    ]).slice(0, 14 - i);
    await bulk(
      "user_achievements",
      ach.map(a => ({ user_id: f.id, achievement_id: a, unlocked_at: at(ri(1, 120)) }))
    );
    const prog = [
      { user_id: f.id, achievement_id: 3, current_value: ri(500, 4800) },
      { user_id: f.id, achievement_id: 59, current_value: ri(1, 45) },
    ].filter(r => !ach.includes(r.achievement_id));
    if (prog.length) await bulk("user_achievement_progress", prog);
    add("fakeAchievementUnlocks", ach.length);
  }

  // ---- 4. janken ----
  const tiers = [
    ["legend", 1580, 1720],
    ["master", 1400, 1549],
    ["fighter", 1250, 1399],
    ["challenger", 1100, 1249],
    ["beginner", 900, 1099],
  ];
  const jankenUsers = FAKES.slice(0, 20);
  for (const [i, f] of jankenUsers.entries()) {
    const [tier, lo, hi] = tiers[Math.min(4, Math.floor(i / 4))];
    const w = ri(20, 160),
      l = ri(15, 140),
      d = ri(2, 30);
    const streak = i % 5 === 0 ? ri(5, 12) : ri(0, 3);
    await knex("janken_rating").insert({
      user_id: f.id,
      elo: ri(lo, hi),
      rank_tier: tier,
      win_count: w,
      lose_count: l,
      draw_count: d,
      streak,
      max_streak: streak + ri(1, 6),
      bounty: streak >= 5 ? streak * 300 : i === 7 || i === 13 ? ri(2, 8) * 100 : 0,
      lifetime_win_count: w + ri(0, 60),
      lifetime_lose_count: l + ri(0, 60),
      lifetime_draw_count: d,
      created_at: at(150),
      updated_at: minsAgo(ri(10, 3000)),
    });
  }
  if (!(await knex("janken_rating").where({ user_id: TESTER }).first())) {
    await knex("janken_rating").insert({
      user_id: TESTER,
      elo: 1318,
      rank_tier: "fighter",
      win_count: 41,
      lose_count: 33,
      draw_count: 9,
      streak: 3,
      max_streak: 7,
      bounty: 0,
      lifetime_win_count: 77,
      lifetime_lose_count: 62,
      lifetime_draw_count: 15,
      created_at: at(140),
    });
    track("janken_rating", { user_id: TESTER });
  }
  add("jankenRatings", jankenUsers.length + 1);
  const choices = ["rock", "paper", "scissors"];
  const beats = { rock: "scissors", paper: "rock", scissors: "paper" };
  async function jankenMatch(p1, p2, when, source, betAmount) {
    const id = uuid();
    const c1 = pick(choices),
      c2 = pick(choices);
    const r1 = c1 === c2 ? 0 : beats[c1] === c2 ? 1 : 2;
    const r2 = r1 === 0 ? 0 : r1 === 1 ? 2 : 1;
    const fee = betAmount ? Math.floor(betAmount * 0.1) : 0;
    await knex("janken_records").insert({
      id,
      user_id: p1,
      target_user_id: p2,
      group_id: source === "auto" ? null : pick(GROUPS).id,
      created_at: when,
      updated_at: when,
      bet_amount: betAmount,
      bet_fee: fee,
      p1_choice: c1,
      p2_choice: c2,
      elo_change: r1 === 0 ? 0 : ri(8, 22),
      streak_broken: rnd() < 0.1 ? ri(3, 6) : 0,
      bounty_won: 0,
      source,
    });
    await knex("janken_result").insert([
      { record_id: id, user_id: p1, result: r1, created_at: when },
      { record_id: id, user_id: p2, result: r2, created_at: when },
    ]);
    return { id, c1, c2, r1 };
  }
  for (let i = 0; i < 30; i++) {
    const withTester = i % 3 === 0;
    const a = pick(jankenUsers).id;
    let b = pick(jankenUsers).id;
    while (b === a) b = pick(jankenUsers).id;
    const [p1, p2] = withTester ? (i % 2 ? [TESTER, a] : [a, TESTER]) : [a, b];
    await jankenMatch(
      p1,
      p2,
      minsAgo(15 + i * 97 + ri(0, 40)),
      i % 4 === 0 ? "arena" : "manual",
      withTester || rnd() < 0.4 ? pick([100, 200, 500, 1000]) : 0
    );
  }
  add("jankenMatches", 30);
  const closed = await knex("janken_seasons")
    .where({ status: "closed" })
    .orderBy("id", "desc")
    .first();
  if (closed) {
    await bulk(
      "janken_season_snapshot",
      jankenUsers.slice(0, 10).map((f, i) => ({
        season_id: closed.id,
        rank: i + 1,
        user_id: f.id,
        display_name: f.name,
        elo: 1700 - i * 45,
        rank_tier: tiers[Math.min(4, Math.floor(i / 3))][0],
        win_count: ri(60, 200),
        lose_count: ri(30, 120),
        draw_count: ri(5, 20),
        max_streak: ri(4, 14),
      }))
    );
  }
  let activeSeason = await knex("janken_seasons").where({ status: "active" }).first();
  if (!activeSeason) {
    const sid = await insT("janken_seasons", {
      started_at: at(13, 0, 0),
      ended_at: null,
      status: "active",
      notes: TAG,
    });
    activeSeason = { id: sid };
  }
  const yday = ymd(at(1));
  if (
    !(await knex("janken_daily_reward_log").where({ user_id: TESTER, reward_date: yday }).first())
  )
    await insT("janken_daily_reward_log", {
      user_id: TESTER,
      reward_date: yday,
      season_id: activeSeason.id,
      reward_type: "rank_daily",
      amount: 120,
    });

  for (let d = 1; d <= 10; d++) {
    const runDate = ymd(at(d));
    if (!(await knex("janken_auto_match_run").where({ run_date: runDate }).first())) {
      await knex("janken_auto_match_run").insert({ run_date: runDate, created_at: at(d, 21, 0) });
      track("janken_auto_match_run", { run_date: runDate });
    }
    if (
      await knex("janken_auto_match_participant")
        .where({ run_date: runDate, user_id: TESTER })
        .first()
    )
      continue;
    if (d === 6) {
      await knex("janken_auto_match_participant").insert({
        run_date: runDate,
        user_id: TESTER,
        match_generation: 2,
        bet_enabled: 0,
        bet_generation: 1,
        bet_cap: 0,
        status: "bye",
      });
      track("janken_auto_match_participant", { run_date: runDate, user_id: TESTER });
      continue;
    }
    const opp = jankenUsers[(d * 3) % 20].id;
    const bet = d % 2 === 0 ? 200 : 0;
    const m = await jankenMatch(TESTER, opp, at(d, 21, 0, 30 + d), "auto", bet);
    await knex("janken_auto_match_participant").insert([
      {
        run_date: runDate,
        user_id: TESTER,
        match_id: m.id,
        role: "p1",
        opponent_user_id: opp,
        choice: m.c1,
        match_generation: 2,
        bet_enabled: bet ? 1 : 0,
        bet_generation: 1,
        bet_cap: bet,
        status: "completed",
      },
      {
        run_date: runDate,
        user_id: opp,
        match_id: m.id,
        role: "p2",
        opponent_user_id: TESTER,
        choice: m.c2,
        match_generation: 1,
        bet_enabled: bet ? 1 : 0,
        bet_generation: 1,
        bet_cap: bet,
        status: "completed",
      },
    ]);
    // tester participant row must go before the run row on removal (FK): insert the track before the run's
    manifest.rows.splice(
      manifest.rows.findIndex(
        x => x.table === "janken_auto_match_run" && x.where.run_date === runDate
      ) + 1,
      0,
      { table: "janken_auto_match_participant", where: { run_date: runDate, user_id: TESTER } }
    );
    if (d <= 4)
      await insT("janken_auto_fate_log", {
        match_id: uuid(),
        user_id: TESTER,
        role: "p1",
        choice: m.c1,
        submitted_at: at(d, 20, 55),
      });
  }
  for (let d = 1; d <= 10; d++) {
    const runDate = ymd(at(d));
    if (!(await knex("auto_gacha_job_log").where({ user_id: TESTER, run_date: runDate }).first())) {
      const skipped = d === 7;
      const r3 = rnd() < 0.3 ? 1 : 0,
        r2 = ri(1, 3);
      await insT("auto_gacha_job_log", {
        user_id: TESTER,
        run_date: runDate,
        status: skipped ? "skipped" : "success",
        pulls_made: skipped ? 0 : 2,
        reward_summary: skipped
          ? null
          : JSON.stringify({
              rareCount: { 1: 20 - r2 - r3, 2: r2, 3: r3 },
              newCharactersCount: r3,
              godStoneCost: 0,
              repeatReward: ri(10, 60),
              rounds: 2,
              quota_total: 2,
              mode_requested: "normal",
            }),
        duration_ms: ri(200, 900),
        created_at: at(d, 21, 5),
      });
      add("autoGachaLogs");
    }
    if (
      d <= 7 &&
      !(await knex("auto_world_boss_job_log").where({ user_id: TESTER, run_date: runDate }).first())
    ) {
      await insT("auto_world_boss_job_log", {
        user_id: TESTER,
        run_date: runDate,
        hits: ri(6, 10),
        skill_hits: ri(0, 2),
        cost_spent: 100,
        created_at: at(d, 21, 10),
      });
      add("autoWorldBossLogs");
    }
  }

  // ---- 5. race ----
  const chars = await knex("race_character").select("id", "name");
  let active = await knex("race").whereIn("status", ["betting", "running"]).orderBy("id").first();
  const endAt = at(-2, 21, 0);
  if (active && active.status === "betting") {
    manifest.restore.push({
      table: "race",
      where: { id: active.id },
      values: { betting_end_at: active.betting_end_at },
    });
    await knex("race").where({ id: active.id }).update({ betting_end_at: endAt });
    counts.raceActive =
      "reused existing betting race #" +
      active.id +
      " (betting_end_at moved to " +
      endAt.toISOString() +
      ")";
  } else if (!active) {
    const id = await insT("race", {
      status: "betting",
      round: 0,
      betting_end_at: endAt,
      created_at: at(0, 0, 1),
    });
    for (const [lane, c] of shuffle(chars).slice(0, 5).entries())
      await knex("race_runner").insert({
        race_id: id,
        character_id: c.id,
        lane: lane + 1,
        position: 0,
        stamina: 100,
        status: "normal",
      });
    manifest.rows.splice(
      manifest.rows.length - 1,
      0,
      { table: "race_bet", where: { race_id: id } },
      { table: "race_runner", where: { race_id: id } }
    );
    active = { id };
  }
  const activeRunners = await knex("race_runner").where({ race_id: active.id }).orderBy("lane");
  for (let i = 0; i < 9; i++)
    await knex("race_bet").insert({
      race_id: active.id,
      user_id: FAKES[i].id,
      runner_id: pick(activeRunners).id,
      amount: pick([200, 500, 800, 1000, 1500, 3000]),
      payout: null,
      created_at: minsAgo(ri(5, 60)),
    });
  await insT("race_bet", {
    race_id: active.id,
    user_id: TESTER,
    runner_id: activeRunners[1].id,
    amount: 500,
    payout: null,
    created_at: minsAgo(8),
  });
  stone(TESTER, -500, "race_bet", minsAgo(8));
  add("raceActiveBets", 10);
  const testerPlan = ["won", "lost", "won", "lost", null, "refund"];
  for (let r = 0; r < 6; r++) {
    const refund = testerPlan[r] === "refund";
    const day = r + 1;
    const startedAt = at(day, 21, 0),
      finishedAt = at(day, 21, 22);
    const raceId = await insT("race", {
      status: "finished",
      round: ri(17, 24),
      betting_end_at: startedAt,
      started_at: startedAt,
      finished_at: finishedAt,
      created_at: at(day + 6, 21, 0),
    });
    manifest.rows.splice(
      manifest.rows.length - 1,
      0,
      { table: "race_event", where: { race_id: raceId } },
      { table: "race_runner", where: { race_id: raceId } },
      { table: "race_bet", where: { race_id: raceId } }
    );
    // order after reverse: race_bet, race_runner, race_event deleted before race
    const runnerIds = [];
    const rc = shuffle(chars).slice(0, 5);
    for (let lane = 0; lane < 5; lane++) {
      const id = await ins("race_runner", {
        race_id: raceId,
        character_id: rc[lane].id,
        lane: lane + 1,
        position: lane === r % 5 && !refund ? 50 : ri(28, 48),
        stamina: ri(5, 70),
        status: pick(["normal", "normal", "slowed"]),
      });
      runnerIds.push(id);
    }
    const winner = refund ? null : runnerIds[r % 5];
    if (winner) await knex("race").where({ id: raceId }).update({ winner_runner_id: winner });
    const evTypes = [
      ["trip", "{A} 被石頭絆倒了！"],
      ["boost", "{A} 突然加速衝刺！"],
      ["global_slow", "一陣強風吹過，全員減速！"],
      ["swap", "{A} 和 {B} 交換了位置！"],
    ];
    for (let e = 0; e < 4; e++) {
      const [type, tpl] = evTypes[e];
      const a = pick(runnerIds),
        b = pick(runnerIds.filter(x => x !== a));
      const nm = id => rc[runnerIds.indexOf(id)].name;
      await knex("race_event").insert({
        race_id: raceId,
        round: 3 + e * 4,
        event_type: type,
        target_runners: JSON.stringify(
          type === "swap" ? [a, b] : type === "global_slow" ? runnerIds : [a]
        ),
        description: tpl.replace("{A}", nm(a)).replace("{B}", nm(b)),
      });
    }
    const bets = [];
    for (let i = 0; i < 8; i++)
      bets.push({
        user: FAKES[(i + r * 3) % 24].id,
        runner: i < 2 && winner ? winner : pick(runnerIds),
        amount: pick([200, 500, 1000, 2000]),
      });
    if (testerPlan[r] === "won") bets.push({ user: TESTER, runner: winner, amount: 1000 });
    if (testerPlan[r] === "lost")
      bets.push({ user: TESTER, runner: runnerIds.find(x => x !== winner), amount: 800 });
    if (refund) bets.push({ user: TESTER, runner: runnerIds[2], amount: 600 });
    const total = bets.reduce((s, b) => s + b.amount, 0);
    const prize = total - Math.floor(total * 0.1);
    const winTotal = bets.filter(b => b.runner === winner).reduce((s, b) => s + b.amount, 0);
    for (const b of bets) {
      const payout = refund
        ? b.amount
        : b.runner === winner
          ? Math.floor((prize * b.amount) / winTotal)
          : 0;
      await knex("race_bet").insert({
        race_id: raceId,
        user_id: b.user,
        runner_id: b.runner,
        amount: b.amount,
        payout,
        created_at: at(day, ri(9, 20), ri(0, 59)),
      });
      if (b.user === TESTER) {
        stone(TESTER, -b.amount, "race_bet", at(day, 18, 0));
        if (payout > 0) stone(TESTER, payout, refund ? "race_refund" : "race_payout", finishedAt);
      }
    }
    add("racesFinished");
  }

  // ---- 6. market ----
  const usedItems = new Set();
  let sellCount = 0;
  for (const s of FAKES.slice(0, 14)) {
    if (sellCount >= 12) break;
    const item = [...fakeOwned[s.id]].find(id => !usedItems.has(id));
    if (!item) continue;
    usedItems.add(item);
    const price = pick([800, 1200, 1500, 2000, 2500, 3000, 4500, 6000, 8800]);
    await knex("public_market").insert({
      seller_id: s.id,
      item_id: item,
      price,
      fee: Math.ceil((price * 5) / 100),
      status: "open",
      order_type: "sell",
      created_at: minsAgo(ri(30, 5000)),
    });
    sellCount++;
  }
  for (let i = 0; i < 6; i++) {
    const buyer = FAKES[14 + i];
    const item = pool.find(p => !fakeOwned[buyer.id].has(p.ID) && !usedItems.has(p.ID));
    usedItems.add(item.ID);
    const price = pick([1000, 1800, 2400, 3600, 5000]);
    const id = await ins("public_market", {
      seller_id: null,
      buyer_id: buyer.id,
      item_id: item.ID,
      price,
      fee: Math.ceil((price * 5) / 100),
      status: "open",
      order_type: "buy",
      created_at: minsAgo(ri(60, 6000)),
    });
    stone(buyer.id, -price, "public_market_buy_order_reserve", minsAgo(60), id);
  }
  for (const c of testerChars.filter(c => !usedItems.has(c.ID)).slice(0, 2)) {
    usedItems.add(c.ID);
    const price = Number(c.Star) === 3 ? 5200 : 1600;
    await insT("public_market", {
      seller_id: TESTER,
      item_id: c.ID,
      price,
      fee: Math.ceil((price * 5) / 100),
      status: "open",
      order_type: "sell",
      created_at: minsAgo(ri(100, 2000)),
    });
  }
  const want = pool.find(
    p => !testerOwned.has(p.ID) && !usedItems.has(p.ID) && String(p.Star) === "3"
  );
  usedItems.add(want.ID);
  const wantId = await insT("public_market", {
    seller_id: null,
    buyer_id: TESTER,
    item_id: want.ID,
    price: 4200,
    fee: 210,
    status: "open",
    order_type: "buy",
    created_at: minsAgo(700),
  });
  stone(TESTER, -4200, "public_market_buy_order_reserve", minsAgo(700), wantId);
  add("marketOpenSell", sellCount + 2);
  add("marketOpenBuy", 7);
  for (let i = 0; i < 15; i++) {
    const seller = FAKES[i % 24].id,
      buyer = FAKES[(i + 7) % 24].id;
    const isTesterSale = i === 0,
      isTesterBuy = i === 1;
    const item = pick(pool).ID;
    const price = pick([600, 900, 1200, 1800, 2600, 3900]);
    const fee = Math.ceil((price * 5) / 100);
    let soldAt = isTesterSale ? minsAgo(25) : at(ri(0, 6), ri(8, 23), ri(0, 59));
    if (soldAt > NOW) soldAt = minsAgo(ri(3, 50));
    const row = {
      seller_id: isTesterSale ? TESTER : seller,
      buyer_id: isTesterBuy ? TESTER : buyer,
      item_id: item,
      price,
      fee,
      status: "sold",
      sold_at: soldAt,
      order_type: i % 4 === 3 ? "buy" : "sell",
      created_at: new Date(soldAt.getTime() - ri(1, 48) * 3600000),
    };
    if (isTesterSale || isTesterBuy) {
      const id = await insT("public_market", row);
      if (isTesterSale) stone(TESTER, price - fee, "public_market_sell", soldAt, id);
      if (isTesterBuy) {
        stone(TESTER, -price, "public_market_buy", soldAt, id);
        if (!testerOwned.has(item)) {
          const p = pool.find(x => x.ID === item);
          await insT(
            "inventory",
            {
              userId: TESTER,
              itemId: item,
              itemAmount: 1,
              attributes: JSON.stringify([{ key: "star", value: Number(p.Star) }]),
              note: "public_market:buy:" + id,
              createDTM: soldAt,
            },
            "ID"
          );
        }
      }
    } else await knex("public_market").insert(row);
    add("marketSold");
  }

  // ---- 7. world boss ----
  const season = await knex("world_boss_season")
    .where({ status: "active", active_slot: 1 })
    .first();
  if (season) {
    const rounds = await knex("world_boss_round as r")
      .join("world_boss_season_boss as b", "r.season_boss_id", "b.id")
      .where("b.season_id", season.id)
      .orderBy("b.position")
      .select("r.id");
    const roundId = rounds[0].id;
    const sStart = new Date(season.start_time || at(1));
    const sEnd = Math.min(NOW.getTime() - 60000, new Date(season.end_time).getTime());
    const when = frac => new Date(sStart.getTime() + (sEnd - sStart.getTime()) * frac);
    const jobs = ["adventurer", "swordman", "thief", "mage"];
    const openEffects = [];
    let n = 0;
    for (const [i, f] of FAKES.slice(0, 16).entries()) {
      const job = jobs[i % 4];
      const hits = Math.max(2, 10 - Math.floor(i / 2));
      for (let h = 0; h < hits; h++) {
        const ts = when(Math.min(0.97, (h + rnd()) / (hits + 1)));
        const consume = openEffects.length && rnd() < 0.4 ? openEffects.shift() : null;
        const raw = ri(1800, 3600);
        const eff = consume ? Math.round(raw * (consume.effect_type === "seal" ? 0.5 : 0.25)) : 0;
        const cid = await ins("world_boss_contribution", {
          season_id: season.id,
          round_id: roundId,
          user_id: f.id,
          damage: raw + eff,
          raw_damage: raw,
          effect_damage: eff,
          cost: 10,
          job_key: job,
          created_at: ts,
          updated_at: ts,
        });
        await knex("world_boss_score_event").insert({
          season_id: season.id,
          round_id: roundId,
          contribution_id: cid,
          effect_id: null,
          beneficiary_user_id: f.id,
          kind: "direct",
          points: raw,
          created_at: ts,
        });
        if (consume) {
          await knex("world_boss_round_effect")
            .where({ id: consume.id })
            .update({ consumed_by_contribution_id: cid, updated_at: ts });
          await knex("world_boss_score_event").insert({
            season_id: season.id,
            round_id: roundId,
            contribution_id: cid,
            effect_id: consume.id,
            beneficiary_user_id: consume.source_user_id,
            kind: "assist",
            points: eff,
            created_at: ts,
          });
        }
        n++;
        if ((job === "adventurer" || job === "mage") && rnd() < 0.5) {
          const effId = await ins("world_boss_round_effect", {
            season_id: season.id,
            round_id: roundId,
            source_contribution_id: cid,
            source_user_id: f.id,
            effect_type: job === "mage" ? "seal" : "banner",
            value: Math.round(raw * (job === "mage" ? 0.5 : 0.25)),
            created_at: ts,
          });
          openEffects.push({
            id: effId,
            effect_type: job === "mage" ? "seal" : "banner",
            source_user_id: f.id,
          });
        }
      }
    }
    const tTimes = [when(0.15), when(0.3), when(0.45), when(0.6), minsAgo(40), minsAgo(12)];
    for (const [k, ts] of tTimes.entries()) {
      const consume = k === 5 && openEffects.length ? openEffects.shift() : null;
      const raw = ri(2000, 3200),
        eff = consume ? Math.round(raw * (consume.effect_type === "seal" ? 0.5 : 0.25)) : 0;
      const cid = await insT("world_boss_contribution", {
        season_id: season.id,
        round_id: roundId,
        user_id: TESTER,
        damage: raw + eff,
        raw_damage: raw,
        effect_damage: eff,
        cost: 10,
        job_key: "adventurer",
        created_at: ts,
        updated_at: ts,
      });
      // removal order (reverse): score events, effects, then contribution
      const at0 = manifest.rows.length - 1;
      if (consume) {
        await knex("world_boss_round_effect")
          .where({ id: consume.id })
          .update({ consumed_by_contribution_id: cid, updated_at: ts });
        await knex("world_boss_score_event").insert({
          season_id: season.id,
          round_id: roundId,
          contribution_id: cid,
          effect_id: consume.id,
          beneficiary_user_id: consume.source_user_id,
          kind: "assist",
          points: eff,
          created_at: ts,
        });
      }
      await knex("world_boss_score_event").insert({
        season_id: season.id,
        round_id: roundId,
        contribution_id: cid,
        effect_id: null,
        beneficiary_user_id: TESTER,
        kind: "direct",
        points: raw,
        created_at: ts,
      });
      manifest.rows.push({
        table: "world_boss_round_effect",
        where: { source_contribution_id: cid },
      });
      manifest.rows.push({ table: "world_boss_score_event", where: { contribution_id: cid } });
      if (k === 2)
        await knex("world_boss_round_effect").insert({
          season_id: season.id,
          round_id: roundId,
          source_contribution_id: cid,
          source_user_id: TESTER,
          effect_type: "banner",
          value: Math.round(raw * 0.25),
          created_at: ts,
        });
      void at0;
    }
    counts.worldBoss = n + " fake hits (16 players) + 6 tester hits on season " + season.id;
  } else counts.worldBoss = "skipped: no active season";

  // ---- 8. sponsorships ----
  const methods = ["LINE Pay", "街口支付", "銀行轉帳", "超商代碼", "PayPal"];
  const spPlan = [
    [TESTER, 300, "month_plus", 5, at(40)],
    [TESTER, 150, "month", 3, at(5)],
    [FAKES[0].id, 1200, "season", 3, at(70)],
    [FAKES[0].id, 600, "month_plus", 2, at(12)],
    [FAKES[1].id, 900, "season", 2, at(55)],
    [FAKES[2].id, 450, "month", 4, at(33)],
    [FAKES[3].id, 300, null, 0, at(21)],
    [FAKES[4].id, 180, "month", 2, at(9)],
    [FAKES[5].id, 90, null, 0, at(3)],
    [FAKES[6].id, 60, "month", 1, at(1)],
    [FAKES[7].id, 240, "month", 2, at(15)],
    [FAKES[8].id, 120, null, 0, at(27)],
    [FAKES[9].id, 60, null, 0, at(44)],
    [null, 200, null, 0, at(2)],
  ];
  for (const [i, [u, amount, cardKey, cardCount, receivedAt]] of spPlan.entries()) {
    const userId = u ? uid[u] : null;
    const type = i % 4 === 2 ? "history" : "new";
    const method = methods[i % methods.length];
    const fp = crypto
      .createHash("sha256")
      .update(
        JSON.stringify([
          type,
          userId,
          "TWD",
          amount.toFixed(2),
          receivedAt.toISOString().replace(/\.\d{3}Z$/, "Z"),
          method,
          null,
          TAG,
          cardKey,
          cardKey ? cardCount : 0,
        ])
      )
      .digest("hex");
    const row = {
      request_id: uuid(),
      fingerprint: fp,
      type,
      user_id: userId,
      currency: "TWD",
      amount,
      received_at: receivedAt,
      payment_method: method,
      external_ref: null,
      note: TAG,
      card_key: cardKey,
      card_count: cardKey ? cardCount : 0,
      operator_user_id: TESTER,
      bound_at: null,
      created_at: receivedAt,
    };
    const mine = u === TESTER || u === null;
    const spId = mine ? await insT("sponsorship", row) : await ins("sponsorship", row);
    if (mine)
      manifest.rows.push(
        { table: "sponsorship_audit", where: { sponsorship_id: spId } },
        { table: "subscribe_card_coupon", where: { sponsorship_id: spId } }
      );
    await knex("sponsorship_audit").insert({
      sponsorship_id: spId,
      action: "create",
      operator_user_id: TESTER,
      payload_snapshot: JSON.stringify({ ...row, received_at: receivedAt.toISOString() }),
      created_at: receivedAt,
    });
    for (let c = 0; c < (cardKey ? cardCount : 0); c++) {
      const used = c < Math.ceil(cardCount / 2);
      await knex("subscribe_card_coupon").insert({
        subscribe_card_key: cardKey,
        serial_number: uuid(),
        status: used ? 1 : 0,
        used_at: used ? new Date(receivedAt.getTime() + 3600000 * (c + 1)) : null,
        used_by: used ? u : null,
        issued_by: TESTER,
        sponsorship_id: spId,
        created_at: receivedAt,
      });
      add("serialCards");
    }
    add("sponsorships");
  }

  // ---- tester goddess stones: realistic income rows + balancing row => 48,000 ----
  const incomes = [
    [500, "daily_ration", at(0, 0, 3), "month_plus"],
    [150, "daily_quest", at(0, 0, 41)],
    [30, "achievement_reward", at(0, 0, 52)],
    [2400, "daily_quest_weekly", at(7, 22, 0)],
    [8000, "worldboss_season_reward", at(32, 21, 30), "seed"],
    [20000, "janken_season_end_reward", at(14, 0, 5)],
    [3600, "gacha_repeat_reward", at(4, 21, 5)],
    [
      -20000,
      "signin_makeup",
      at(NOW.getDate() - 7, 22, 10),
      ymd(new Date(NOW.getFullYear(), NOW.getMonth(), 5)),
    ],
  ];
  for (const [d, kind, ts, ref] of incomes) stone(TESTER, d, kind, ts > NOW ? minsAgo(5) : ts, ref);
  const held = await knex("stone_balance").where({ user_id: TESTER }).first("balance");
  const bal =
    Number(held ? held.balance : 0) +
    stoneQueue.filter(r => r.user_id === TESTER).reduce((sum, r) => sum + r.amount, 0);
  if (bal !== 48000) stone(TESTER, 48000 - bal, "legacy", at(60));
  await writeStones();
  counts.testerGodStones = 48000;

  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));

  // ---- 9. redis ----
  const gachaRank = await knex("inventory")
    .select("userId")
    .count({ cnt: "itemId" })
    .groupBy("userId")
    .orderBy("cnt", "desc")
    .limit(10);
  const names = Object.fromEntries(
    (
      await knex("user")
        .whereIn(
          "platform_id",
          gachaRank.map(r => r.userId)
        )
        .select("platform_id", "display_name")
    ).map(r => [r.platform_id, r.display_name])
  );
  const deleted = await withRedis(async r => {
    let n = 0;
    for (const p of ["*C5eed000000*", "*U5eed000000*", "achievement:ranking:*", "gacha:rank:*"])
      n += await delPattern(r, p);
    for (const [k, v] of redisSets) await r.set(k, JSON.stringify(v), { EX: 30 * 86400 });
    // The key GachaRankService reads for the default top ten with names.
    await r.set(
      "gacha:rank:0",
      JSON.stringify(gachaRank.map(x => ({ ...x, displayName: names[x.userId] || "路人甲" }))),
      { EX: 86400 }
    );
    return n;
  });
  counts.redis =
    "deleted " +
    deleted +
    " stale keys; set " +
    redisSets.length +
    " group/member caches (30d) + gacha:rank:0 (24h)";
}

(async () => {
  try {
    await removeAll();
    if (!REMOVE) await seed();
    console.log(JSON.stringify(counts, null, 1));
  } catch (e) {
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
    console.error(e);
    process.exitCode = 1;
  } finally {
    await knex.destroy();
  }
})();
