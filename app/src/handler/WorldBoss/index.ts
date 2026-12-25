import type { Request } from "express";
import { ApiError } from "../../util/ApiError";
import { canonicalPositiveInteger } from "../../util/decimalInteger";
import { errorInfo } from "../../util/errorInfo";

const ISO_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

const BAD_REQUEST_CODES: ReadonlySet<unknown> = new Set([
  "INVALID_ID",
  "INVALID_BOSS_NAME",
  "INVALID_HP_WEIGHT",
  "INVALID_NAME",
  "INVALID_END_TIME",
  "INVALID_DATE",
  "INVALID_RANKING_LIMIT",
  "INVALID_ROSTER_SIZE",
  "INVALID_ROSTER_BOSS_ID",
  "DUPLICATE_ROSTER_BOSS",
  "INVALID_ROUND_ID",
  "INVALID_ATTACK_TYPE",
  "INVALID_GROUP_ID",
  "INVALID_USER",
]);
// Board-state conflicts: the client's view is stale, so the fix is always "refresh".
const CONFLICT_CODES: ReadonlySet<unknown> = new Set([
  "BOSS_IN_USE",
  "SEASON_NOT_DRAFT",
  "ANOTHER_SEASON_ACTIVE",
  "ROUND_NOT_FOUND",
  "ROUND_STALE",
  "ROUND_CLEARED",
  "NO_ACTIVE_SEASON",
  "SEASON_ENDED",
  "NO_ACTIVE_ROUND",
]);
const NOT_FOUND_CODES: ReadonlySet<unknown> = new Set(["SEASON_NOT_FOUND"]);
// Understood, well-formed, but not actionable right now — refreshing will not help.
const UNPROCESSABLE_CODES: ReadonlySet<unknown> = new Set([
  "NO_WORLD_BOSS",
  "INVALID_MAX_HP",
  "WORLD_BOSS_NOT_FOUND",
  "INVALID_SEASON_ROSTER",
  "DAILY_LIMIT_EXCEEDED",
]);
const TOO_MANY_REQUESTS_CODES: ReadonlySet<unknown> = new Set(["ATTACK_COOLDOWN"]);

export function toApiDto(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(toApiDto);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, toApiDto(child)]));
}

/** Which HTTP status a world boss domain error stands for; anything else is unexpected. */
export function toApiError(error: unknown): ApiError | null {
  const { code } = errorInfo(error);
  if (BAD_REQUEST_CODES.has(code)) return new ApiError(400, { error: code });
  if (CONFLICT_CODES.has(code)) return new ApiError(409, { error: code });
  if (NOT_FOUND_CODES.has(code)) return new ApiError(404, { error: code });
  if (UNPROCESSABLE_CODES.has(code)) return new ApiError(422, { error: code });
  if (TOO_MANY_REQUESTS_CODES.has(code)) return new ApiError(429, { error: code });
  return null;
}

export function fail(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

export function parseId(value: unknown): string {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) throw fail("INVALID_ID");
  try {
    return canonicalPositiveInteger(value);
  } catch {
    throw fail("INVALID_ID");
  }
}

export function parseUtcDate(value: unknown): Date {
  if (typeof value !== "string" || !ISO_DATETIME.test(value)) throw fail("INVALID_END_TIME");
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value)
    throw fail("INVALID_END_TIME");
  return date;
}

export function parseLeaderboardLimit(value: unknown): number {
  if (value === undefined) return 50;
  if (typeof value !== "string" || !/^\d+$/.test(value)) throw fail("INVALID_RANKING_LIMIT");
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw fail("INVALID_RANKING_LIMIT");
  }
  return limit;
}

/** The player behind the session: `verifyToken` puts the profile on the request. */
export function callerOf(req: Request): { userId: string; displayName: unknown } {
  const profile = "profile" in req ? req.profile : undefined;
  if (typeof profile !== "object" || profile === null || !("userId" in profile)) {
    throw new TypeError("The request carries no session profile");
  }
  const { userId } = profile;
  if (typeof userId !== "string") throw new TypeError("The session profile has no user id");
  return { userId, displayName: "displayName" in profile ? profile.displayName : undefined };
}
