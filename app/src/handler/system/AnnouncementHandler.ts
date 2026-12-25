import type { Request, Response } from "express";
import * as AnnouncementService from "../../service/system/AnnouncementService";

// API: GET /api/announcements/:page
export async function queryData(req: Request, res: Response): Promise<void> {
  res.json(await AnnouncementService.listPage(String(req.params["page"])));
}
