"use strict";

/**
 * Every /api/admin endpoint lives under this router, and its first layer is the admin guard:
 * a session, an admin row, and privilege 5 or more. Nothing mounted here can be reached
 * without it, whatever order other routers are mounted in. Routes that need more say so
 * themselves with `verifyPrivilege(9)`.
 */
const router = require("express").Router();
const { requireAdmin, verifyPrivilege } = require("../middleware/validation");
const gacha = require("../controller/princess/gacha");
const GachaBannerController = require("../controller/princess/GachaBannerController");
const GlobalOrdersController = require("../controller/application/GlobalOrders");
const { api: GodStoneShopApi } = require("../controller/princess/GodStoneShop");
const { admin: EquipmentRouter } = require("./Equipment");
const { admin: CouponRouter } = require("./Coupon");
const { admin: WorldBossRouter } = require("./WorldBoss");

router.use(requireAdmin(5));

router.use(EquipmentRouter);
router.use(CouponRouter);
router.use(WorldBossRouter);
router.use("/god-stone-shop", GodStoneShopApi.admin);

/**
 * 管理員轉蛋資料
 */
router.get("/gacha-pool", gacha.api.showGachaPool);

/**
 * 編輯管理員轉蛋資料
 */
router.put("/gacha-pool", verifyPrivilege(9), gacha.api.updateCharacter);

/**
 * 新增管理員轉蛋資料
 */
router.post("/gacha-pool", verifyPrivilege(9), gacha.api.insertCharacter);

/**
 * 刪除管理員轉蛋資料
 */
router.delete("/gacha-pool/:id", verifyPrivilege(9), gacha.api.deleteCharacter);

/**
 * 轉蛋 Banner 管理
 */
router.get("/gacha-banners", GachaBannerController.listBanners);
router.get("/gacha-banners/:id", GachaBannerController.getBanner);
router.post("/gacha-banners", verifyPrivilege(9), GachaBannerController.createBanner);
router.put("/gacha-banners/:id", verifyPrivilege(9), GachaBannerController.updateBanner);
router.delete("/gacha-banners/:id", verifyPrivilege(9), GachaBannerController.deleteBanner);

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
