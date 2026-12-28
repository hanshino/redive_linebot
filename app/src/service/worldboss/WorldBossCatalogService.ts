import * as WorldBoss from "../../model/worldboss/WorldBoss";
import type { Boss, BossAttributes } from "../../model/worldboss/WorldBoss";
import type { Executor, Id } from "../../model/queryBuilder";
import { errorInfo } from "../../util/errorInfo";
import { optionalText } from "../../util/optionalText";

/** What an admin sends. Every field is validated by normalizeBossInput, not assumed. */
interface BossInput {
  name?: unknown;
  hp_weight?: unknown;
  image?: unknown;
  description?: unknown;
}

function fail(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

export function normalizeBossInput(body: unknown): BossAttributes {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw fail("INVALID_BOSS_NAME");
  }
  const input: BossInput = body;

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 64) throw fail("INVALID_BOSS_NAME");

  const hpWeight = Number(input.hp_weight);
  if (!Number.isFinite(hpWeight) || hpWeight <= 0) throw fail("INVALID_HP_WEIGHT");

  return {
    name,
    hp_weight: hpWeight,
    image: optionalText(input.image),
    description: optionalText(input.description),
  };
}

export async function listBosses(): Promise<Boss[]> {
  return await WorldBoss.list();
}

export async function createBoss(input: unknown, trx?: Executor | null): Promise<number> {
  return await WorldBoss.create(normalizeBossInput(input), trx);
}

export async function updateBoss(id: Id, input: unknown, trx?: Executor | null): Promise<number> {
  return await WorldBoss.update(id, normalizeBossInput(input), trx);
}

function isBossInUseError(error: unknown): boolean {
  const { code, errno, sqlMessage } = errorInfo(error);
  return (
    (code === "ER_ROW_IS_REFERENCED_2" || errno === 1451) &&
    ((sqlMessage.includes("`fk_wbsb_world_boss`") &&
      sqlMessage.includes("`world_boss_season_boss`")) ||
      sqlMessage.includes("`fk_raid_boss_world_boss`"))
  );
}

export async function deleteBoss(id: Id, trx?: Executor | null): Promise<number> {
  try {
    return await WorldBoss.remove(id, trx);
  } catch (error) {
    if (isBossInUseError(error)) throw fail("BOSS_IN_USE");
    throw error;
  }
}
