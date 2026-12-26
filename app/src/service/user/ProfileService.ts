import { getClient } from "../../lib/bot";
import * as lineUtil from "../../lib/line";
import * as UserModel from "../../model/user/User";
import type { LineProfileFields } from "../../model/user/User";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/Logger";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";

/** What `profile:<userId>` holds: at least a name and a picture, or a whole LINE profile. */
export type CachedProfile = Readonly<Record<string, unknown>>;

interface UserProfileClient {
  getUserProfile: (userId: string) => Promise<unknown>;
}

export const PROFILE_CACHE_TTL_SEC = 30 * 60;
// Short TTL so a transient LINE outage doesn't pin a synthesised name for 30 min.
export const FALLBACK_CACHE_TTL_SEC = 60;

// LINE profile latency is regularly 300-800ms from Asia regions. The
// webhook-side middleware caps at 200ms to keep the reply budget tight,
// but the API endpoint has a more relaxed budget and can afford to wait.
const LINE_PROFILE_TIMEOUT_MS = 2000;

const UNKNOWN_PLAYER = "玩家";

export function fallbackProfile(userId: string): { displayName: string; pictureUrl: null } {
  return {
    displayName: `User-${userId.slice(-4)}`,
    pictureUrl: null,
  };
}

function isCachedProfile(value: unknown): value is CachedProfile {
  return typeof value === "object" && value !== null;
}

export async function readProfileFromRedis(userId: string): Promise<CachedProfile | null> {
  try {
    const cached = await redis.get(redisKeys.lineProfile(userId));
    if (cached === null || cached === "") return null;
    const profile: unknown = JSON.parse(cached);
    return isCachedProfile(profile) ? profile : null;
  } catch (e) {
    DefaultLogger.warn(`Profile redis error for ${userId}: ${String(errorInfo(e).message)}`);
    return null;
  }
}

/** Best effort: a failed write is logged, never thrown, so callers need not wait for it. */
export async function writeProfileToRedis(
  userId: string,
  profile: object,
  ttlSec = PROFILE_CACHE_TTL_SEC
): Promise<void> {
  try {
    await redis.set(redisKeys.lineProfile(userId), JSON.stringify(profile), {
      expiration: { type: "EX", value: ttlSec },
    });
  } catch (e) {
    DefaultLogger.warn(`Profile redis write failed for ${userId}: ${String(errorInfo(e).message)}`);
  }
}

/**
 * Best-effort display-name resolver for response payloads that just need
 * something to render. Reads Redis -> MySQL -> synthesised fallback. Does
 * NOT hit the LINE API — that's reserved for `GET /api/profile/:userId`
 * where the latency budget allows it.
 */
export async function resolveDisplayName(
  userId: string | null | undefined
): Promise<string | null> {
  if (userId === undefined || userId === null || userId === "") return null;

  const cachedName = (await readProfileFromRedis(userId))?.["displayName"];
  if (typeof cachedName === "string" && cachedName !== "") return cachedName;

  const stored = await readProfileFromDb(userId);
  if (stored) {
    void writeProfileToRedis(userId, stored);
    return stored.displayName;
  }

  return fallbackProfile(userId).displayName;
}

/**
 * Three-layer resolver behind `GET /api/profile/:userId`: Redis -> MySQL -> LINE API ->
 * fallback. Never throws; the final fallback synthesises a display name from the tail of the
 * userId so the UI always has something to render.
 */
export async function resolveProfile(userId: string): Promise<CachedProfile> {
  const cached = await readProfileFromRedis(userId);
  if (cached) return cached;

  const stored = await readProfileFromDb(userId);
  if (stored) {
    void writeProfileToRedis(userId, stored);
    return { ...stored };
  }

  try {
    const profile = await fetchLineProfile(userId);
    const result = {
      displayName: profile.displayName,
      pictureUrl: profile.pictureUrl === "" ? null : (profile.pictureUrl ?? null),
    };
    void writeProfileToRedis(userId, result);
    void rememberProfile(userId, profile);
    return result;
  } catch (e) {
    DefaultLogger.warn(`Profile LINE error for ${userId}: ${String(errorInfo(e).message)}`);
  }

  // Fallback — cache briefly so a hammered unknown userId doesn't keep
  // paying the full MySQL+LINE timeout budget on every retry.
  const fallback = fallbackProfile(userId);
  void writeProfileToRedis(userId, fallback, FALLBACK_CACHE_TTL_SEC);
  return fallback;
}

/**
 * The player as an announcement names them: MySQL, which their messages keep fresh, then
 * LINE as a member of the group, then LINE by id. Someone who never spoke to the bot has no row.
 * Never throws; a player nobody knows is 玩家.
 */
export async function lookUpPlayer(
  userId: string,
  groupId?: string | null
): Promise<UserModel.UserProfile> {
  const lookups: (() => Promise<LineProfileFields | null>)[] = [
    () => UserModel.getProfile(userId),
    async () =>
      groupId === undefined || groupId === null || groupId === ""
        ? null
        : toLineProfile(
            await withTimeout(
              lineUtil.getGroupMemberProfile(groupId, userId),
              LINE_PROFILE_TIMEOUT_MS
            )
          ),
    () => fetchLineProfile(userId),
  ];
  for (const lookup of lookups) {
    const profile = await lookup().catch(() => null);
    const displayName = profile?.displayName ?? "";
    if (displayName !== "") {
      const pictureUrl = profile?.pictureUrl ?? "";
      return { displayName, pictureUrl: pictureUrl === "" ? null : pictureUrl };
    }
  }
  DefaultLogger.warn(`No display name for ${userId}, falling back to ${UNKNOWN_PLAYER}`);
  return { displayName: UNKNOWN_PLAYER, pictureUrl: null };
}

async function readProfileFromDb(userId: string): Promise<UserModel.UserProfile | null> {
  try {
    return await UserModel.getProfile(userId);
  } catch (e) {
    DefaultLogger.warn(`Profile DB error for ${userId}: ${String(errorInfo(e).message)}`);
    return null;
  }
}

/**
 * Writes the text fields of a LINE profile, cached or fresh, to the user table. The table is only
 * a cache of the profile here, so a failed write is ignored.
 */
export async function rememberProfile(userId: string, profile: object): Promise<void> {
  try {
    await UserModel.updateProfile(userId, toLineProfile(profile));
  } catch {
    // The next lookup writes it again.
  }
}

/** The id of the player's user row, which is created for a new player. Redis answers it as text. */
export async function resolveUserRowId(platformId: string): Promise<number | string> {
  const key = redisKeys.userRowId(platformId);
  const cached = await redis.get(key);
  if (cached !== null && cached !== "") return cached;

  const id = await UserModel.ensureUser(platformId);
  await redis.set(key, id);
  return id;
}

function lineUserClient(): UserProfileClient {
  const client: unknown = getClient("line");
  if (!canLookUpUsers(client)) throw new TypeError("The LINE client has no user lookup");
  return client;
}

async function fetchLineProfile(userId: string): Promise<LineProfileFields> {
  const lookup = lineUserClient().getUserProfile(userId);
  return toLineProfile(await withTimeout(lookup, LINE_PROFILE_TIMEOUT_MS));
}

/** The name LINE has for the user right now, however long LINE takes; null when it gives none. */
export async function fetchLineDisplayName(userId: string): Promise<string | null> {
  try {
    return toLineProfile(await lineUserClient().getUserProfile(userId)).displayName ?? null;
  } catch {
    return null;
  }
}

function canLookUpUsers(client: unknown): client is UserProfileClient {
  return (
    typeof client === "object" &&
    client !== null &&
    "getUserProfile" in client &&
    typeof client.getUserProfile === "function"
  );
}

/** The client answers null for a user LINE does not know. */
function toLineProfile(value: unknown): LineProfileFields {
  if (typeof value !== "object" || value === null) throw new TypeError("LINE knows no such user");
  const text = (key: string): string | undefined => {
    const field: unknown = Reflect.get(value, key);
    return typeof field === "string" ? field : undefined;
  };
  return {
    displayName: text("displayName"),
    pictureUrl: text("pictureUrl"),
    statusMessage: text("statusMessage"),
    language: text("language"),
  };
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error("LINE profile timeout"));
    }, ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
