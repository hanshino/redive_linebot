import { Router } from "express";
import * as handler from "../../handler/subscription/SponsorshipHandler";
import { positiveIdParam } from "../../middleware/idParam";
import { noStore } from "../../middleware/noStore";
import { verifySponsorshipOwner, verifyToken } from "../../middleware/validation";
import { translateErrors } from "../../middleware/apiError";

export const router = Router();

const playerId = positiveIdParam("id", 400, handler.INVALID_PLAYER_ID);
const sponsorshipId = positiveIdParam("id", 404, handler.SPONSORSHIP_NOT_FOUND);

// 一律不快取：序號/金額等敏感值不進中間層快取。放在授權 middleware 之前，
// 讓 401/403/503 的錯誤回應也帶這個 header（見規格 §0）——否則被
// verifyToken/verifySponsorshipOwner 提早 return 的錯誤回應就漏了這個 header。
router.use("/owner/sponsorships", noStore);

// 全部端點：verifyToken -> verifySponsorshipOwner（見規格 §4）；不掛 verifyAdmin/verifyPrivilege。
// 這支 router 是直接掛在 /api 底下（無路徑前綴），必須把 middleware 綁在
// /owner/sponsorships 這個路徑上，否則會攔截到整個 /api/* 的其他請求。
router.use("/owner/sponsorships", verifyToken, verifySponsorshipOwner);

// 固定路徑一律寫在 :id 動態路由之前，避免被吃掉（見規格 §4）。
router.get("/owner/sponsorships/players", handler.searchPlayers);
router.get("/owner/sponsorships/players/:id/summary", playerId, handler.playerSummary);
router.get("/owner/sponsorships/cards", handler.cards);
router.get("/owner/sponsorships/overview", handler.overview);
router.get("/owner/sponsorships", handler.list);
router.get("/owner/sponsorships/:id", sponsorshipId, handler.detail);
router.post("/owner/sponsorships", handler.create);
router.post("/owner/sponsorships/:id/bind", sponsorshipId, handler.bind);

router.use("/owner/sponsorships", translateErrors(handler.toApiError));
