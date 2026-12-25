import { createHash, randomBytes } from "node:crypto";
import axios from "axios";
import { envText } from "../../util/env";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/Logger";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import type { SessionProfile } from "../../util/sessionProfile";

export const SESSION_COOKIE_NAME = "redive_session";
export const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60; // fixed absolute TTL, no sliding expiration
const VERIFY_URL = "https://api.line.me/oauth2/v2.1/verify";
const VERIFY_TIMEOUT_MS = 5000;
const LINE_ISSUER = "https://access.line.me";
const LINE_USER_ID = /^U[a-f0-9]{32}$/;
export const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

// LINE ID tokens are JWTs, normally well under 2KB. The cap is a guard on the
// outbound request body, not a validity check — anything longer cannot be a
// token we would accept anyway, so reject it before spending a call on LINE.
export const MAX_ID_TOKEN_LENGTH = 4096;

export type AuthErrorCode = "AUTH_CONFIG" | "INVALID_ID_TOKEN" | "LINE_UNAVAILABLE";

interface CookieOptions {
  httpOnly: boolean;
  sameSite: "lax";
  path: string;
  secure: boolean;
}

/** What setting the session cookie uses of an Express response. */
interface CookieResponse {
  cookie: (name: string, value: string, options: CookieOptions & { maxAge: number }) => unknown;
  clearCookie: (name: string, options: CookieOptions) => unknown;
}

/** A profile before normalization: only the user id has been checked. */
interface ProfileClaims {
  userId: string;
  displayName?: unknown;
  pictureUrl?: unknown;
}

/**
 * Failure classes for the ID-token exchange. The router maps `code` to a
 * status; nothing matches on message text.
 *
 *  AUTH_CONFIG      the bot is misconfigured (no LINE_LOGIN_CHANNEL_ID)  -> 503
 *  INVALID_ID_TOKEN LINE rejected it, or the payload did not check out   -> 401
 *  LINE_UNAVAILABLE LINE could not be reached / answered 5xx             -> 502
 *
 * The INVALID vs UNAVAILABLE split matters: only INVALID means "your session
 * is dead". Reporting a LINE outage as 401 would make the frontend discard a
 * perfectly good login.
 */
export class AuthError extends Error {
  public readonly code: AuthErrorCode;

  public constructor(code: AuthErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    if (cause !== undefined) this.cause = cause;
  }
}

/**
 * Cookie header parser. Express only exposes `req.cookies` with cookie-parser,
 * and Socket.IO hands us the raw handshake header anyway, so one shared reader
 * covers both. Writing is done through Express `res.cookie`.
 */
export function parseCookies(header: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof header !== "string" || header === "") return out;

  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 1) continue;
    const key = part.slice(0, eq).trim();
    if (key === "" || Object.hasOwn(out, key)) continue;

    let value = part.slice(eq + 1).trim();
    if (value.length > 1 && value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    try {
      out[key] = decodeURIComponent(value);
    } catch {
      out[key] = value;
    }
  }

  return out;
}

/**
 * Opaque session token carried by the cookie. Never a LINE credential.
 */
export function readSessionToken(cookieHeader: unknown): string | null {
  const token = parseCookies(cookieHeader)[SESSION_COOKIE_NAME];
  return token === undefined || token === "" ? null : token;
}

function sessionKey(token: string): string {
  return redisKeys.authSession(createHash("sha256").update(token).digest("hex"));
}

function isSecureCookie(): boolean {
  return process.env["NODE_ENV"] === "production";
}

function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isSecureCookie(),
  };
}

export function setSessionCookie(res: CookieResponse, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...cookieOptions(),
    maxAge: SESSION_TTL_SECONDS * 1000,
  });
}

export function clearSessionCookie(res: CookieResponse): void {
  res.clearCookie(SESSION_COOKIE_NAME, cookieOptions());
}

/**
 * Canonical browser origin for this deployment. APP_DOMAIN is allowed to carry
 * a scheme or not (`make cf-tunnel` writes a bare host).
 */
export function canonicalOrigin(): string | null {
  const raw = envText("APP_DOMAIN", "").trim();
  if (raw === "") return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return null;
  }
}

/**
 * Boot-time sanity check, called from server.ts.
 *
 * In production a missing/unparseable APP_DOMAIN leaves `canonicalOrigin()`
 * null, and since the localhost escape hatch is production-disabled, every
 * browser write and every Socket.IO handshake would then be rejected. That is
 * fail-closed rather than fail-open, so it is loud but not fatal — a hard exit
 * would take the LINE webhook down with it, which is strictly worse than a
 * degraded LIFF frontend.
 */
export function checkOriginConfig(): boolean {
  if (process.env["NODE_ENV"] !== "production") return true;
  if (canonicalOrigin() !== null) return true;

  DefaultLogger.error(
    "[auth] FATAL-ish: APP_DOMAIN is missing or unparseable (%j). No canonical " +
      "origin can be derived, so every cookie-authenticated write and every " +
      "Socket.IO handshake carrying an Origin header will be rejected with 403. " +
      "Set APP_DOMAIN to the public host, e.g. pudding.hanshino.dev",
    process.env["APP_DOMAIN"]
  );
  return false;
}

/**
 * Same-origin guard for cookie-authenticated requests.
 *
 * This is defence in depth, not the primary CSRF control — SameSite=Lax
 * already stops the browser attaching `redive_session` to any cross-site
 * unsafe request at all.
 *
 * A missing Origin is allowed: browsers send Origin on every non-GET/HEAD
 * request and on every WebSocket handshake, so "no Origin" means a non-browser
 * caller, which had to supply the session cookie by hand and therefore already
 * holds the secret. Rejecting it would only break curl and the supertest suite
 * without closing a hole.
 */
export function isAllowedOrigin(origin: unknown): boolean {
  if (origin === undefined || origin === null || origin === "") return true;
  if (typeof origin !== "string") return false;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  const canonical = canonicalOrigin();
  if (canonical !== null && parsed.origin === canonical) return true;

  // Dev runs the frontend on the Vite dev server, which proxies /api and
  // /socket.io to the bot while keeping the browser Origin on :3000.
  if (
    process.env["NODE_ENV"] !== "production" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
  ) {
    return true;
  }

  return false;
}

function normalizeProfile(profile: ProfileClaims): SessionProfile {
  return {
    userId: profile.userId,
    displayName: typeof profile.displayName === "string" ? profile.displayName : "",
    pictureUrl: typeof profile.pictureUrl === "string" ? profile.pictureUrl : null,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isLineUserId(value: unknown): value is string {
  return typeof value === "string" && LINE_USER_ID.test(value);
}

/** The HTTP status an axios failure carries; undefined when no response arrived. */
function responseStatus(error: unknown): number | undefined {
  const response = isRecord(error) ? error["response"] : undefined;
  const status = isRecord(response) ? response["status"] : undefined;
  return typeof status === "number" ? status : undefined;
}

/**
 * Verify a LIFF ID token against LINE and return the normalized profile.
 * Only server-verified claims are trusted — nothing from the request body.
 *
 * @throws {AuthError} always an AuthError, so the caller can classify without
 * inspecting message strings. See the AuthError docblock for the codes.
 */
export async function verifyIdToken(idToken: string): Promise<SessionProfile> {
  const clientId = envText("LINE_LOGIN_CHANNEL_ID", "");
  if (clientId === "") {
    throw new AuthError("AUTH_CONFIG", "LINE_LOGIN_CHANNEL_ID is not configured");
  }

  const body = new URLSearchParams({ id_token: idToken, client_id: clientId });

  let data: unknown;
  try {
    ({ data } = await axios.post<unknown>(VERIFY_URL, body.toString(), {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: VERIFY_TIMEOUT_MS,
    }));
  } catch (err) {
    const status = responseStatus(err);

    // A 4xx is LINE telling us the token is bad (400 invalid_request /
    // 401 invalid token). Anything else — timeout, DNS, socket reset, 5xx —
    // is LINE being unreachable and says nothing about the token.
    if (status !== undefined && status >= 400 && status < 500) {
      throw new AuthError(
        "INVALID_ID_TOKEN",
        `LINE rejected the id token (${String(status)})`,
        err
      );
    }

    const { code, message } = errorInfo(err);
    const reason = String(status ?? (typeof code === "string" ? code : message));
    throw new AuthError("LINE_UNAVAILABLE", `LINE verify endpoint unreachable (${reason})`, err);
  }

  // From here LINE answered 200; any mismatch is a token problem, not an outage.
  if (!isRecord(data)) {
    throw new AuthError("INVALID_ID_TOKEN", "id token verify: empty response");
  }

  const aud: unknown[] = Array.isArray(data["aud"]) ? data["aud"] : [data["aud"]];
  if (!aud.includes(clientId)) {
    throw new AuthError("INVALID_ID_TOKEN", "id token verify: audience mismatch");
  }
  if (data["iss"] !== LINE_ISSUER) {
    throw new AuthError("INVALID_ID_TOKEN", "id token verify: issuer mismatch");
  }
  const userId = data["sub"];
  if (!isLineUserId(userId)) {
    throw new AuthError("INVALID_ID_TOKEN", "id token verify: invalid subject");
  }

  return normalizeProfile({
    userId,
    displayName: data["name"],
    pictureUrl: data["picture"],
  });
}

/**
 * @returns the opaque session token (cookie value)
 * @throws when Redis is unreachable — callers must surface 503, not 401
 */
export async function createSession(profile: ProfileClaims): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const payload = JSON.stringify({
    profile: normalizeProfile(profile),
    createdAt: new Date().toISOString(),
  });

  const stored = await redis.set(sessionKey(token), payload, {
    expiration: { type: "EX", value: SESSION_TTL_SECONDS },
    condition: "NX",
  });
  if (stored !== "OK") throw new Error("failed to persist session");

  return token;
}

/**
 * @returns profile, or null when the session is gone or
 * unreadable. Redis failures reject so callers can tell 401 from 503.
 */
export async function getSession(token: unknown): Promise<SessionProfile | null> {
  if (typeof token !== "string" || token === "") return null;

  const raw = await redis.get(sessionKey(token));
  if (raw === null || raw === "") return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  const profile = isRecord(parsed) ? parsed["profile"] : undefined;
  if (!isRecord(profile)) return null;
  const { userId, displayName, pictureUrl } = profile;
  if (!isLineUserId(userId)) return null;

  return normalizeProfile({ userId, displayName, pictureUrl });
}

export async function destroySession(token: unknown): Promise<number> {
  if (typeof token !== "string" || token === "") return 0;
  return redis.del(sessionKey(token));
}
