import type { Request, Response } from "express";
import * as ProfileService from "../../service/user/ProfileService";

/**
 * GET /api/profile/:userId
 * Never returns 5xx: ProfileService always has something to render.
 */
export async function getProfile(req: Request, res: Response): Promise<void> {
  const { userId } = req.params;
  if (typeof userId !== "string" || userId === "") {
    res.status(400).json({ message: "missing userId" });
    return;
  }
  res.json({ userId, ...(await ProfileService.resolveProfile(userId)) });
}
