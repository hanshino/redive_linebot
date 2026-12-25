import "./src/util/loadEnv";
import { createRequire } from "node:module";
import { CronJob } from "cron";
import { crontab } from "./config/crontab.config";
import { moveOldKeys } from "./src/service/RedisKeyMove";
import * as TaskLogService from "./src/service/TaskLogService";
import { fieldsOf } from "./src/util/requestBody";

// A bin is loaded on its first tick, so a job that is switched off never loads.
const load = createRequire(__filename);

async function runBin(requirePath: string): Promise<void> {
  const { main } = fieldsOf(load(requirePath));
  if (typeof main !== "function") throw new TypeError(`${requirePath} does not export main`);
  await Reflect.apply(main, undefined, []);
}

void TaskLogService.init();

// `immediate` in crontab.config maps to cron's `runOnInit` (fire once on
// startup in addition to the schedule). `start: true` must always be set —
// without it the job is constructed but never ticks. A previous positional-
// args wiring (befa043) silently misrouted `immediate` into the `start`
// slot and left every `immediate: false` job dormant for weeks.
function schedule(job: (typeof crontab)[number]): void {
  const { name, description, period, immediate, require_path, timeZone } = job;
  CronJob.from({
    cronTime: period.join(" "),
    onTick: async () => {
      // Omitted remains enabled for every legacy entry. New release-gated jobs stay inert until
      // their explicit flag is flipped; disabled ticks do not load the bin or write Task history.
      if (job.enabled === false) return;
      await runBin(require_path);
      await TaskLogService.recordRun({ name, description });
    },
    start: true,
    runOnInit: immediate,
    ...(timeZone === undefined ? {} : { timeZone }),
  });
}

void moveOldKeys("worker").then(() => {
  crontab.forEach(schedule);
});
