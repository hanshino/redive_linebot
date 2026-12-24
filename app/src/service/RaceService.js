const config = require("config");
const mysql = require("../util/mysql");
const AchievementEngine = require("./AchievementEngine");
const StoneLedger = require("./StoneLedger");
const { race } = require("../model/application/Race");
const { raceRunner } = require("../model/application/RaceRunner");
const { raceBet } = require("../model/application/RaceBet");
const { raceCharacter } = require("../model/application/RaceCharacter");
const { raceEvent } = require("../model/application/RaceEvent");

const _ = require("lodash");

const raceConfig = config.get("minigame.race");

/**
 * Create a new race: pick random characters, set betting period
 * @returns {Promise<number|null>} raceId or null if race already active
 */
exports.createRace = async function () {
  const active = await race.getActive();
  if (active) return null;

  const characters = await raceCharacter.getRandomCharacters(raceConfig.runnerCount);
  if (characters.length < raceConfig.runnerCount) return null;

  const bettingEnd = new Date(Date.now() + raceConfig.bettingDurationMinutes * 60 * 1000);

  return mysql.transaction(async trx => {
    const [raceId] = await trx("race").insert({
      status: "betting",
      round: 0,
      terrain: null,
      betting_end_at: bettingEnd,
    });

    const runners = characters.map((char, i) => ({
      race_id: raceId,
      character_id: char.id,
      lane: i + 1,
      position: 0,
      stamina: raceConfig.stamina.initial,
      status: "normal",
    }));

    await trx("race_runner").insert(runners);

    return raceId;
  });
};

/**
 * Transition race from betting → running
 */
exports.startRace = async function (raceId) {
  await race.update(raceId, { status: "running", started_at: new Date() });
};

/**
 * Place a bet for a user: validates the race and amount, pays through the 帳本, records the bet
 * and evaluates achievements. Returns data only; callers render it.
 * @returns {Promise<{success: true, isAllIn: 0|1, unlocked: Array}|{success: false, error: string}>}
 */
exports.placeBet = async function (userId, raceId, runnerId, amount) {
  const activeRace = await race.find(raceId);
  if (!activeRace || activeRace.status !== "betting") {
    return { success: false, error: "目前沒有開放下注的比賽" };
  }

  // Check if betting period has expired (cron may not have transitioned yet)
  if (activeRace.betting_end_at && new Date(activeRace.betting_end_at) <= new Date()) {
    return { success: false, error: "下注時間已截止，比賽即將開始" };
  }

  if (
    !Number.isSafeInteger(amount) ||
    amount < raceConfig.bet.minAmount ||
    amount > raceConfig.bet.maxAmount
  ) {
    return {
      success: false,
      error: `下注金額需在 ${raceConfig.bet.minAmount} ~ ${raceConfig.bet.maxAmount} 之間`,
    };
  }

  // Verify runner exists in this race
  const runner = await mysql("race_runner").where({ id: runnerId, race_id: raceId }).first();
  if (!runner) {
    return { success: false, error: "找不到指定的參賽角色" };
  }

  // The 帳本 locks and checks the 餘額; the bet row commits or rolls back with the deduction.
  let isAllIn;
  try {
    isAllIn = await mysql.transaction(async trx => {
      const { balanceBefore } = await StoneLedger.deduct({
        userId,
        amount,
        kind: "race_bet",
        trx,
      });
      await trx("race_bet").insert({
        race_id: raceId,
        user_id: userId,
        runner_id: runnerId,
        amount,
      });
      return balanceBefore === amount ? 1 : 0;
    });
  } catch (e) {
    if (e instanceof StoneLedger.InsufficientStoneError) {
      return { success: false, error: `女神石不足，目前餘額: ${e.balance}` };
    }
    throw e;
  }

  // Evaluated here, after commit, so every entry point (chat command, HTTP) unlocks the same way.
  const { unlocked } = await AchievementEngine.evaluate(userId, "race_bet_placed", {
    isAllIn,
  }).catch(() => ({ unlocked: [] }));

  return { success: true, isAllIn, unlocked: unlocked || [] };
};

/**
 * Advance one round: move all runners, trigger events, check finish
 */
exports.advanceRound = async function (raceId) {
  const currentRace = await race.find(raceId);
  if (!currentRace || currentRace.status !== "running") return null;

  const runners = await raceRunner.getByRace(raceId);
  const newRound = currentRace.round + 1;
  const events = [];

  let globalEvent = null;
  if (Math.random() < raceConfig.event.triggerChance) {
    globalEvent = pickRandomEvent(runners);
    if (globalEvent) events.push(globalEvent);
  }

  const updates = runners.map(runner => {
    let move = calcMovement(runner);

    if (globalEvent && globalEvent.type === "global_slow") {
      move = Math.min(move, 1);
    }

    if (runner.status === "stunned") {
      move = 0;
    }

    if (runner.status === "slowed") {
      move = Math.max(0, move - 1);
    }

    const newPosition = Math.min(runner.position + move, raceConfig.trackLength);
    const staminaCost = _.random(raceConfig.stamina.minCost, raceConfig.stamina.maxCost);
    const newStamina = _.clamp(runner.stamina - staminaCost + raceConfig.stamina.recovery, 0, 100);

    return {
      id: runner.id,
      lane: runner.lane,
      position: newPosition,
      stamina: newStamina,
      status: "normal",
    };
  });

  if (globalEvent && globalEvent.type !== "global_slow") {
    applyEventEffect(globalEvent, updates);
  }

  // Write to DB in transaction
  return mysql.transaction(async trx => {
    await Promise.all(
      updates.map(u =>
        trx("race_runner").where("id", u.id).update({
          position: u.position,
          stamina: u.stamina,
          status: u.status,
        })
      )
    );

    if (events.length > 0) {
      await trx("race_event").insert(
        events.map(evt => ({
          race_id: raceId,
          round: newRound,
          event_type: evt.type,
          target_runners: JSON.stringify(evt.targets),
          description: evt.description,
        }))
      );
    }

    await trx("race").where("id", raceId).update({ round: newRound, updated_at: new Date() });

    // Check for winner — tiebreak: stamina (desc) → lane (asc)
    const finishers = updates.filter(u => u.position >= raceConfig.trackLength);
    if (finishers.length > 0) {
      finishers.sort((a, b) => b.stamina - a.stamina || a.lane - b.lane);
      const winner = finishers[0];
      await trx("race").where("id", raceId).update({
        status: "finished",
        winner_runner_id: winner.id,
        finished_at: new Date(),
      });
      return { finished: true, winnerId: winner.id, round: newRound, events };
    }

    return { finished: false, round: newRound, events };
  });
};

/**
 * Settle bets after race finishes (parimutuel)
 */
exports.settleBets = async function (raceId) {
  const currentRace = await race.find(raceId);
  if (!currentRace || currentRace.status !== "finished" || !currentRace.winner_runner_id) return;

  // Idempotency: skip if any bet already has payout set
  const alreadySettled = await raceBet.knex.where("race_id", raceId).whereNotNull("payout").first();
  if (alreadySettled) return;

  const totalPool = await raceBet.getTotalPool(raceId);
  if (totalPool === 0) return;

  const winnerBets = await raceBet.getBetsByRunner(raceId, currentRace.winner_runner_id);

  // No one bet on winner → refund all
  if (winnerBets.length === 0) {
    const allBets = await raceBet.knex.where("race_id", raceId);
    await mysql.transaction(async trx => {
      for (const bet of StoneLedger.inLockOrder(allBets)) {
        await trx("race_bet").where("id", bet.id).update({ payout: bet.amount });
        await StoneLedger.grant({
          userId: bet.user_id,
          amount: Number(bet.amount),
          kind: "race_refund",
          trx,
        });
      }
    });
    return { refunded: true, total: totalPool };
  }

  // Parimutuel settlement
  const fee = Math.floor(totalPool * raceConfig.bet.feeRate);
  const prizePool = totalPool - fee;
  const winnerTotal = winnerBets.reduce((sum, b) => sum + Number(b.amount), 0);

  await mysql.transaction(async trx => {
    for (const bet of StoneLedger.inLockOrder(winnerBets)) {
      const payout = Math.floor(prizePool * (bet.amount / winnerTotal));
      await trx("race_bet").where("id", bet.id).update({ payout });
      // A tiny stake against a large pool can floor to 0: the bet is settled, nothing is granted.
      if (payout > 0) {
        await StoneLedger.grant({ userId: bet.user_id, amount: payout, kind: "race_payout", trx });
      }
    }

    // Mark losing bets as payout 0
    await trx("race_bet")
      .where("race_id", raceId)
      .where("runner_id", "!=", currentRace.winner_runner_id)
      .update({ payout: 0 });
  });

  await Promise.all(
    winnerBets.map(bet => {
      const payout = Math.floor(prizePool * (bet.amount / winnerTotal));
      const odds = bet.amount > 0 ? payout / bet.amount : 0;
      return AchievementEngine.evaluate(bet.user_id, "race_bet_won", { odds }).catch(() => {});
    })
  );

  return { refunded: false, prizePool, fee, winners: winnerBets.length };
};

/**
 * Get current odds for display
 */
exports.getOdds = async function (raceId) {
  const poolByRunner = await raceBet.getPoolByRunner(raceId);
  const totalPool = poolByRunner.reduce((sum, r) => sum + Number(r.total || 0), 0);

  return poolByRunner.map(r => ({
    runnerId: r.runner_id,
    pool: r.total,
    odds: Number(r.total) > 0 ? (totalPool / Number(r.total)).toFixed(2) : "∞",
  }));
};

/**
 * Load full race details (runners, events, odds) in parallel
 */
exports.getRaceDetails = async function (raceId) {
  const [runners, events, odds] = await Promise.all([
    raceRunner.getByRace(raceId),
    raceEvent.getByRace(raceId),
    exports.getOdds(raceId),
  ]);
  return { runners, events, odds };
};

/**
 * Pool summary of a finished race: what the winners split and how many people bet.
 * @returns {Promise<{settlement: object, betStats: object}|{}>} empty object until finished
 */
exports.getSettlement = async function (raceData) {
  if (!raceData || raceData.status !== "finished" || !raceData.winner_runner_id) return {};
  const raceId = raceData.id;
  const winnerId = raceData.winner_runner_id;

  const [totalPool, winnerPool, betStats] = await Promise.all([
    raceBet.getTotalPool(raceId),
    raceBet.knex
      .where({ race_id: raceId, runner_id: winnerId })
      .sum({ total: "amount" })
      .first()
      .then(r => Number(r?.total) || 0),
    raceBet.knex
      .where("race_id", raceId)
      .select(
        raceBet.connection.raw("COUNT(*) as totalBets"),
        raceBet.connection.raw("COUNT(DISTINCT user_id) as totalBettors"),
        raceBet.connection.raw("SUM(CASE WHEN runner_id = ? THEN 1 ELSE 0 END) as winnerBets", [
          winnerId,
        ])
      )
      .first(),
  ]);

  const feeRate = raceConfig.bet.feeRate;
  const prizePool = Math.floor(totalPool * (1 - feeRate));

  return {
    settlement: {
      totalPool,
      prizePool,
      winnerPool,
      feeRate,
      multiplier: winnerPool > 0 ? (prizePool / winnerPool).toFixed(2) : null,
    },
    betStats: {
      totalBets: Number(betStats?.totalBets) || 0,
      totalBettors: Number(betStats?.totalBettors) || 0,
      winnerBets: Number(betStats?.winnerBets) || 0,
    },
  };
};

// --- Helpers ---

function calcMovement(runner) {
  const base = _.random(raceConfig.movement.baseMin, raceConfig.movement.baseMax);
  const factor = runner.stamina / 100;
  const move = Math.round(base * factor);
  // Guaranteed minimum: even at 0 stamina, runner can still crawl forward
  const guaranteedMin = raceConfig.movement.guaranteedMin || 0;
  if (guaranteedMin > 0 && move < guaranteedMin) {
    return _.random(0, 1) === 1 ? guaranteedMin : 0;
  }
  return move;
}

const EVENT_TYPES = [
  { type: "trip", weight: 3, template: "{A} 被石頭絆倒了！" },
  { type: "swap", weight: 2, template: "{A} 和 {B} 突然互換了位置！" },
  { type: "boost", weight: 3, template: "{A} 撿到加速道具！" },
  { type: "global_slow", weight: 1, template: "突然下起大雨！所有角色減速！" },
  { type: "trip_wire", weight: 2, template: "{A} 對 {B} 使用了絆腳索！" },
];

function pickRandomEvent(runners) {
  const totalWeight = EVENT_TYPES.reduce((s, e) => s + e.weight, 0);
  let roll = Math.random() * totalWeight;
  let selected = EVENT_TYPES[0];
  for (const evt of EVENT_TYPES) {
    roll -= evt.weight;
    if (roll <= 0) {
      selected = evt;
      break;
    }
  }

  const a = runners[_.random(0, runners.length - 1)];
  let others = runners.filter(r => r.id !== a.id);
  const b = others.length > 0 ? others[_.random(0, others.length - 1)] : null;

  const desc = selected.template
    .replace("{A}", a.character_name)
    .replace("{B}", b ? b.character_name : "");

  return {
    type: selected.type,
    targets: [a.id, b ? b.id : null].filter(Boolean),
    description: desc,
  };
}

function applyEventEffect(event, updates) {
  const findUpdate = id => updates.find(u => u.id === id);

  switch (event.type) {
    case "trip": {
      const u = findUpdate(event.targets[0]);
      if (u) u.position = Math.max(0, u.position - 1);
      break;
    }
    case "swap": {
      const uA = findUpdate(event.targets[0]);
      const uB = findUpdate(event.targets[1]);
      if (uA && uB) {
        const tmp = uA.position;
        uA.position = uB.position;
        uB.position = tmp;
      }
      break;
    }
    case "boost": {
      const u = findUpdate(event.targets[0]);
      if (u) u.position = Math.min(u.position + 2, raceConfig.trackLength);
      break;
    }
    case "trip_wire": {
      const u = findUpdate(event.targets[1]);
      if (u) u.status = "stunned";
      break;
    }
  }
}
