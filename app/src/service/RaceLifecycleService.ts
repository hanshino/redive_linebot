import * as Race from "../model/application/Race";
import { DefaultLogger } from "../util/Logger";
import { raceConfig } from "./raceConfig";
import * as RaceService from "./RaceService";

async function settle(raceId: number): Promise<void> {
  try {
    await RaceService.settleBets(raceId);
  } catch (err) {
    // Listed as unsettled, so a later run picks it up again.
    DefaultLogger.error(`[Race] Settling race #${String(raceId)} failed:`, err);
  }
}

async function openScheduledRace(): Promise<void> {
  const now = new Date();
  const currentHour = now.getHours();
  if (!raceConfig.schedule.startHours.includes(currentHour)) return;

  const hourStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), currentHour);
  if (await Race.findCreatedSince(hourStart)) return;

  const raceId = await RaceService.createRace();
  if (raceId !== null) DefaultLogger.info(`[Race] Created new race #${String(raceId)}`);
}

/** One tick of the race cron: start, advance, settle, then open the next race. Never throws. */
export async function runTick(): Promise<void> {
  try {
    // 1. Check if any betting period has ended → start race
    for (const race of await Race.getReadyToStart()) {
      DefaultLogger.info(`[Race] Starting race #${String(race.id)}`);
      await RaceService.startRace(race.id);
    }

    // 2. Check if any running race needs advancement
    for (const race of await Race.getNeedAdvance(raceConfig.advanceIntervalMinutes)) {
      const id = String(race.id);
      DefaultLogger.info(`[Race] Advancing race #${id} round ${String(race.round + 1)}`);
      const result = await RaceService.advanceRound(race.id);
      if (result?.finished === true) {
        DefaultLogger.info(`[Race] Race #${id} finished! Settling bets...`);
        await settle(race.id);
      }
    }

    // 2b. Settle finished races whose settlement did not go through. settleBets pays in one
    // transaction and skips a race that is already settled, so trying again is safe.
    for (const race of await Race.getFinishedUnsettled()) {
      DefaultLogger.info(
        `[Race] Race #${String(race.id)} is finished but unsettled. Settling bets...`
      );
      await settle(race.id);
    }

    // 3. Check schedule — should we create a new race?
    if (!(await Race.getActive())) await openScheduledRace();
  } catch (err) {
    DefaultLogger.error("[Race] Cron error:", err);
  }
}
