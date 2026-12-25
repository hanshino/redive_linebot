import { Router } from "express";
import * as GachaHandler from "../handler/gacha/GachaHandler";
import * as GachaBannerHandler from "../handler/gacha/GachaBannerHandler";
import * as GlobalOrdersHandler from "../handler/command/GlobalOrderHandler";
import { positiveIdParam } from "../middleware/idParam";
import { requireAdmin, verifyPrivilege } from "../middleware/validation";
import { admin as CouponRouter } from "./subscription/couponRouter";
import { admin as EquipmentRouter } from "./inventory/equipmentRouter";
import { admin as GodStoneShopRouter } from "./stone/godStoneShopRouter";
import { adminRouter as WorldBossRouter } from "./worldboss/worldBossRouter";

/**
 * Every /api/admin endpoint lives under this router, and its first layer is the admin guard:
 * a session, an admin row, and privilege 5 or more. Nothing mounted here can be reached
 * without it, whatever order other routers are mounted in. Routes that need more say so
 * themselves with `verifyPrivilege(9)`.
 */
export const router = Router();

router.use(requireAdmin(5));

router.use(EquipmentRouter);
router.use(CouponRouter);
router.use(WorldBossRouter);
router.use("/god-stone-shop", GodStoneShopRouter);

/**
 * 管理員轉蛋資料
 */
router.get("/gacha-pool", GachaHandler.showGachaPool);

/**
 * 編輯管理員轉蛋資料
 */
router.put("/gacha-pool", verifyPrivilege(9), GachaHandler.updateCharacter);

/**
 * 新增管理員轉蛋資料
 */
router.post("/gacha-pool", verifyPrivilege(9), GachaHandler.insertCharacter);

/**
 * 刪除管理員轉蛋資料
 */
router.delete("/gacha-pool/:id", verifyPrivilege(9), GachaHandler.deleteCharacter);

/**
 * 轉蛋 Banner 管理
 */
const validBannerId = positiveIdParam("id", 404, GachaBannerHandler.BANNER_NOT_FOUND);
router.get("/gacha-banners", GachaBannerHandler.listBanners);
router.get("/gacha-banners/:id", validBannerId, GachaBannerHandler.getBanner);
router.post("/gacha-banners", verifyPrivilege(9), GachaBannerHandler.createBanner);
router.put(
  "/gacha-banners/:id",
  verifyPrivilege(9),
  validBannerId,
  GachaBannerHandler.updateBanner
);
router.delete(
  "/gacha-banners/:id",
  verifyPrivilege(9),
  validBannerId,
  GachaBannerHandler.deleteBanner
);

/**
 * 取得管理員全群指令
 */
router.get("/global-orders", GlobalOrdersHandler.showGlobalOrders);

/**
 * 新增管理員全群指令
 */
router.post("/global-orders", verifyPrivilege(9), GlobalOrdersHandler.insertGlobalOrders);

/**
 * 編輯管理員全群指令
 */
router.put("/global-orders", verifyPrivilege(9), GlobalOrdersHandler.updateGlobalOrders);

/**
 * 刪除管理員全群指令
 */
router.delete(
  "/global-orders/:orderKey",
  verifyPrivilege(9),
  GlobalOrdersHandler.deleteGlobalOrders
);
