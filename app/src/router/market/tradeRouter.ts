import { Router } from "express";
import * as handler from "../../handler/market/TradeHandler";
import { verifyToken } from "../../middleware/validation";

export const router = Router();

router.post("/trades", verifyToken, handler.create);

// 提供商品方，可以查看自己的交易紀錄
router.get("/trades", verifyToken, handler.all);
