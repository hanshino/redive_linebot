import * as Task from "../model/application/Task";

/** Prepares the log of cron runs; the worker calls it at boot. */
export async function init(): Promise<void> {
  await Task.init();
}

/** Records that a cron job has just finished. */
export async function recordRun(job: { name: string; description: string }): Promise<void> {
  await Task.write(job, new Date());
}
