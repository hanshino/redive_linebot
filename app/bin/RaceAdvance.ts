import * as RaceLifecycleService from "../src/service/RaceLifecycleService";

export async function main(): Promise<void> {
  await RaceLifecycleService.runTick();
}
