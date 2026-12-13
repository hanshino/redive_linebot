const RankingService = require("../../service/RankingService");

/**
 * `GET /api/rankings/me` — 需登入。登入者在等級／收集／女神石／成就四個累積榜的名次。
 * 支持榜另有 `/api/support-rankings/me`（含隱藏開關），不重複放這裡。
 */
async function getMe(req, res) {
  try {
    const result = await RankingService.getMyRanks(req.profile.userId);
    res.set("Cache-Control", "no-store");
    res.json(result);
  } catch (err) {
    console.error("[Ranking] getMe", err);
    res.status(500).json({ error: "internal_error" });
  }
}

module.exports = { getMe };
