import type { Request, Response } from "express";
import * as AdminService from "../../service/AdminService";
import { isSponsorshipOwner } from "../../service/SponsorshipOwner";
import * as TodayService from "../../service/TodayService";
import { callerOf } from "../../util/sessionProfile";

// API: GET /api/me
export async function show(req: Request, res: Response): Promise<void> {
  const profile = callerOf(req);
  const { userId } = profile;
  const adminData = await AdminService.getAdminRow(userId);

  res.json({ ...profile, ...adminData, canManageSponsorship: isSponsorshipOwner(userId) });
}

// API: GET /api/me/today
export async function today(req: Request, res: Response): Promise<void> {
  res.json(await TodayService.build(callerOf(req).userId));
}
