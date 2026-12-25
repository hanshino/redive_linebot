import { Router } from "express";
import * as handler from "../../handler/market/PublicMarketHandler";
import { positiveIdParam } from "../../middleware/idParam";
import { verifyToken } from "../../middleware/validation";

export const router = Router();

const validListingId = positiveIdParam("id", 404, handler.LISTING_NOT_FOUND);

router.get("/public-market/summary", verifyToken, handler.summary);
router.get("/public-market/characters", verifyToken, handler.characters);
router.get("/public-market/recent-trades", verifyToken, handler.recentTrades);
router.get("/public-market/listings", verifyToken, handler.listings);
router.get("/public-market/my-listings", verifyToken, handler.myListings);
router.get("/public-market/listings/:id", verifyToken, validListingId, handler.show);
router.post("/public-market/listings", verifyToken, handler.create);
router.delete("/public-market/listings/:id", verifyToken, validListingId, handler.cancel);
router.post("/public-market/listings/:id/purchase", verifyToken, validListingId, handler.purchase);
router.post("/public-market/listings/:id/fulfill", verifyToken, validListingId, handler.fulfill);
