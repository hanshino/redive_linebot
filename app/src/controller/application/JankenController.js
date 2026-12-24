// eslint-disable-next-line no-unused-vars
const { Context, getClient } = require("../../lib/bot");
const { text } = require("../../lib/bot");
const get = require("lodash/get");
const config = require("config");
const i18n = require("../../util/i18n");
const LineClient = getClient("line");
const jankenTemplate = require("../../templates/application/Janken");
const JankenRating = require("../../model/application/JankenRating");
const JankenRecords = require("../../model/application/JankenRecords");
const JankenMatchService = require("../../service/JankenMatchService");
const { DefaultLogger } = require("../../util/Logger");
const { notifyUnlocks } = require("../../service/achievementNotifier");
const JankenSeason = require("../../model/application/JankenSeason");
const JankenSeasonSnapshot = require("../../model/application/JankenSeasonSnapshot");
const JankenDailyRewardLog = require("../../model/application/JankenDailyRewardLog");
const { yesterdayUtc8 } = require("../../util/date");

const baseUrl = `https://${process.env.APP_DOMAIN}`;
const ASSET_VERSION = Date.now();
const jankenAsset = name => `${baseUrl}/bot-assets/janken/${name}?v=${ASSET_VERSION}`;
// Relative-path variant for browser-facing API responses. Same-origin in
// dev (via Vite proxy) and prod (via Traefik), so it dodges the DNS issue
// when APP_DOMAIN is a non-resolvable local hostname like `redivebot.local`.
const webJankenAsset = name => `/bot-assets/janken/${name}?v=${ASSET_VERSION}`;
const BountySender = { name: "懸賞官", iconUrl: jankenAsset("bounty.png") };

exports.router = [
  text(/^[.#/](猜拳段位|猜拳rank)/, queryRank),
  text(/^[.#/](猜拳)/, duel),
  text(/^[.#/](決鬥|duel)/, duel),
  text(/^[.#/](猜拳(擂台|(大|比)賽)|hold)/, holdingChallenge),
];

/**
 * 查詢猜拳段位
 * @param {Context} context
 */
async function queryRank(context) {
  const { userId, displayName } = context.event.source;

  if (!userId) {
    return;
  }

  const rating = await JankenRating.findOrCreate(userId);
  const rankLabel = JankenRating.getRankLabel(rating.elo);
  const rankImageKey = JankenRating.getRankImageKey(rating.elo);
  const rankTier = JankenRating.getRankTier(rating.elo);
  const maxBet = JankenRating.getMaxBet(rankTier);
  const nextTierElo = JankenRating.getNextTierElo(rating.elo);
  const eloToNext = nextTierElo !== null ? nextTierElo - rating.elo : null;
  const totalGames = rating.win_count + rating.lose_count + rating.draw_count;
  const serverRank = totalGames > 0 ? await JankenRating.getServerRank(userId) : null;
  const winRate = totalGames > 0 ? Math.round((rating.win_count / totalGames) * 100) : 0;

  const season = await JankenSeason.getActive();
  // Daily-reward cron stores reward_date = yesterday-TPE (the play day).
  // "今日獎勵" means the reward credited today, which corresponds to that row.
  const todayRewardRow = await JankenDailyRewardLog.getByUserAndDate(userId, yesterdayUtc8());
  const todayReward = todayRewardRow
    ? { type: todayRewardRow.reward_type, amount: todayRewardRow.amount }
    : null;
  const lifetime = {
    win: (rating.lifetime_win_count || 0) + rating.win_count,
    lose: (rating.lifetime_lose_count || 0) + rating.lose_count,
    draw: (rating.lifetime_draw_count || 0) + rating.draw_count,
  };

  const rankCard = jankenTemplate.generateRankCard({
    displayName,
    rankLabel,
    rankImageKey,
    elo: rating.elo,
    winCount: rating.win_count,
    loseCount: rating.lose_count,
    drawCount: rating.draw_count,
    winRate,
    streak: rating.streak,
    maxStreak: rating.max_streak,
    bounty: rating.bounty,
    eloToNext,
    serverRank,
    maxBet,
    baseUrl,
    seasonId: season ? season.id : null,
    lifetime,
    todayReward,
  });

  await context.replyFlex(
    `${displayName || "玩家"} 的猜拳段位：${rankLabel}（積分 ${rating.elo}）`,
    rankCard
  );
}

/**
 * 實現決鬥功能，可以與其他人決鬥
 * @param {Context} context
 */
async function duel(context) {
  const { mention } = context.event.message;
  const mentionees = get(mention, "mentionees", []);
  const { groupId, type, displayName, pictureUrl, userId } = context.event.source;

  if (type !== "group") {
    await context.replyText(i18n.__("message.duel.only_in_group"));
    return;
  } else if (mentionees.length === 0) {
    await context.replyText(i18n.__("message.duel.usage"));
    return;
  } else if (mentionees.length > 1) {
    await context.replyText(i18n.__("message.duel.too_many_mentions"));
    return;
  }

  if (!userId) {
    await context.replyText(i18n.__("message.duel.failed_to_get_user_id"));
    return;
  }

  const { userId: targetUserId, index, length } = mentionees[0];

  if (!targetUserId) {
    await context.replyText(i18n.__("message.duel.failed_to_get_target_user_id"));
    return;
  }

  if (userId === targetUserId) {
    await context.replyText(i18n.__("message.duel.self_duel"));
    return;
  }

  // Extract optional bet amount from message text (e.g. /猜拳 @player 100)
  let betAmount = 0;
  const rawText = context.event.message.text;
  const textWithoutMention = rawText.substr(0, index) + rawText.substr(index + length);
  const betMatch = textWithoutMention.match(/(\d+)\s*$/);
  if (betMatch) {
    betAmount = parseInt(betMatch[1], 10);
  }

  const started = await JankenMatchService.startDuel({
    p1UserId: userId,
    p2UserId: targetUserId,
    betAmount,
  });
  if (started.status === "invalid_bet") {
    await context.replyText(i18n.__(started.error, started.errorParams));
    return;
  }
  if (started.status === "insufficient_funds") {
    await context.replyText(
      i18n.__("message.duel.insufficient_funds", { balance: started.balance })
    );
    return;
  }

  // 決鬥已成立（賭金已託管、被挑戰者可能已代選出拳）：查不到對手名字也要把決鬥卡發出去。
  const targetProfile = await LineClient.getGroupMemberProfile(groupId, targetUserId).catch(
    () => null
  );

  const pkBubble = jankenTemplate.generateDuelCard({
    p1IconUrl: pictureUrl || "https://i.imgur.com/469kcyB.png",
    p2IconUrl: get(targetProfile, "pictureUrl", "https://i.imgur.com/469kcyB.png"),
    p1Uid: userId,
    p2Uid: targetUserId,
    uuid: started.matchId,
    betAmount,
    title: "",
    baseUrl,
  });

  await context.replyText(
    i18n.__("message.duel.start", {
      displayName,
      targetDisplayName: get(targetProfile, "displayName", "未知玩家"),
    })
  );
  await context.replyFlex(
    `${displayName || "玩家"} 向 ${get(targetProfile, "displayName", "未知玩家")} 發起猜拳決鬥`,
    pkBubble
  );
}

/**
 * 把一場已結算的對局回覆到群組：結果卡、成就通知、懸賞訊息。
 * 決鬥與擂台共用；p1 為發起者／擂主，p2 為被挑戰者／挑戰者。
 * @param {Context} context
 * @param {Object} outcome JankenMatchService 回傳的 settled 結果
 */
async function replyOutcome(context, outcome) {
  const { p1UserId, p2UserId, p1Result, winnerUserId } = outcome;
  const { groupId } = context.event.source;

  // 對局已經結算，查不到名字不該讓結果卡發不出去。
  const [p1Profile, p2Profile] = await Promise.all(
    [p1UserId, p2UserId].map(id => LineClient.getGroupMemberProfile(groupId, id).catch(() => null))
  );
  const p1Name = get(p1Profile, "displayName", "未知玩家");
  const p2Name = get(p2Profile, "displayName", "未知挑戰者");
  const isDraw = p1Result === "draw";
  const winnerName = p1Result === "win" ? p1Name : p2Name;

  const resultBubble = jankenTemplate.generateResultCard({
    p1Name,
    p2Name,
    p1Choice: outcome.p1Choice,
    p2Choice: outcome.p2Choice,
    resultType: p1Result,
    winnerName,
    betAmount: outcome.betAmount,
    betWinAmount: outcome.betWinAmount,
    baseUrl,
    winnerStreak: outcome.winnerStreak,
    p1EloChange: outcome.p1EloChange,
    p2EloChange: outcome.p2EloChange,
    p1NewElo: outcome.p1NewElo,
    p2NewElo: outcome.p2NewElo,
  });

  await context.replyFlex(
    isDraw ? `${p1Name} 與 ${p2Name} 猜拳平手` : `${winnerName} 猜拳獲勝`,
    resultBubble
  );

  if (isDraw) return;

  for (const { userId, achievements } of outcome.unlocked) {
    await notifyUnlocks(context, userId, achievements);
  }

  if (outcome.loserBounty > 0) {
    await context.replyText(
      i18n.__("message.duel.streak_broken", {
        breakerName: winnerName,
        holderName: winnerUserId === p1UserId ? p2Name : p1Name,
        streak: outcome.loserPreviousStreak,
        bounty: outcome.loserBounty,
      }),
      { sender: BountySender }
    );
  }

  if (outcome.winnerBounty > 0 && outcome.winnerStreak >= 2) {
    await context.replyText(
      i18n.__("message.duel.streak_continue", {
        displayName: winnerName,
        streak: outcome.winnerStreak,
        bounty: outcome.winnerBounty,
      }),
      { sender: BountySender }
    );
  }
}

/**
 * 決定出拳 (postback handler for action: "janken")
 * @param {Context} context
 * @param {import("../../lib/bot").Props} props
 * @param {Object} props.payload
 */
exports.decide = async (context, { payload }) => {
  const { uuid: matchId, userId: p1UserId, targetUserId: p2UserId, betAmount = 0 } = payload;
  const { userId, groupId } = context.event.source;

  const outcome = await JankenMatchService.playDuel({
    matchId,
    p1UserId,
    p2UserId,
    betAmount,
    userId,
    choice: get(payload, "type", "random"),
    groupId,
  });

  if (outcome.status === "expired") {
    await context.replyText(i18n.__("message.duel.match_expired"));
  } else if (outcome.status === "insufficient_funds") {
    await context.replyText(
      i18n.__("message.duel.insufficient_funds", { balance: outcome.balance })
    );
  } else if (outcome.status === "settled") {
    await replyOutcome(context, outcome);
  }
};

/**
 * 實現挑戰功能，舉辦方可以接受任何人的挑戰
 * @param {Context} context
 */
async function holdingChallenge(context) {
  const { userId, pictureUrl, displayName, groupId, type } = context.event.source;

  if (type !== "group") {
    await context.replyText(i18n.__("message.duel.only_in_group"));
    return;
  }

  if (!userId) {
    return;
  }

  const [, title = ""] = context.event.message.text.split(/\s+/);

  const holderBubble = jankenTemplate.generateArenaCard({
    userId,
    groupId,
    iconUrl: pictureUrl || "https://i.imgur.com/469kcyB.png",
    title,
    baseUrl,
  });

  await context.replyText(i18n.__("message.duel.holding_manual", { displayName }));
  await context.replyFlex(`${displayName || "玩家"} 開擂台，來挑戰猜拳大賽`, holderBubble);
}

/**
 * 挑戰/舉辦方出拳 (postback handler for action: "challenge")
 * @param {Context} context
 * @param {import("../../lib/bot").Props} props
 */
exports.challenge = async (context, { payload }) => {
  const { userId: holderUserId, groupId } = payload;
  const { userId, displayName } = context.event.source;

  if (!userId) {
    return;
  }

  DefaultLogger.info(
    `[Janken] ${userId} ${userId === holderUserId ? "holder" : "challenger"} action vs ${holderUserId}`
  );

  const outcome = await JankenMatchService.playArena({
    groupId,
    holderUserId,
    userId,
    choice: get(payload, "type", "random"),
  });

  if (outcome.status === "queued") {
    const holderProfile = await LineClient.getGroupMemberProfile(
      context.event.source.groupId,
      holderUserId
    );
    await context.replyText(
      i18n.__("message.duel.challenge_success", {
        targetDisplayName: get(holderProfile, "displayName", "未知玩家"),
        displayName,
      })
    );
  } else if (outcome.status === "no_challenger") {
    DefaultLogger.info(`[Janken] ${holderUserId} has no challenger yet`);
  } else if (outcome.status === "settled") {
    await replyOutcome(context, outcome);
  }
};

exports.api = {};

exports.api.rankings = async (req, res) => {
  try {
    const ratings = await JankenRating.getTopRankings(20);
    const season = await JankenSeason.getActive();

    const items = ratings.map((r, index) => {
      const total = r.win_count + r.lose_count + r.draw_count;
      const winRate = total > 0 ? Math.round((r.win_count / total) * 1000) / 10 : 0;

      return {
        rank: index + 1,
        displayName: r.display_name || `玩家${index + 1}`,
        rankLabel: JankenRating.getRankLabel(r.elo),
        rankTier: r.rank_tier,
        rankImage: webJankenAsset(`${JankenRating.getRankImageKey(r.elo)}.png`),
        elo: r.elo,
        winCount: r.win_count,
        loseCount: r.lose_count,
        drawCount: r.draw_count,
        winRate,
        streak: r.streak,
      };
    });

    res.json({ seasonId: season ? season.id : null, items });
  } catch (err) {
    console.error("[Janken Rankings API]", err);
    res.status(500).json({ message: "Failed to fetch rankings" });
  }
};

exports.api.me = async (req, res) => {
  try {
    const { userId } = req.profile;
    const [rating, season] = await Promise.all([
      JankenRating.find(userId),
      JankenSeason.getActive(),
    ]);
    const tiers = config.get("minigame.janken.elo.tiers").map(t => ({
      key: t.key,
      name: t.name,
      minElo: t.minElo,
    }));
    if (!rating) return res.json({ seasonId: season ? season.id : null, tiers, rating: null });

    res.json({
      seasonId: season ? season.id : null,
      tiers,
      rating: {
        elo: rating.elo,
        tierKey: JankenRating.getRankTier(rating.elo),
        rankLabel: JankenRating.getRankLabel(rating.elo),
        serverRank: await JankenRating.getServerRank(userId),
        winCount: rating.win_count,
        loseCount: rating.lose_count,
        drawCount: rating.draw_count,
        streak: rating.streak,
        maxStreak: rating.max_streak,
        bounty: rating.bounty,
      },
    });
  } catch (err) {
    console.error("[Janken Me API]", err);
    res.status(500).json({ message: "Failed to fetch rating" });
  }
};

exports.api.bounties = async (req, res) => {
  try {
    const rows = await JankenRating.getBountyBoard(12);
    res.json(
      rows.map(r => ({
        displayName: r.display_name || "神秘玩家",
        rankLabel: JankenRating.getRankLabel(r.elo),
        streak: r.streak,
        bounty: r.bounty,
      }))
    );
  } catch (err) {
    console.error("[Janken Bounties API]", err);
    res.status(500).json({ message: "Failed to fetch bounties" });
  }
};

exports.api.recentMatches = async (req, res) => {
  try {
    const matches = await JankenRecords.getRecentMatches(20);
    const resultMap = { 1: "win", 2: "lose", 0: "draw" };
    const choiceMap = { rock: "石頭", paper: "布", scissors: "剪刀" };

    const result = matches.map(m => ({
      id: m.id,
      player1: {
        displayName: m.p1_display_name || "未知玩家",
        choice: choiceMap[m.p1_choice] || m.p1_choice,
        result: resultMap[m.p1_result] || "draw",
      },
      player2: {
        displayName: m.p2_display_name || "未知玩家",
        choice: choiceMap[m.p2_choice] || m.p2_choice,
        result: resultMap[m.p2_result] || "draw",
      },
      betAmount: m.bet_amount || 0,
      eloChange: m.elo_change || 0,
      streakBroken: m.streak_broken || null,
      bountyWon: m.bounty_won || null,
      createdAt: m.created_at,
    }));

    res.json(result);
  } catch (err) {
    console.error("[Janken Recent Matches API]", err);
    res.status(500).json({ message: "Failed to fetch recent matches" });
  }
};

exports.api.seasons = async (req, res) => {
  try {
    const seasons = await JankenSeason.list(50);
    res.json(seasons);
  } catch (err) {
    console.error("[Janken Seasons API]", err);
    res.status(500).json({ message: "Failed to fetch seasons" });
  }
};

exports.api.seasonTop = async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ message: "Invalid season id" });
    const rows = await JankenSeasonSnapshot.getBySeason(id);
    res.json(rows);
  } catch (err) {
    console.error("[Janken Season Top API]", err);
    res.status(500).json({ message: "Failed to fetch season top" });
  }
};

exports.api.todayReward = async (req, res) => {
  try {
    const userId = req.query.userId;
    if (!userId) return res.status(400).json({ message: "userId required" });
    const row = await JankenDailyRewardLog.getByUserAndDate(userId, yesterdayUtc8());
    res.json(row || null);
  } catch (err) {
    console.error("[Janken Today Reward API]", err);
    res.status(500).json({ message: "Failed to fetch today reward" });
  }
};
