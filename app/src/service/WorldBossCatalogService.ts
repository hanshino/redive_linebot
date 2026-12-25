import * as WorldBoss from "../model/application/WorldBoss";
import type { Boss, BossAttributes } from "../model/application/WorldBoss";
import type { Executor, Id } from "../model/queryBuilder";
import { errorInfo } from "../util/errorInfo";

export interface BossInput {
  name?: unknown;
  hp_weight?: unknown;
  image?: string | null;
  description?: string | null;
}

function fail(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

export function normalizeBossInput(input: BossInput | null = {}): BossAttributes {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw fail("INVALID_BOSS_NAME");

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 64) throw fail("INVALID_BOSS_NAME");

  const hpWeight = Number(input.hp_weight);
  if (!Number.isFinite(hpWeight) || hpWeight <= 0) throw fail("INVALID_HP_WEIGHT");

  return {
    name,
    hp_weight: hpWeight,
    image: input.image ?? null,
    description: input.description ?? null,
  };
}

export async function listBosses(): Promise<Boss[]> {
  return await WorldBoss.list();
}

export async function createBoss(input: BossInput, trx?: Executor | null): Promise<number> {
  return await WorldBoss.create(normalizeBossInput(input), trx);
}

export async function updateBoss(id: Id, input: BossInput, trx?: Executor | null): Promise<number> {
  return await WorldBoss.update(id, normalizeBossInput(input), trx);
}

function isBossRosterReferenceError(error: unknown): boolean {
  const { code, errno, sqlMessage } = errorInfo(error);
  return (
    (code === "ER_ROW_IS_REFERENCED_2" || errno === 1451) &&
    sqlMessage.includes("`fk_wbsb_world_boss`") &&
    sqlMessage.includes("`world_boss_season_boss`")
  );
}

export async function deleteBoss(id: Id, trx?: Executor | null): Promise<number> {
  try {
    return await WorldBoss.remove(id, trx);
  } catch (error) {
    if (isBossRosterReferenceError(error)) throw fail("BOSS_IN_USE");
    throw error;
  }
}
