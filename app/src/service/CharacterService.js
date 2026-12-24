"use strict";

/**
 * Character rank-up (升星 / 升滿星) as an action: rules and transaction only.
 * No bot context, no replies — the LINE controller renders what this returns.
 */
const config = require("config");
const mysql = require("../util/mysql");
const { inventory: inventoryModel } = require("../model/application/Inventory");
const StoneLedger = require("./StoneLedger");

const MAX_STAR = 5;

const starOf = attributes => {
  const star = (attributes || []).find(attr => attr.key === "star");
  return star ? Number(star.value) : null;
};

/**
 * @returns {{toStar: number, cost: number}|null} null when the star has no rank-up cost configured
 */
function planRankUp(fromStar, full) {
  const table = config.get("princess.character.rank_up_cost");
  if (full) {
    const rate = config.get("princess.character.rank_up_cost_rate");
    const cost = table
      .filter(step => step.rank > fromStar)
      .reduce((sum, step) => sum + step.cost * rate, 0);
    return { toStar: MAX_STAR, cost };
  }
  const step = table.find(item => item.rank == fromStar);
  if (!step) return null;
  return { toStar: step.rank + 1, cost: step.cost * 10 };
}

async function resolveCharacter(userId, name) {
  const owned = await inventoryModel.getAllUserOwnCharacters(userId);
  const exact = owned.find(character => character.name === name);
  const partial = owned.filter(character => character.name.includes(name));
  if (!exact && partial.length === 0) return { status: "not_found" };
  if (!exact && partial.length > 1) return { status: "multiple_found" };
  return { status: "ok", character: exact || partial[0] };
}

async function prepare({ userId, name, full }) {
  const found = await resolveCharacter(userId, name);
  if (found.status !== "ok") return found;
  const { character } = found;
  const fromStar = starOf(character.attributes);
  if (fromStar === MAX_STAR) return { status: "rank_max", character };
  const plan = planRankUp(fromStar, full);
  if (!plan) return { status: "rank_max", character };
  return { status: "ok", character, fromStar, ...plan };
}

/**
 * What a rank-up would cost, without changing anything.
 * @returns {Promise<{status: "quote"|"not_found"|"multiple_found"|"rank_max"|"not_enough_stone",
 *   character?: Object, fromStar?: number, toStar?: number, cost?: number}>}
 */
exports.quoteRankUp = async function ({ userId, name, full = false }) {
  const prepared = await prepare({ userId, name, full });
  if (prepared.status !== "ok") return prepared;
  const balance = await StoneLedger.getBalance(userId);
  return { ...prepared, status: balance < prepared.cost ? "not_enough_stone" : "quote" };
};

/**
 * Pays for the rank-up and raises the character's star in one transaction.
 * @returns {Promise<{status: "done"|"not_found"|"multiple_found"|"rank_max"|"not_enough_stone"|"changed",
 *   character?: Object, fromStar?: number, toStar?: number, cost?: number}>}
 */
exports.rankUp = async function ({ userId, name, full = false }) {
  const prepared = await prepare({ userId, name, full });
  if (prepared.status !== "ok") return prepared;
  const { character, fromStar, toStar, cost } = prepared;

  try {
    await mysql.transaction(async trx => {
      // A step can be free (the configured costs make 升滿星 from 4★ cost nothing): still take
      // the 餘額 lock, but there is no 分錄 to write.
      if (cost > 0) await StoneLedger.deduct({ userId, amount: cost, kind: "rank_up", trx });
      else await StoneLedger.lockBalance(userId, trx);
      // The 餘額 lock serialises this player's rank-ups: re-read the star under it so a
      // concurrent request that already ranked this character up is not paid for twice.
      const row = await trx(inventoryModel.table)
        .where({ userId, itemId: character.itemId })
        .forUpdate()
        .first("attributes");
      const current =
        row && typeof row.attributes === "string" ? JSON.parse(row.attributes) : row?.attributes;
      if (starOf(current) !== fromStar) throw new StaleCharacterError();
      const attributes = [
        ...current.filter(attr => attr.key !== "star"),
        { key: "star", value: toStar },
      ];
      await inventoryModel.editAttributesByItemId(userId, character.itemId, attributes, trx);
    });
  } catch (e) {
    if (e instanceof StoneLedger.InsufficientStoneError) {
      return { ...prepared, status: "not_enough_stone" };
    }
    if (e instanceof StaleCharacterError) return { ...prepared, status: "changed" };
    throw e;
  }

  return { ...prepared, status: "done" };
};

class StaleCharacterError extends Error {}
