import type { Request, Response } from "express";
import * as CatalogService from "../../service/worldboss/WorldBossCatalogService";
import * as SeasonService from "../../service/worldboss/WorldBossSeasonService";
import type { SeasonInput } from "../../service/worldboss/WorldBossSeasonService";
import { fail, parseId, parseUtcDate, toApiDto } from "./worldBossApi";

function normalizeName(value: unknown): string {
  if (typeof value !== "string") throw fail("INVALID_NAME");
  const name = value.trim();
  if (!name || name.length > 64) throw fail("INVALID_NAME");
  return name;
}

function seasonInput(body: unknown): SeasonInput {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw fail("INVALID_NAME");
  return body;
}

function seasonCreatePayload(body: unknown): SeasonInput {
  const input = seasonInput(body);
  const endTime = parseUtcDate(input.end_time);
  if (endTime.getTime() <= Date.now()) throw fail("INVALID_END_TIME");
  const payload: SeasonInput = {
    name: normalizeName(input.name),
    announcement: input.announcement ?? null,
    end_time: endTime,
  };
  if (Object.hasOwn(input, "boss_ids")) payload.boss_ids = input.boss_ids;
  return payload;
}

function seasonUpdatePayload(body: unknown): SeasonInput {
  const input = seasonInput(body);
  const payload: SeasonInput = {};
  if (Object.hasOwn(input, "name")) {
    payload.name = normalizeName(input.name);
  }
  if (Object.hasOwn(input, "announcement")) {
    payload.announcement = input.announcement ?? null;
  }
  if (Object.hasOwn(input, "end_time")) {
    const endTime = parseUtcDate(input.end_time);
    if (endTime.getTime() <= Date.now()) throw fail("INVALID_END_TIME");
    payload.end_time = endTime;
  }
  if (Object.hasOwn(input, "boss_ids")) payload.boss_ids = input.boss_ids;
  return payload;
}

export async function listBosses(_req: Request, res: Response): Promise<void> {
  res.json(toApiDto(await CatalogService.listBosses()));
}

export async function createBoss(req: Request, res: Response): Promise<void> {
  // The catalog owns what a valid boss is (name, hp_weight).
  const id = await CatalogService.createBoss(req.body);
  res.status(201).json({ id });
}

export async function updateBoss(req: Request, res: Response): Promise<void> {
  const affected = await CatalogService.updateBoss(parseId(req.params["id"]), req.body);
  if (!affected) {
    res.status(404).json({ error: "BOSS_NOT_FOUND" });
    return;
  }
  res.json({});
}

export async function deleteBoss(req: Request, res: Response): Promise<void> {
  const affected = await CatalogService.deleteBoss(parseId(req.params["id"]));
  if (!affected) {
    res.status(404).json({ error: "BOSS_NOT_FOUND" });
    return;
  }
  res.json({});
}

export async function listSeasons(_req: Request, res: Response): Promise<void> {
  res.json(toApiDto(await SeasonService.listSeasons()));
}

export async function createSeason(req: Request, res: Response): Promise<void> {
  const id = await SeasonService.createSeason(seasonCreatePayload(req.body));
  res.status(201).json({ id });
}

export async function updateSeason(req: Request, res: Response): Promise<void> {
  await SeasonService.updateSeason(parseId(req.params["id"]), seasonUpdatePayload(req.body));
  res.json({});
}

export async function deleteSeason(req: Request, res: Response): Promise<void> {
  await SeasonService.deleteSeason(parseId(req.params["id"]));
  res.json({});
}

export async function openSeason(req: Request, res: Response): Promise<void> {
  res.json(toApiDto(await SeasonService.openSeason(parseId(req.params["id"]))));
}
