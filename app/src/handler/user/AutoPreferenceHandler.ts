import type { Request, Response } from "express";
import * as AutoPreferenceService from "../../service/user/AutoPreferenceService";
import type { AutoSettingsChanges, MatchKind } from "../../service/user/AutoPreferenceService";
import { bodyFields } from "../../util/requestBody";

const HISTORY_DEFAULT_LIMIT = 30;
const HISTORY_MAX_LIMIT = 100;
const MAX_AUTO_MATCH_BET_CAP = 0xffffffff;
const REFUSAL_STATUS = { user_not_found: 404, subscription_required: 403 } as const;

/** The player behind the session, or null once the request has been answered with a 401. */
function callerOrRefuse(req: Request, res: Response): string | null {
  const userId = req.profile?.userId ?? "";
  if (userId !== "") return userId;
  res.status(401).json({ error: "unauthenticated" });
  return null;
}

// API: GET /api/auto-preference
export async function getPreference(req: Request, res: Response): Promise<void> {
  const userId = callerOrRefuse(req, res);
  if (userId === null) return;
  res.json(await AutoPreferenceService.getSettings(userId));
}

// API: PUT /api/auto-preference
export async function setPreference(req: Request, res: Response): Promise<void> {
  const userId = callerOrRefuse(req, res);
  if (userId === null) return;

  const body = bodyFields(req.body ?? {});
  const changes: AutoSettingsChanges = {};
  for (const flag of AutoPreferenceService.AUTO_FLAGS) {
    const value = body[flag];
    if (value === undefined || value === null) continue;
    changes[flag] = value === true || value === 1 || value === "1" ? 1 : 0;
  }

  const gachaMode = body["auto_daily_gacha_mode"] ?? undefined;
  if (gachaMode !== undefined) {
    if (!AutoPreferenceService.isGachaMode(gachaMode)) {
      res.status(400).json({ error: "invalid_mode", field: "auto_daily_gacha_mode" });
      return;
    }
    changes.auto_daily_gacha_mode = gachaMode;
  }

  const worldBossMode = body["auto_world_boss_mode"] ?? undefined;
  if (worldBossMode !== undefined) {
    if (!AutoPreferenceService.isWorldBossMode(worldBossMode)) {
      res.status(400).json({ error: "invalid_mode", field: "auto_world_boss_mode" });
      return;
    }
    changes.auto_world_boss_mode = worldBossMode;
  }

  if (Object.keys(changes).length === 0) {
    res.json(await AutoPreferenceService.getSettings(userId));
    return;
  }

  const result = await AutoPreferenceService.saveSettings(userId, changes);
  if (!result.saved) {
    res.status(403).json({ error: "entitlement_missing", field: result.missingEntitlement });
    return;
  }
  res.json(result.settings);
}

async function showMatch(kind: MatchKind, req: Request, res: Response): Promise<void> {
  const userId = callerOrRefuse(req, res);
  if (userId === null) return;
  res.json(await AutoPreferenceService.getMatchPreference(kind, userId));
}

function isBetCap(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_AUTO_MATCH_BET_CAP
  );
}

async function saveMatch(kind: MatchKind, req: Request, res: Response): Promise<void> {
  const userId = callerOrRefuse(req, res);
  if (userId === null) return;

  const { enabled, acknowledged, cap: sentCap } = bodyFields(req.body ?? {});
  if (typeof enabled !== "boolean") {
    res.status(400).json({ error: "invalid_type", field: "enabled" });
    return;
  }
  if (enabled && acknowledged !== true) {
    res.status(400).json({ error: "acknowledgement_required", field: "acknowledged" });
    return;
  }
  // Only the bet consent has a cap; on the other one the field is ignored.
  const cap = kind === "match_bet" ? sentCap : undefined;
  if (cap !== undefined && !isBetCap(cap)) {
    res.status(400).json({ error: "invalid_cap", field: "cap" });
    return;
  }

  const result = await AutoPreferenceService.saveMatchPreference(kind, userId, { enabled, cap });
  if (!result.saved) {
    res.status(REFUSAL_STATUS[result.reason]).json({ error: result.reason });
    return;
  }
  res.json(result.preference);
}

// API: GET /api/auto-preference/match
export async function getMatchPreference(req: Request, res: Response): Promise<void> {
  await showMatch("match", req, res);
}

// API: PUT /api/auto-preference/match
export async function setMatchPreference(req: Request, res: Response): Promise<void> {
  await saveMatch("match", req, res);
}

// API: GET /api/auto-preference/match-bet
export async function getMatchBetPreference(req: Request, res: Response): Promise<void> {
  await showMatch("match_bet", req, res);
}

// API: PUT /api/auto-preference/match-bet
export async function setMatchBetPreference(req: Request, res: Response): Promise<void> {
  await saveMatch("match_bet", req, res);
}

/** A query parameter as text; one sent several times is joined with commas. */
function queryText(value: unknown): string {
  if (Array.isArray(value)) return value.map(queryText).join(",");
  return typeof value === "string" ? value : "";
}

// API: GET /api/auto-history
export async function getHistory(req: Request, res: Response): Promise<void> {
  const userId = callerOrRefuse(req, res);
  if (userId === null) return;

  const requestedType = queryText(req.query["type"]);
  const type = requestedType === "" ? "all" : requestedType.toLowerCase();
  const requestedLimit = parseInt(queryText(req.query["limit"]), 10);
  const limit = Math.min(
    Math.max(Number.isNaN(requestedLimit) ? HISTORY_DEFAULT_LIMIT : requestedLimit, 1),
    HISTORY_MAX_LIMIT
  );

  const items = await AutoPreferenceService.getHistory(userId, { type, limit });
  res.json({ items, limit, type });
}
