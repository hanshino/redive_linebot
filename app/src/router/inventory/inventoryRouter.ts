import { Router } from "express";
import * as handler from "../../handler/inventory/InventoryHandler";
import { verifyToken } from "../../middleware/validation";

export const router = Router();

// 取得所有物品
router.get("/inventory", verifyToken, handler.all);

// 取得角色池
router.get("/inventory/pool", handler.getPool);

router.get("/inventory/total-god-stone", verifyToken, handler.totalGodStone);
