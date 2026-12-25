import { Router } from "express";
import * as admin from "../../handler/inventory/EquipmentAdminHandler";
import * as player from "../../handler/inventory/EquipmentPlayerHandler";

const AdminRouter = Router();
const PlayerRouter = Router();

AdminRouter.get("/equipment", admin.getAllEquipment);
AdminRouter.get("/equipment/:id", admin.getEquipmentById);
AdminRouter.post("/equipment", admin.storeEquipment);
AdminRouter.put("/equipment/:id", admin.updateEquipment);
AdminRouter.delete("/equipment/:id", admin.deleteEquipment);

PlayerRouter.get("/equipment/me", player.getMyEquipment);
PlayerRouter.get("/equipment/available", player.getAvailableEquipment);
PlayerRouter.post("/equipment/equip", player.equip);
PlayerRouter.post("/equipment/unequip", player.unequip);

export { AdminRouter as admin, PlayerRouter as player };
