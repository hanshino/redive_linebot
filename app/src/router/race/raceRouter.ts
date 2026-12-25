import { Router } from "express";
import * as handler from "../../handler/race/RaceHandler";
import { verifyToken } from "../../middleware/validation";

export const router = Router();

router.get("/current", handler.current);
router.get("/current/my-bets", verifyToken, handler.myBets);
router.get("/my-history", verifyToken, handler.myHistory);
router.post("/bet", verifyToken, handler.placeBet);
router.get("/recent-finished", handler.recentFinished);
router.get("/history", handler.history);
// Must be last: it catches every other path.
router.get("/:raceId", handler.show);
