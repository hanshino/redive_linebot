import type { Request, Response } from "express";
import * as YearRecapService from "../../service/yearrecap/YearRecapService";
import { callerOf } from "../../util/sessionProfile";

// API: GET /api/me/recap — the caller's most recent recap, built by bin/YearRecapBuild.
export async function apiGetLatest(req: Request, res: Response): Promise<void> {
  const recap = await YearRecapService.getLatest(callerOf(req).userId);
  if (!recap) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  res.json(recap);
}
