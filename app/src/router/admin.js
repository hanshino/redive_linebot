"use strict";

/**
 * Every /api/admin endpoint lives under this router, and its first layer is the admin guard:
 * a session, an admin row, and privilege 5 or more. Nothing mounted here can be reached
 * without it, whatever order other routers are mounted in. Routes that need more say so
 * themselves with `verifyPrivilege(9)`.
 */
const router = require("express").Router();
const { requireAdmin, verifyPrivilege } = require("../middleware/validation");
const GachaHandler = require("../handler/Gacha");
const GachaBannerHandler = require("../handler/GachaBanner");
const GlobalOrdersController = require("../controller/application/GlobalOrders");
const { admin: EquipmentRouter } = require("./Equipment");
const { admin: CouponRouter } = require("./Coupon");
const { admin: WorldBossRouter } = require("./WorldBoss");
const { admin: GodStoneShopRouter } = require("./GodStoneShop");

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
router.get("/gacha-banners", GachaBannerHandler.listBanners);
router.get("/gacha-banners/:id", GachaBannerHandler.getBanner);
router.post("/gacha-banners", verifyPrivilege(9), GachaBannerHandler.createBanner);
router.put("/gacha-banners/:id", verifyPrivilege(9), GachaBannerHandler.updateBanner);
router.delete("/gacha-banners/:id", verifyPrivilege(9), GachaBannerHandler.deleteBanner);

/**
 * 取得管理員全群指令
 */
router.get("/global-orders", GlobalOrdersController.api.showGlobalOrders);

/**
 * 新增管理員全群指令
 */
router.post("/global-orders", verifyPrivilege(9), GlobalOrdersController.api.insertGlobalOrders);

/**
 * 編輯管理員全群指令
 */
router.put("/global-orders", verifyPrivilege(9), GlobalOrdersController.api.updateGlobalOrders);

/**
 * 刪除管理員全群指令
 */
router.delete(
  "/global-orders/:orderKey",
  verifyPrivilege(9),
  GlobalOrdersController.api.deleteGlobalOrders
);

module.exports = router;
