import * as RaceLifecycleService from "../src/service/race/RaceLifecycleService";

export async function main(): Promise<void> {
  await RaceLifecycleService.runTick();
}
