import type { NextFunction, Request, RequestHandler, Response } from "express";
import * as AdminService from "../service/AdminService";
import {
  SAFE_METHODS,
  getSession,
  isAllowedOrigin,
  readSessionToken,
} from "../service/AuthSessionService";
import { errorInfo } from "../util/errorInfo";
import { DefaultLogger } from "../util/Logger";
import { callerOf, type SessionProfile } from "../util/sessionProfile";

type Guard = (req: Request, res: Response, next: NextFunction) => void;

/** What the socket guards use of a Socket.IO socket. */
interface GuardedSocket {
  handshake: { headers: { origin?: string | undefined; cookie?: string | undefined } };
  data: { profile?: SessionProfile };
}
type SocketNext = (error?: Error) => void;

/**
 * A guard for one route parameter: answers 400 unless `req.params[name]` matches.
 * Declared on the route next to the handler, e.g. `lineGroupIdParam("groupId")`.
 */
const paramGuard =
  (pattern: RegExp) =>
  (name: string): Guard =>
  (req, res, next) => {
    const value = req.params[name];
    if (typeof value !== "string" || !pattern.test(value)) {
      res.status(400).send("");
      return;
    }

    next();
  };

/** LINE 來源 id（群組 C / 使用者 U / 聊天室 R） */
export const lineSourceIdParam = paramGuard(/^[CUR][a-f0-9]{32}$/);
/** LINE 群組 id */
export const lineGroupIdParam = paramGuard(/^C[a-f0-9]{32}$/);
/** LINE 使用者 id */
export const lineUserIdParam = paramGuard(/^U[a-f0-9]{32}$/);

/**
 * Cookie session authentication. No Authorization bearer fallback exists —
 * the only credential the browser holds is the HttpOnly `redive_session`
 * cookie, so an attacker page cannot read or replay it.
 *
 * Contract kept from the old LIFF-token middleware: on success `req.profile`
 * carries `{ userId, displayName, pictureUrl }`.
 */
export async function verifyToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  // Cookie auth is ambient, so unsafe verbs need a same-origin check (CSRF).
  if (!SAFE_METHODS.has(req.method) && !isAllowedOrigin(req.get("Origin"))) {
    forbidden(res);
    return;
  }

  const token = readSessionToken(req.headers.cookie);
  if (token === null) {
    unauthorized(res);
    return;
  }

  let profile: SessionProfile | null;
  try {
    profile = await getSession(token);
  } catch (err) {
    // Redis is down: the session may well be valid, so do NOT log the user
    // out — 503 keeps the client's cookie and lets it retry.
    DefaultLogger.error("[auth] session lookup failed", errorInfo(err).message);
    serviceUnavailable(res);
    return;
  }

  if (!profile) {
    unauthorized(res);
    return;
  }

  req.profile = profile;
  next();
}

export async function verifyAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const profile = callerOf(req);
    const adminData = await AdminService.findAdmin(profile.userId);
    if (adminData === undefined) {
      forbidden(res);
      return;
    }

    req.profile = { ...profile, ...adminData };

    next();
  } catch (error) {
    next(error);
  }
}

export function verifyPrivilege(allow = 9): Guard {
  return (req, res, next) => {
    // A varchar column, so normally a digit string; checked rather than trusted.
    const privilege: unknown = req.profile?.privilege;
    const isValidPrivilege =
      (typeof privilege === "number" && Number.isInteger(privilege)) ||
      (typeof privilege === "string" && /^(?:0|[1-9])$/.test(privilege));
    const level = Number(privilege);

    if (!isValidPrivilege || level < 0 || level > 9 || level < allow) {
      forbidden(res);
      return;
    }

    next();
  };
}

/** The guards of an admin endpoint, in order: a session, an admin row, and at least `level`. */
export function requireAdmin(level = 5): RequestHandler[] {
  return [verifyToken, verifyAdmin, verifyPrivilege(level)];
}

/**
 * 贊助後台的授權判斷：單一 LINE userId、非等級制、fail-closed。
 *
 * 見 docs/plans/2026-09-09-sponsorship-admin-v1-plan.md §5。
 * `verifySponsorshipOwner` 與 `GET /api/me` 的 `canManageSponsorship` 欄位
 * 必須共用這同一段邏輯，不得各自重寫一份比對規則。
 */
const LINE_USER_ID_PATTERN = /^U[a-f0-9]{32}$/;

function sponsorshipOwnerId(): string | null {
  const raw = process.env["SPONSORSHIP_OWNER_LINE_USER_ID"];
  return raw !== undefined && LINE_USER_ID_PATTERN.test(raw) ? raw : null;
}

/** @param userId 待檢查的 LINE userId（例如 req.profile.userId） */
export function isSponsorshipOwner(userId: unknown): boolean {
  const ownerId = sponsorshipOwnerId();
  // 先做格式驗證，格式無效視為「owner 未配置」——避免 env 未設定時兩邊都是
  // undefined，`undefined === undefined` 誤判為 true 而放行。
  if (ownerId === null) return false;
  if (typeof userId !== "string" || userId === "") return false;
  return userId === ownerId;
}

export function verifySponsorshipOwner(req: Request, res: Response, next: NextFunction): void {
  // owner 未配置 / 格式無效 —— fail closed，不放行任何人，包含本人。
  if (sponsorshipOwnerId() === null) {
    res.status(503).json({ message: "sponsorship owner not configured." });
    return;
  }

  if (isSponsorshipOwner(req.profile?.userId)) {
    next();
    return;
  }
  forbidden(res);
}

export async function socketSetProfile(socket: GuardedSocket, next: SocketNext): Promise<void> {
  if (!isAllowedOrigin(socket.handshake.headers.origin)) {
    next(new Error("Authentication error"));
    return;
  }

  const token = readSessionToken(socket.handshake.headers.cookie);
  if (token === null) {
    next(new Error("Authentication error"));
    return;
  }

  let profile: SessionProfile | null;
  try {
    profile = await getSession(token);
  } catch (err) {
    DefaultLogger.error("[auth] socket session lookup failed", errorInfo(err).message);
    next(new Error("Service unavailable"));
    return;
  }

  if (!profile) {
    next(new Error("Authentication error"));
    return;
  }

  socket.data.profile = profile;
  next();
}

export async function socketVerifyAdmin(socket: GuardedSocket, next: SocketNext): Promise<void> {
  const { profile } = socket.data;

  let adminData: Awaited<ReturnType<typeof AdminService.findAdmin>>;
  try {
    adminData = await AdminService.findAdmin(profile?.userId);
  } catch (err) {
    DefaultLogger.error("[auth] socket admin lookup failed", errorInfo(err).message);
    next(new Error("Service unavailable"));
    return;
  }

  // Every branch must call next() exactly once — calling it twice lets an
  // unauthorized socket through after the rejection.
  if (profile === undefined || adminData === undefined) {
    next(new Error("Authentication error"));
    return;
  }

  socket.data.profile = { ...profile, ...adminData };
  next();
}

function unauthorized(res: Response): void {
  res.status(401).json({ message: "invalid token." });
}

function forbidden(res: Response): void {
  res.status(403).json({ message: "forbidden" });
}

function serviceUnavailable(res: Response): void {
  res.status(503).json({ message: "session store unavailable." });
}
