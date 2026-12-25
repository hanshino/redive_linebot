import type express from "express";
import * as GroupAccessService from "../service/group/GroupAccessService";
import type { GroupAccess } from "../service/group/GroupAccessService";

export type AccessLevel = "member" | "admin";
type Guard = (
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) => Promise<void>;

declare module "express-serve-static-core" {
  interface Request {
    groupAccess?: GroupAccess;
  }
}

/**
 * Group authorization for /api routes. Must run after verifyToken (needs
 * req.profile) and after the id-format check. Puts the resolved flags on
 * req.groupAccess so handlers can shape their response (e.g. mask secrets).
 *
 * level "member": active member, or anyone allowed to manage the group.
 * level "admin":  allowed to manage the group (see GroupAccessService).
 *
 * @param param route param holding the group id
 */
export function requireGroupAccess(level: AccessLevel, param = "groupId"): Guard {
  return async (req, res, next) => {
    const groupId = req.params[param];
    const access = await GroupAccessService.resolve(
      typeof groupId === "string" ? groupId : undefined,
      req.profile?.userId
    );
    req.groupAccess = access;

    const allowed = level === "admin" ? access.admin : access.member || access.admin;
    if (!allowed) {
      res.status(403).json({ message: "forbidden" });
      return;
    }

    next();
  };
}

/**
 * Custom orders hang off a LINE source id: a group (C…) goes through group
 * access, a user (U…) only reaches their own orders, anything else (rooms)
 * has no membership record and is refused on the web side.
 */
export function requireSourceAccess(level: AccessLevel): Guard {
  const groupCheck = requireGroupAccess(level, "sourceId");

  return async (req, res, next) => {
    const { sourceId } = req.params;
    if (typeof sourceId === "string") {
      if (sourceId.startsWith("C")) {
        await groupCheck(req, res, next);
        return;
      }
      if (sourceId.startsWith("U") && sourceId === req.profile?.userId) {
        next();
        return;
      }
    }
    res.status(403).json({ message: "forbidden" });
  };
}
