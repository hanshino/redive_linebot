const { CronJob } = require("cron");
const crontab = require("./config/crontab.config");
const Task = require("./src/model/application/Task");
const moment = require("moment");
if (process.env.NODE_ENV !== "production") {
  require("dotenv").config({
    path: require("path").resolve(__dirname, "../.env"),
  });
}

const jobs = [];

Task.init();

// `immediate` in crontab.config maps to cron's `runOnInit` (fire once on
// startup in addition to the schedule). `start: true` must always be set —
// without it the job is constructed but never ticks. A previous positional-
// args wiring (befa043) silently misrouted `immediate` into the `start`
// slot and left every `immediate: false` job dormant for weeks.
crontab.forEach(job => {
  const { name, description, period, immediate, require_path, timeZone } = job;
  const task = CronJob.from({
    cronTime: period.join(" "),
    onTick: async () => {
      // Omitted remains enabled for every legacy entry. New release-gated jobs stay inert until
      // their explicit flag is flipped; disabled ticks do not load the bin or write Task history.
      if (job.enabled === false) return;
      // A .ts bin exports its job as `main`; a .js bin is the job itself.
      const bin = require(require_path);
      await (typeof bin === "function" ? bin : bin.main)();
      await Task.write({ name, description }, moment().toDate());
    },
    start: true,
    runOnInit: Boolean(immediate),
    ...(timeZone ? { timeZone } : {}),
  });

  jobs.push({
    name,
    description,
    task,
  });
});
