import type { Request, Response } from "express";
import * as ManualService from "../../service/command/ManualService";

// API: GET /api/manual
export async function show(_req: Request, res: Response): Promise<void> {
  const manual = await ManualService.getManual();
  res.set("Cache-Control", "public, max-age=300");
  res.json(manual);
}
