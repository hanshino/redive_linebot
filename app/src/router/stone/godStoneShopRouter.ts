import { Router } from "express";
import * as handler from "../../handler/stone/GodStoneShopHandler";
import { verifyToken } from "../../middleware/validation";

const ShopRouter = Router();
const AdminRouter = Router();

ShopRouter.get("/", handler.listItems);
ShopRouter.post("/purchase", verifyToken, handler.exchangeItem);
ShopRouter.get("/history", verifyToken, handler.history);

AdminRouter.post("/items", handler.addGodStoneShopItem);
AdminRouter.delete("/items/:id", handler.destroyGodStoneShopItem);
AdminRouter.put("/items/:id", handler.updateGodStoneShopItem);

export { AdminRouter as admin, ShopRouter as shop };
