const express = require("express");
const router = express.Router();
const { race } = require("../model/application/Race");
const { raceBet } = require("../model/application/RaceBet");
const RaceService = require("../service/RaceService");
const { verifyToken } = require("../middleware/validation");
const config = require("config");

const trackLength = config.get("minigame.race.trackLength");
const { minAmount, maxAmount, feeRate } = config.get("minigame.race.bet");
const betRules = { minAmount, maxAmount, feeRate };

function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}

// Public: get current race status
router.get(
  "/current",
  asyncHandler(async (req, res) => {
    let targetRace = await race.getActive();

    if (!targetRace) {
      targetRace = await race.knex
        .where("status", "finished")
        .orderBy("finished_at", "desc")
        .first();
    }

    if (!targetRace) {
      return res.json({ race: null });
    }

    const [details, settled] = await Promise.all([
      RaceService.getRaceDetails(targetRace.id),
      RaceService.getSettlement(targetRace),
    ]);
    res.json({ race: targetRace, trackLength, betRules, ...details, ...settled });
  })
);

// Auth: get my bets for current race (must be before /:raceId)
router.get(
  "/current/my-bets",
  verifyToken,
  asyncHandler(async (req, res) => {
    const { userId } = req.profile;
    const activeRace = await race.getActive();
    if (!activeRace) return res.json({ bets: [] });

    const bets = await raceBet.getUserBets(activeRace.id, userId);
    res.json({ bets });
  })
);

// Auth: get user's bet history with settlement details
router.get(
  "/my-history",
  verifyToken,
  asyncHandler(async (req, res) => {
    const { userId } = req.profile;
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
    const result = await raceBet.getUserBetHistory(userId, limit);
    res.json(result);
  })
);

// Auth: place bet
router.post(
  "/bet",
  verifyToken,
  asyncHandler(async (req, res) => {
    const { userId } = req.profile;
    const { raceId, runnerId, amount } = req.body;

    if (!raceId || !runnerId || !amount) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    // `unlocked` is for the chat reply; the HTTP response keeps its existing shape.
    // eslint-disable-next-line no-unused-vars
    const { unlocked, ...result } = await RaceService.placeBet(
      userId,
      raceId,
      runnerId,
      parseInt(amount, 10)
    );
    res.json(result);
  })
);

// Public: get most recently finished race
router.get(
  "/recent-finished",
  asyncHandler(async (req, res) => {
    const lastFinished = await race.knex
      .where("status", "finished")
      .orderBy("finished_at", "desc")
      .first();

    if (!lastFinished) return res.json({ race: null });

    const details = await RaceService.getRaceDetails(lastFinished.id);
    res.json({ race: lastFinished, ...details });
  })
);

// Public: get recent finished races history (winner summary)
router.get(
  "/history",
  asyncHandler(async (req, res) => {
    const limit = Math.min(parseInt(req.query.limit, 10) || 5, 20);
    const history = await race.getRecentFinished(limit);
    res.json({ history });
  })
);

// Public: get finished race result (must be last — catches /:raceId)
router.get(
  "/:raceId",
  asyncHandler(async (req, res) => {
    const { raceId } = req.params;
    const raceData = await race.find(raceId);
    if (!raceData) return res.status(404).json({ error: "Race not found" });

    const [details, settled] = await Promise.all([
      RaceService.getRaceDetails(raceId),
      RaceService.getSettlement(raceData),
    ]);
    res.json({ race: raceData, trackLength, ...details, ...settled });
  })
);

module.exports = router;
