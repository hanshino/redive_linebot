// eslint-disable-next-line no-unused-vars
const { Context } = require("../../lib/bot");
const { text } = require("../../lib/bot");
const redis = require("../../util/redis");
const AchievementEngine = require("../../service/AchievementEngine");
const UserTitleModel = require("../../model/application/UserTitle");
const UserAchievementModel = require("../../model/application/UserAchievement");
const UserModel = require("../../model/application/UserModel");
const AchievementTemplate = require("../../templates/application/Achievement");
const { toPublicList } = require("../../service/achievementPublicView");

const RANKING_CACHE_KEY = "AchievementRanking_v2";
const RANKING_CACHE_TTL = 60 * 60;

exports.router = [text(/^[.#/](成就|achievement|adv)$/, showAchievements)];

exports.titleRouter = [text(/^[.#/](稱號|title)$/, showTitles)];

exports.adminRouter = [];

async function showAchievements(context) {
  const { userId, displayName } = context.event.source;
  const summary = await AchievementEngine.getUserSummary(userId);

  if (summary.unlocked === 0 && summary.nearCompletion.length === 0) {
    return context.replyText(AchievementTemplate.generateNoDataText());
  }

  const flex = AchievementTemplate.generateSummaryFlex({ ...summary, displayName });
  return context.replyFlex(
    `${displayName || "玩家"} 的成就：已解鎖 ${summary.unlocked} / ${summary.total}`,
    flex
  );
}

async function showTitles(context) {
  const { userId, displayName } = context.event.source;
  const titles = await UserTitleModel.findByUser(userId);

  if (titles.length === 0) {
    return context.replyText(AchievementTemplate.generateNoTitlesText());
  }

  const flex = AchievementTemplate.generateTitlesFlex(titles);
  return context.replyFlex(`${displayName || "玩家"} 的稱號（共 ${titles.length} 個）`, flex);
}

exports.api = {
  async getAll(req, res) {
    try {
      const AchievementModel = require("../../model/application/Achievement");
      const achievements = await AchievementModel.allWithCategories();
      // 公開列表：condition / notify_* 等內部欄位不得外流（玩家會挖 API）
      res.json(toPublicList(achievements));
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  },

  async getUserAchievements(req, res) {
    try {
      const { userId } = req.params;
      const summary = await AchievementEngine.getUserSummary(userId);
      res.json(summary);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  },

  async getStats(req, res) {
    try {
      const stats = await AchievementEngine.getStats();
      res.json(stats);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  },

  async getUserTitles(req, res) {
    try {
      const { userId } = req.params;
      const titles = await UserTitleModel.findByUser(userId);
      res.json(titles);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  },

  async getRanking(req, res) {
    try {
      const cached = await redis.get(RANKING_CACHE_KEY);
      if (cached) return res.json(JSON.parse(cached));

      const rankData = await UserAchievementModel.getUnlockRank({ limit: 10 });
      // 一次查 user 表拿名字＋頭像，不再逐列打 LINE profile
      const profiles = await UserModel.getProfiles(rankData.map(data => data.user_id));
      const result = rankData.map((data, index) => {
        const profile = profiles.get(data.user_id);
        // 公開 API 不回 LINE userId
        return {
          cnt: data.cnt,
          displayName: profile?.displayName || `未知${index + 1}`,
          pictureUrl: profile?.pictureUrl || null,
        };
      });
      redis.set(RANKING_CACHE_KEY, JSON.stringify(result), { EX: RANKING_CACHE_TTL });
      res.json(result);
    } catch (err) {
      res.status(500).json({ message: err.message });
    }
  },
};
