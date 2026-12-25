import {
  LEGACY_TIERS,
  SENTINEL_NOTE,
} from "../../../migrations/20260501150000_grant_legacy_tier_achievements";
import * as Achievement from "../../model/achievement/Achievement";
import * as ChatUserData from "../../model/chatlevel/ChatUserData";
import * as LegacySnapshot from "../../model/chatlevel/ChatUserDataLegacySnapshot";
import * as Inventory from "../../model/inventory/Inventory";
import * as UserAchievement from "../../model/achievement/UserAchievement";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";

const PAUSE_FLAG = redisKeys.chatExpPaused;
const TIER_KEYS = LEGACY_TIERS.map(t => t.key);

/** A precondition is not met; nothing was changed. */
export class RollbackAbort extends Error {
  public constructor(message: string) {
    super(message);
    this.name = "RollbackAbort";
  }
}

export interface RollbackAudit {
  started_at: string;
  finished_at: string | null;
  tier_achievement_ids: number[];
  revoked_count: number;
  inventory_revoked_count: number;
  schema_swapped: boolean;
}

async function assertPaused(): Promise<void> {
  const flag = await redis.get(PAUSE_FLAG);
  if (flag !== "1") {
    throw new RollbackAbort(
      `${PAUSE_FLAG} is not set to "1" (got ${JSON.stringify(flag)}). Set it before rolling back so the new pipeline doesn't race the schema swap.`
    );
  }
}

async function assertSchemaForRollback(): Promise<void> {
  if (!(await LegacySnapshot.exists())) {
    throw new RollbackAbort(
      `${LegacySnapshot.TABLE} not found — the rollback window has likely closed (T+72h drop). Restore from logical backup if needed.`
    );
  }
  if (!(await LegacySnapshot.currentTableExists())) {
    throw new RollbackAbort(
      `${ChatUserData.TABLE} not found. The schema is already partially rolled back; finish manually with \`RENAME TABLE\` and audit.`
    );
  }
}

async function findTierAchievementIds(): Promise<number[]> {
  const rows = await Achievement.listIdsByKeys(TIER_KEYS);
  if (rows.length !== TIER_KEYS.length) {
    const found = rows.map(r => r.key);
    const missing = TIER_KEYS.filter(k => !found.includes(k));
    throw new RollbackAbort(`achievements rows missing for keys: ${missing.join(", ")}.`);
  }
  return rows.map(r => r.id);
}

/**
 * Puts the pre-prestige `chat_user_data` back and revokes what its migration granted.
 * Destructive: the current table is dropped.
 */
export async function rollback(): Promise<RollbackAudit> {
  const audit: RollbackAudit = {
    started_at: new Date().toISOString(),
    finished_at: null,
    tier_achievement_ids: [],
    revoked_count: 0,
    inventory_revoked_count: 0,
    schema_swapped: false,
  };

  await assertPaused();
  await assertSchemaForRollback();

  const achievementIds = await findTierAchievementIds();
  audit.tier_achievement_ids = achievementIds;

  await LegacySnapshot.replaceCurrentTable();
  audit.schema_swapped = true;

  audit.revoked_count = await UserAchievement.deleteUnlocksOf(achievementIds);
  audit.inventory_revoked_count = await Inventory.deleteByNote(SENTINEL_NOTE);

  audit.finished_at = new Date().toISOString();
  return audit;
}
