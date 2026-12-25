import type { Request, Response } from "express";
import {
  MAX_ID_TOKEN_LENGTH,
  clearSessionCookie,
  createSession,
  destroySession,
  isAllowedOrigin,
  readSessionToken,
  setSessionCookie,
  verifyIdToken,
  type AuthErrorCode,
} from "../../service/user/AuthSessionService";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/Logger";
import { fieldsOf } from "../../util/requestBody";
import type { SessionProfile } from "../../util/sessionProfile";

// Maps AuthError.code -> wire response. Keyed on the code the service sets,
// never on message text. An unrecognised code falls through to 502 rather
// than 401: an unclassified failure must not be reported to the browser as
// "your session is invalid", because that is the one answer that makes the
// frontend throw away a working login.
const VERIFY_FAILURES: Record<AuthErrorCode, { status: number; message: string }> = {
  INVALID_ID_TOKEN: { status: 401, message: "invalid id token." },
  LINE_UNAVAILABLE: { status: 502, message: "line authentication unavailable." },
  AUTH_CONFIG: { status: 503, message: "auth configuration unavailable." },
};

function isAuthErrorCode(code: unknown): code is AuthErrorCode {
  return typeof code === "string" && Object.hasOwn(VERIFY_FAILURES, code);
}

/**
 * POST /api/auth/session
 * Exchange a LIFF ID token for an opaque server session. The ID token is
 * verified against LINE and then dropped — it is never stored anywhere.
 */
export async function login(req: Request, res: Response): Promise<void> {
  if (!isAllowedOrigin(req.get("Origin"))) {
    res.status(403).json({ message: "forbidden" });
    return;
  }

  const { idToken } = fieldsOf(req.body);
  if (typeof idToken !== "string" || idToken === "") {
    res.status(400).json({ message: "idToken is required." });
    return;
  }
  if (idToken.length > MAX_ID_TOKEN_LENGTH) {
    res.status(400).json({ message: "idToken is malformed." });
    return;
  }

  let profile: SessionProfile;
  try {
    profile = await verifyIdToken(idToken);
  } catch (err) {
    const { code, message } = errorInfo(err);
    const failure = VERIFY_FAILURES[isAuthErrorCode(code) ? code : "LINE_UNAVAILABLE"];
    DefaultLogger.error("[auth] id token verify failed", {
      code: code ?? "UNCLASSIFIED",
      status: failure.status,
      message,
    });
    res.status(failure.status).json({ message: failure.message });
    return;
  }

  // Rotate: mint the new session before dropping the old one, so a Redis
  // failure halfway through never leaves the caller with no session at all.
  const previousToken = readSessionToken(req.headers.cookie);
  let token: string;
  try {
    token = await createSession(profile);
  } catch (err) {
    DefaultLogger.error("[auth] session create failed", errorInfo(err).message);
    res.status(503).json({ message: "session store unavailable." });
    return;
  }

  if (previousToken !== null && previousToken !== token) {
    destroySession(previousToken).catch((err: unknown) => {
      DefaultLogger.error("[auth] stale session cleanup failed", errorInfo(err).message);
    });
  }

  setSessionCookie(res, token);
  res.json(profile);
}

/**
 * POST /api/auth/logout — idempotent; no session is still a 200.
 */
export async function logout(req: Request, res: Response): Promise<void> {
  if (!isAllowedOrigin(req.get("Origin"))) {
    res.status(403).json({ message: "forbidden" });
    return;
  }

  const token = readSessionToken(req.headers.cookie);

  if (token !== null) {
    try {
      await destroySession(token);
    } catch (err) {
      // Leave the cookie in place: clearing it while the Redis record still
      // lives would strand a session nobody can revoke.
      DefaultLogger.error("[auth] session destroy failed", errorInfo(err).message);
      res.status(503).json({ message: "session store unavailable." });
      return;
    }
  }

  clearSessionCookie(res);
  res.json({ ok: true });
}
