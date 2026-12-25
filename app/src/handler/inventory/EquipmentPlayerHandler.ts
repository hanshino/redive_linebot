import type { Request, Response } from "express";
import * as EquipmentService from "../../service/inventory/EquipmentService";
import { errorInfo } from "../../util/errorInfo";
import { bodyFields } from "../../util/requestBody";
import { callerOf } from "../../util/sessionProfile";

export async function getAvailableEquipment(req: Request, res: Response): Promise<void> {
  res.json(await EquipmentService.getInventory(callerOf(req).userId));
}

export async function getMyEquipment(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const equipped = await EquipmentService.getPlayerEquipment(userId);
  const bonuses = await EquipmentService.getEquipmentBonuses(userId);
  res.json({ equipped, bonuses });
}

export async function equip(req: Request, res: Response): Promise<void> {
  try {
    const { userId } = callerOf(req);
    const { equipment_id: equipmentId } = bodyFields(req.body);
    res.json(await EquipmentService.equip(userId, equipmentId));
  } catch (error) {
    res.status(400).json({ message: errorInfo(error).message });
  }
}

export async function unequip(req: Request, res: Response): Promise<void> {
  try {
    const { userId } = callerOf(req);
    await EquipmentService.unequip(userId, bodyFields(req.body)["slot"]);
    res.json({});
  } catch (error) {
    res.status(400).json({ message: errorInfo(error).message });
  }
}
