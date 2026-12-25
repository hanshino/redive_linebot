import type { Request, Response } from "express";
import * as GuildService from "../../service/group/GuildService";
import { DefaultLogger } from "../../util/Logger";
import { callerOf } from "../../util/sessionProfile";

/** 取得個人群組資料 */
export async function getGuildSummarys(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  try {
    res.json(await GuildService.getGuildListByUser(userId));
  } catch (error) {
    DefaultLogger.error("[guild] list by user failed", error);
    res.status(400).json({ message: "Bad Request." });
  }
}

/** 取得特定群組資訊 */
export async function getGuildSummary(req: Request, res: Response): Promise<void> {
  try {
    res.json(await GuildService.getGuildSummary(String(req.params["guildId"])));
  } catch {
    res.status(404).json({ message: "Not Found." });
  }
}
