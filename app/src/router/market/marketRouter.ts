import { Router } from "express";
import * as handler from "../../handler/market/MarketHandler";
import { verifyToken } from "../../middleware/validation";

export const router = Router();

router.get("/market/:id", verifyToken, handler.show);
router.post("/market/:id/transactions", verifyToken, handler.transaction);
router.delete("/market/:id/transactions", verifyToken, handler.cancel);
