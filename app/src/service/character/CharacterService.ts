/**
 * Character rank-up (升星 / 升滿星) as an action: rules and transaction only.
 * No bot context, no replies — the LINE controller renders what this returns.
 */
import { format } from "node:util";
import config from "config";
import * as Inventory from "../../model/inventory/Inventory";
import type { OwnedItem } from "../../model/inventory/Inventory";
import * as Character from "../../model/character/Character";
import type { CharacterInfo } from "../../model/character/Character";
import * as UnitProfile from "../../model/character/UnitProfile";
import { transaction } from "../../model/queryBuilder";
import * as StoneLedgerService from "../stone/StoneLedgerService";

const MAX_STAR = 5;
// The configured cost of a step is in units of ten 女神石.
const STEP_COST_MULTIPLIER = 10;
// A picture's id is the unit id with the star of the artwork in its tens digit.
const PICTURE_STAR = 3;

interface RankUpStep {
  rank: number;
  cost: number;
}

interface RankUpPlan {
  toStar: number;
  cost: number;
}

interface RankUpRequest {
  userId: string;
  name: string;
  /** 一次升到滿星 */
  full?: boolean;
}

interface PreparedRankUp extends RankUpPlan {
  character: OwnedItem;
  fromStar: number;
}

/** Why there is no rank-up to price. */
type Unavailable =
  { status: "not_found" | "multiple_found" } | { status: "rank_max"; character: OwnedItem };

export type RankUpQuote = Unavailable | (PreparedRankUp & { status: "quote" | "not_enough_stone" });
export type RankUpResult =
  Unavailable | (PreparedRankUp & { status: "done" | "not_enough_stone" | "changed" });

export interface CharacterImage {
  unitId: number;
  unitName: string;
  fullImage: string;
  headImage: string;
}

class StaleCharacterError extends Error {}

function isStep(value: unknown): value is RankUpStep {
  return (
    typeof value === "object" &&
    value !== null &&
    "rank" in value &&
    typeof value.rank === "number" &&
    "cost" in value &&
    typeof value.cost === "number"
  );
}

function rankUpSteps(): readonly RankUpStep[] {
  const steps = config.get<unknown>("princess.character.rank_up_cost");
  if (!Array.isArray(steps) || !steps.every(isStep)) {
    throw new TypeError("config princess.character.rank_up_cost must list { rank, cost }");
  }
  return steps;
}

/** @returns null when the star has no rank-up cost configured */
function planRankUp(fromStar: number, full: boolean): RankUpPlan | null {
  const steps = rankUpSteps();
  const stepCost = (step: RankUpStep): number => step.cost * STEP_COST_MULTIPLIER;
  const next = steps.find(step => step.rank === fromStar);
  if (!next) return null;
  if (!full) return { toStar: next.rank + 1, cost: stepCost(next) };
  // 升滿星 costs exactly what ranking up one star at a time would.
  const cost = steps
    .filter(step => step.rank >= fromStar && step.rank < MAX_STAR)
    .reduce((sum, step) => sum + stepCost(step), 0);
  return { toStar: MAX_STAR, cost };
}

/** The one character `name` means: the exact name, or else the only one containing it. */
async function resolveCharacter(
  userId: string,
  name: string
): Promise<OwnedItem | "not_found" | "multiple_found"> {
  const owned = await Inventory.listOwned(userId);
  const exact = owned.find(character => character.name === name);
  if (exact) return exact;
  const [first, ...others] = owned.filter(character => character.name.includes(name));
  if (!first) return "not_found";
  return others.length > 0 ? "multiple_found" : first;
}

async function prepare({
  userId,
  name,
  full = false,
}: RankUpRequest): Promise<Unavailable | (PreparedRankUp & { status: "ok" })> {
  const character = await resolveCharacter(userId, name);
  if (typeof character === "string") return { status: character };
  const fromStar = character.star;
  if (fromStar === MAX_STAR) return { status: "rank_max", character };
  const plan = planRankUp(fromStar, full);
  if (!plan) return { status: "rank_max", character };
  return { status: "ok", character, fromStar, ...plan };
}

/** What a rank-up would cost, without changing anything. */
export async function quoteRankUp(request: RankUpRequest): Promise<RankUpQuote> {
  const prepared = await prepare(request);
  if (prepared.status !== "ok") return prepared;
  const balance = await StoneLedgerService.getBalance(request.userId);
  return { ...prepared, status: balance < prepared.cost ? "not_enough_stone" : "quote" };
}

/** Pays for the rank-up and raises the character's star in one transaction. */
export async function rankUp(request: RankUpRequest): Promise<RankUpResult> {
  const prepared = await prepare(request);
  if (prepared.status !== "ok") return prepared;
  const { userId } = request;
  const { character, fromStar, toStar, cost } = prepared;

  try {
    await transaction(async trx => {
      // A zero amount is not a 分錄. Should a step ever be configured as free, still take the
      // 餘額 lock, which is what serialises this player's rank-ups.
      if (cost > 0) await StoneLedgerService.deduct({ userId, amount: cost, kind: "rank_up", trx });
      else await StoneLedgerService.lockBalance(userId, trx);
      // The 餘額 lock serialises this player's rank-ups: re-read the star under it so a
      // concurrent request that already ranked this character up is not paid for twice.
      const current = await Inventory.findStarForUpdate(userId, character.itemId, trx);
      if (current !== fromStar) throw new StaleCharacterError();
      await Inventory.setStar(userId, character.itemId, toStar, trx);
    });
  } catch (error) {
    if (error instanceof StoneLedgerService.InsufficientStoneError) {
      return { ...prepared, status: "not_enough_stone" };
    }
    if (error instanceof StaleCharacterError) return { ...prepared, status: "changed" };
    throw error;
  }

  return { ...prepared, status: "done" };
}

/** 全角色的名稱與初始星數 */
export function listCharacters(): CharacterInfo[] {
  return Character.getDatas();
}

/** 全角色的立繪與頭像網址 */
export async function getCharacterImages(): Promise<CharacterImage[]> {
  const fullImage = config.get<string>("princess.character.full_image");
  const headImage = config.get<string>("princess.character.head_image");
  const units = await UnitProfile.all();
  return units.map(({ unit_id: unitId, unit_name: unitName }) => {
    const pictureId = unitId + PICTURE_STAR * 10;
    return {
      unitId,
      unitName,
      fullImage: format(fullImage, pictureId),
      headImage: format(headImage, pictureId),
    };
  });
}
