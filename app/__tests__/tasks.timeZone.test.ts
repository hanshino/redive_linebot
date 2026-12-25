// U9(a)/KTD14：scheduler wiring only。cron/Task/bin 全 mock，不啟動真 worker、DB 或 Redis。
import { main as AutoJankenMatchmaking } from "../bin/AutoJankenMatchmaking";
import { main as AutoWorldBossAttack } from "../bin/AutoWorldBossAttack";
import { main as DailyCleanup } from "../bin/DailyCleanup";
import { main as JankenAutoMatchOutboxDrainer } from "../bin/JankenAutoMatchOutboxDrainer";
import type * as CrontabConfig from "../config/crontab.config";
import type { CronEntry } from "../config/crontab.config";
import * as Task from "../src/model/application/Task";
import type * as Tasks from "../tasks";

process.env["NODE_ENV"] = "production";
process.env["SUPPRESS_NO_CONFIG_WARNING"] = "true";

jest.mock("../src/model/application/Task", () => ({
  init: jest.fn(),
  write: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("../src/service/RedisKeyMove", () => ({
  moveOldKeys: jest.fn().mockResolvedValue(undefined),
}));
/** What tasks.ts hands to CronJob.from. */
interface JobOptions {
  cronTime: string;
  onTick: () => Promise<void>;
  start: boolean;
  runOnInit: boolean;
  timeZone?: string;
}

const fromMock = jest.fn<{ start: jest.Mock; stop: jest.Mock }, [JobOptions]>(() => ({
  start: jest.fn(),
  stop: jest.fn(),
}));
jest.mock("cron", () => ({ CronJob: { from: fromMock } }));
jest.mock("../bin/AutoJankenMatchmaking", () => ({
  main: jest.fn().mockResolvedValue({ claimed: true }),
}));
jest.mock("../bin/JankenAutoMatchOutboxDrainer", () => ({
  main: jest.fn().mockResolvedValue({ processed: 0, failed: 0 }),
}));
jest.mock("../bin/DailyCleanup", () => ({ main: jest.fn().mockResolvedValue(undefined) }));
jest.mock("../bin/AutoWorldBossAttack", () => ({ main: jest.fn().mockResolvedValue(undefined) }));

interface Registration {
  entry: CronEntry;
  options: JobOptions;
}

async function loadScheduler(): Promise<Registration[]> {
  fromMock.mockClear();
  let config: CronEntry[] = [];
  jest.isolateModules(() => {
    jest.requireActual<typeof Tasks>("../tasks");
    config = jest.requireActual<typeof CrontabConfig>("../config/crontab.config").crontab;
  });
  // The jobs are registered once the old Redis keys have been moved.
  await new Promise(setImmediate);
  return config.map((entry, index) => {
    const options = fromMock.mock.calls[index]?.[0];
    if (!options) throw new Error(`${entry.name} was never registered`);
    return { entry, options };
  });
}

function jobNamed(registrations: Registration[], name: string): Registration {
  const job = registrations.find(({ entry }) => entry.name === name);
  if (!job) throw new Error(`${name} is not in the crontab`);
  return job;
}

describe("tasks.js timeZone + U9 wiring", () => {
  let registrations: Registration[];

  beforeAll(async () => {
    registrations = await loadScheduler();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("舊 jobs omitted enabled/timeZone 保持 start=true、原 immediate/cronTime 不變", () => {
    const oldJobs = registrations.filter(
      ({ entry }) =>
        ![
          "Auto Janken Matchmaking",
          "Janken Auto Match Outbox Drainer",
          "Auto World Boss Attack",
        ].includes(entry.name)
    );
    expect(oldJobs.length).toBeGreaterThan(0);
    for (const { entry, options } of oldJobs) {
      expect(entry.enabled).toBeUndefined();
      expect(entry.timeZone).toBeUndefined();
      expect(options).toMatchObject({
        cronTime: entry.period.join(" "),
        start: true,
        runOnInit: entry.immediate,
      });
      expect(options).not.toHaveProperty("timeZone");
    }
    const dailyQuest = jobNamed(oldJobs, "Daily Quest Process");
    expect(dailyQuest.entry).toMatchObject({
      period: ["0", "*", "*", "*", "*", "*"],
      immediate: true,
    });
  });

  test("每日配對已啟用、21:00 Asia/Taipei、沒有 immediate", async () => {
    const job = jobNamed(registrations, "Auto Janken Matchmaking");
    expect(job.entry).toMatchObject({
      enabled: true,
      period: ["0", "0", "21", "*", "*", "*"],
      immediate: false,
      timeZone: "Asia/Taipei",
      require_path: "./bin/AutoJankenMatchmaking",
    });
    expect(job.options).toMatchObject({
      cronTime: "0 0 21 * * *",
      start: true,
      runOnInit: false,
      timeZone: "Asia/Taipei",
    });

    await job.options.onTick();
    expect(AutoJankenMatchmaking).toHaveBeenCalledTimes(1);
    expect(Task.write).toHaveBeenCalledTimes(1);
  });

  test("outbox drainer 已啟用、不 runOnInit，tick 會消費", async () => {
    const job = jobNamed(registrations, "Janken Auto Match Outbox Drainer");
    expect(job.entry).toMatchObject({
      enabled: true,
      immediate: false,
      timeZone: "Asia/Taipei",
      require_path: "./bin/JankenAutoMatchOutboxDrainer",
    });
    expect(job.options.runOnInit).toBe(false);

    await job.options.onTick();
    expect(JankenAutoMatchOutboxDrainer).toHaveBeenCalledTimes(1);
    expect(Task.write).toHaveBeenCalledTimes(1);
  });

  test("enabled=false 時 tick 不執行 job（緊急關閉開關）", async () => {
    const job = jobNamed(registrations, "Auto Janken Matchmaking");
    try {
      job.entry.enabled = false;
      await job.options.onTick();
      expect(AutoJankenMatchmaking).not.toHaveBeenCalled();
      expect(Task.write).not.toHaveBeenCalled();
    } finally {
      job.entry.enabled = true;
    }
  });

  test("舊 job omitted enabled 仍可執行並寫 Task", async () => {
    const job = jobNamed(registrations, "Daily Cleanup");

    await job.options.onTick();

    expect(DailyCleanup).toHaveBeenCalledTimes(1);
    expect(Task.write).toHaveBeenCalledWith(
      { name: job.entry.name, description: job.entry.description },
      expect.any(Date)
    );
  });

  test("世界王自動攻擊已啟用、23:30 Asia/Taipei、沒有 immediate", async () => {
    const job = jobNamed(registrations, "Auto World Boss Attack");
    expect(job.entry).toMatchObject({
      enabled: true,
      period: ["0", "30", "23", "*", "*", "*"],
      immediate: false,
      timeZone: "Asia/Taipei",
      require_path: "./bin/AutoWorldBossAttack",
    });
    expect(job.options).toMatchObject({
      cronTime: "0 30 23 * * *",
      start: true,
      runOnInit: false,
      timeZone: "Asia/Taipei",
    });

    await job.options.onTick();
    expect(AutoWorldBossAttack).toHaveBeenCalledTimes(1);
    expect(Task.write).toHaveBeenCalledTimes(1);
  });

  test("世界王自動攻擊 enabled=false 時 tick 不執行 job（緊急關閉開關）", async () => {
    const job = jobNamed(registrations, "Auto World Boss Attack");
    try {
      job.entry.enabled = false;
      await job.options.onTick();
      expect(AutoWorldBossAttack).not.toHaveBeenCalled();
      expect(Task.write).not.toHaveBeenCalled();
    } finally {
      job.entry.enabled = true;
    }
  });
});
