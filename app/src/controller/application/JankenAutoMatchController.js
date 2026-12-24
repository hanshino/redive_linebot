const { toUtc8Date } = require("../../util/date");
const JankenAutoMatchParticipant = require("../../model/application/JankenAutoMatchParticipant");
const {
  getTodayResult,
  resultForParticipant,
} = require("../../service/JankenAutoMatchResultService");
const { DefaultLogger } = require("../../util/Logger");

exports.api = {
  today: async (req, res) => {
    const userId = req.profile && req.profile.userId;
    if (!userId) return res.status(401).json({ error: "unauthenticated" });
    try {
      return res.json(await getTodayResult(userId));
    } catch {
      DefaultLogger.error("janken.auto-match.today failed");
      return res.status(500).json({ error: "internal_error" });
    }
  },
  history: async (req, res) => {
    const userId = req.profile && req.profile.userId;
    if (!userId) return res.status(401).json({ error: "unauthenticated" });
    try {
      const rawLimit = req.query.limit;
      const requestedLimit =
        typeof rawLimit === "string" && rawLimit.trim() ? Number(rawLimit) : NaN;
      const limit = Number.isFinite(requestedLimit)
        ? Math.max(1, Math.min(60, Math.trunc(requestedLimit)))
        : 30;
      const participants = await JankenAutoMatchParticipant.findRecentByUser(userId, limit);
      // ponytail: at most 60 rows, ~3 queries per completed result; batch if this ceiling grows.
      const items = await Promise.all(
        participants.map(participant =>
          resultForParticipant(
            participant,
            // mysql2 parses DATE at +08:00 midnight, independent of the Node process timezone.
            participant.run_date instanceof Date
              ? toUtc8Date(participant.run_date)
              : participant.run_date
          )
        )
      );
      return res.json({ items });
    } catch {
      DefaultLogger.error("janken.auto-match.history failed");
      return res.status(500).json({ error: "internal_error" });
    }
  },
};
