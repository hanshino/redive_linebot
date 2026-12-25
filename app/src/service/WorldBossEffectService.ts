import * as UserModel from "../model/application/UserModel";
import * as WorldBossRoundEffect from "../model/application/WorldBossRoundEffect";
import type { EffectDto, EffectType } from "../model/application/WorldBossRoundEffect";
import type { Id } from "../model/queryBuilder";
import { canonicalPositiveInteger } from "../util/decimalInteger";

// ponytail: fixed newest-50 window instead of a pagination route. The board only ever
// shows "who took my effects lately"; add a cursor route when someone asks to scroll.
const EFFECT_HISTORY_LIMIT = 50;

interface Player {
  userId: string;
  displayName: string | null;
}

interface EffectEntry {
  effectId: string;
  type: string;
  value: string;
  roundId: string;
}

export interface LeftEffect extends EffectEntry {
  createdAt: Date;
  consumedAt: Date | null;
  consumedBy: Player | null;
  expired: boolean;
}

export interface TakenEffect extends EffectEntry {
  takenAt: Date;
  source: Player;
}

export interface EffectHistory {
  left: LeftEffect[];
  taken: TakenEffect[];
}

function playerOf(userId: string, nameByUserId: ReadonlyMap<unknown, unknown>): Player {
  const name = nameByUserId.get(userId);
  return { userId, displayName: typeof name === "string" ? name : null };
}

/**
 * The kind of effect an attack of `rawDamage` by this job leaves for the next player, or null when
 * it leaves none.
 */
export function effectTypeLeftBy(jobKey: string, rawDamage: number): EffectType | null {
  return WorldBossRoundEffect.planFor(jobKey, String(rawDamage))?.effect_type ?? null;
}

/**
 * Read both sides of the effect ledger, then resolve all involved users in one batch.
 */
export async function getSeasonHistory(seasonId: Id, userId: string): Promise<EffectHistory> {
  const query = { seasonId, userId, limit: EFFECT_HISTORY_LIMIT };
  const [leftRows, takenRows] = await Promise.all([
    WorldBossRoundEffect.listSeasonHistoryBySource(query),
    WorldBossRoundEffect.listSeasonHistoryByConsumer(query),
  ]);
  const userIds = [
    ...leftRows.map(row => row.consumed_by_user_id),
    ...takenRows.map(row => row.source_user_id),
  ].filter(id => id !== null && id !== "");
  const nameByUserId = await UserModel.getDisplayNames(userIds);
  const left = leftRows.map(row => ({
    effectId: canonicalPositiveInteger(row.id),
    type: row.effect_type,
    value: canonicalPositiveInteger(row.value),
    roundId: canonicalPositiveInteger(row.round_id),
    createdAt: row.created_at,
    consumedAt: row.consumed_at,
    consumedBy:
      row.consumed_by_user_id === null ? null : playerOf(row.consumed_by_user_id, nameByUserId),
    expired: !row.consumed_at && Boolean(row.cleared_at),
  }));
  const taken = takenRows.map(row => ({
    effectId: canonicalPositiveInteger(row.id),
    type: row.effect_type,
    value: canonicalPositiveInteger(row.value),
    roundId: canonicalPositiveInteger(row.round_id),
    takenAt: row.taken_at,
    source: playerOf(row.source_user_id, nameByUserId),
  }));
  return { left, taken };
}

/**
 * The consumed effect belongs to someone else, so the board needs a name to render
 * "you took X's banner". At most one effect is consumed per attack — this is a single
 * lookup, not a per-row one — and a missing profile degrades to null rather than failing
 * an attack that already committed.
 */
export async function withSourceName(
  effect: EffectDto | null
): Promise<(EffectDto & { sourceDisplayName: string | null }) | null> {
  if (!effect) return null;
  const nameByUserId: ReadonlyMap<unknown, unknown> = await UserModel.getDisplayNames([
    effect.sourceUserId,
  ]).catch(() => new Map<unknown, unknown>());
  return { ...effect, sourceDisplayName: playerOf(effect.sourceUserId, nameByUserId).displayName };
}
