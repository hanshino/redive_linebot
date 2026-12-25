import type { Request, Response } from "express";
import * as GuildService from "../../service/group/GuildService";
import { DefaultLogger } from "../../util/Logger";

/** 群組說話排行. A failure still answers 200; the client reads `status`. */
export async function getRankDatas(req: Request, res: Response): Promise<void> {
  let result: object;
  try {
    result = await GuildService.getSpeakRank(String(req.params["groupId"]));
  } catch (error) {
    DefaultLogger.error("[group-record] speak rank failed", error);
    result = { status: "failed", message: "something wrong" };
  }
  res.json(result);
}
