import type { Request, Response } from "express";
import * as EquipmentService from "../../service/inventory/EquipmentService";
import { errorInfo } from "../../util/errorInfo";
import { bodyFields } from "../../util/requestBody";

function equipmentId(req: Request): string {
  return String(req.params["id"]);
}

export async function getAllEquipment(_req: Request, res: Response): Promise<void> {
  res.json(await EquipmentService.all());
}

export async function getEquipmentById(req: Request, res: Response): Promise<void> {
  res.json(await EquipmentService.find(equipmentId(req)));
}

export async function storeEquipment(req: Request, res: Response): Promise<void> {
  try {
    await EquipmentService.create(bodyFields(req.body ?? {}));
    res.json({});
  } catch (error) {
    res.status(400).json({ message: errorInfo(error).message });
  }
}

export async function updateEquipment(req: Request, res: Response): Promise<void> {
  await EquipmentService.update(equipmentId(req), bodyFields(req.body ?? {}));
  res.json({});
}

export async function deleteEquipment(req: Request, res: Response): Promise<void> {
  await EquipmentService.destroy(equipmentId(req));
  res.json({});
}
