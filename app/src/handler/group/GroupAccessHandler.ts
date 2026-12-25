import type { Request, Response } from "express";
import * as GroupAccessService from "../../service/group/GroupAccessService";
import { callerOf } from "../../util/sessionProfile";

/** API: GET /api/groups/:groupId/me — what the caller may do in the group. */
export async function showMine(req: Request, res: Response): Promise<void> {
  const { groupId } = req.params;
  res.json(
    await GroupAccessService.resolve(
      typeof groupId === "string" ? groupId : undefined,
      callerOf(req).userId
    )
  );
}
