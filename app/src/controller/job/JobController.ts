import config from "config";
import moment, { type Moment } from "moment";
import * as MinigameService from "../../service/job/MinigameService";
import type { ProgressWithJob } from "../../service/job/MinigameService";
import * as RPGCharacterService from "../../service/job/RPGCharacterService";
import { Adventurer, Mage, Swordman, Thief } from "../../service/job/RPGCharacterService";
import * as WorldBossEffectService from "../../service/worldboss/WorldBossEffectService";
import * as JobTemplate from "../../templates/job/Job";
import * as i18n from "../../util/i18n";
import { command } from "../command/tracked";

/** The job change trial a player is taking, as the bot state keeps it. */
interface ChangeJobMission {
  job: string;
  count: number;
  startTime: string;
  endTime: string;
  limit: number;
  /** 盜賊考驗已找到的錢包 */
  package?: number[];
}

interface Sender {
  name: string;
  iconUrl?: string;
}

/** What these commands use of the bot context. They only run in private chats. */
interface BotContext {
  event: { source: { userId: string; displayName?: string; pictureUrl?: string } };
  replyText: (
    message: string,
    options?: { sender?: Sender; quoteToken?: string | undefined }
  ) => Promise<unknown>;
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

interface MissionContext extends BotContext {
  state: { changeJobMission?: ChangeJobMission | null };
  setState: (patch: { changeJobMission: ChangeJobMission | null }) => void;
}

interface CommandContext extends MissionContext {
  event: BotContext["event"] & { message: { quoteToken?: string } };
}

const MIN_CHANGE_JOB_LEVEL = 30;
const TIME_FORMAT = "YYYY-MM-DD HH:mm:ss";

const systemSender: Sender = { name: "系統提示" };
const mageTeacher: Sender = {
  name: "法師教官",
  iconUrl: "https://pcredivewiki.tw/static/images/unit/icon_unit_126531.png",
};
const swordmanTeacher: Sender = {
  name: "劍士教官",
  iconUrl: "https://pcredivewiki.tw/static/images/unit/icon_unit_104731.png",
};
const thiefTeacher: Sender = {
  name: "盜賊教官",
  iconUrl: "https://pcredivewiki.tw/static/images/unit/icon_unit_104661.png",
};

const SWORDMAN_LINES = [
  "怎麼了，菜鳥，你的程度就這樣嗎？",
  "劍就是你的夥伴，試著回想起得到它的初衷。",
  "不錯，繼續保持。每一次的劍動都是你技藝進步的一步。",
  "別只顧著揮劍，注意身法和步法。這是戰場上生存的要點。",
  "有點樣子了，再多感受一下。你的劍是你在這世界上最堅強的伙伴。",
  "感覺到了嗎，那股力量。每一次的揮動都蘊含著力量和意志。",
  "沒錯，準備蓄力給予最後一擊吧。需要更多的力量和專注。",
  "還沒有，再繼續。力量來自於持之以恆的努力，不要輕言放棄。",
  "就快了，找出它的弱點。在戰鬥中，觀察敵人，找到攻擊的最佳時機。",
  "就是現在，放心交給身體吧，使出那招！",
];

/** 法師考驗：依序詠唱的元素。最後一步通過考驗，玩家不再詠唱。 */
const MAGE_STEPS = [
  {
    element: "fire",
    chant: "烈火之力，燃盡一切。火焰之歌，在我手中吟唱。",
    teacherLine: "很好～趕緊接著詠唱土元素",
  },
  {
    element: "earth",
    chant: "大地之靈，凝結於我。堅如磐石，力不可擋。",
    teacherLine: "沒錯！再來是水元素",
  },
  {
    element: "water",
    chant: "激流之力，潮汐之音。水氣翻湧，舞動生命之歌。",
    teacherLine: "最後以風元素收尾，完成此次的魔法",
  },
  {
    element: "wind",
    chant: null,
    teacherLine: "很好，你已經掌握了魔法的基本詠唱方式，日後要好好運用元素的特性",
  },
];

const THIEF_LINES = [
  "不錯嘛，找到第一個目標了，繼續找下一個",
  "很好，再找一個目標",
  "幹得不錯，好好活用這個技巧，這就是致命一擊的精隨，日後要好好活用",
];

/** The player's progress. A trial needs one: without it the command fails. */
async function requireProgress(userId: string): Promise<ProgressWithJob> {
  const progress = await MinigameService.findByUserId(userId);
  if (!progress) throw new Error("The player has no minigame progress");
  return progress;
}

function playerSender({ event }: BotContext): Sender {
  const { displayName = "-", pictureUrl = config.get<string>("defaultUserIcon") } = event.source;
  return { name: displayName, iconUrl: pictureUrl };
}

/** Tells the player why when they may not take a trial, except while one is under way. */
async function canAcceptMission(context: MissionContext): Promise<boolean> {
  const { changeJobMission } = context.state;
  const progress = await requireProgress(context.event.source.userId);

  if (progress.job_class_advancement !== 0) {
    await context.replyText(i18n.__("message.rpg.change_job_already"));
    return false;
  }
  if (progress.level < MIN_CHANGE_JOB_LEVEL) {
    await context.replyText(i18n.__("message.rpg.change_job_level_limit"));
    return false;
  }
  return !changeJobMission || !moment().isBefore(changeJobMission.endTime);
}

/**
 * Starts a trial in the bot state.
 * @param alreadyStartedKey the i18n key of the answer when a trial is still under way
 * @returns whether it started; when not, the player has been answered
 */
async function startMission(
  context: MissionContext,
  { job, limit, alreadyStartedKey }: { job: string; limit: number; alreadyStartedKey: string }
): Promise<boolean> {
  const { changeJobMission } = context.state;
  const now = moment();
  if (!(await canAcceptMission(context))) return false;

  if (changeJobMission && now.isBefore(changeJobMission.endTime)) {
    const time = moment(changeJobMission.endTime).diff(now, "seconds");
    await context.replyText(i18n.__(alreadyStartedKey, { time }));
    return false;
  }

  context.setState({
    changeJobMission: {
      job,
      count: 0,
      startTime: now.format(TIME_FORMAT),
      endTime: now.add(10, "minutes").format(TIME_FORMAT),
      limit,
    },
  });
  return true;
}

/** The trial under way at `now`, if there is one. */
function activeMission({ state }: MissionContext, now: Moment): ChangeJobMission | null {
  const { changeJobMission } = state;
  return changeJobMission && !now.isAfter(changeJobMission.endTime) ? changeJobMission : null;
}

export async function startSwordmanJobMission(context: MissionContext): Promise<void> {
  const started = await startMission(context, {
    job: Swordman.key,
    limit: 10,
    alreadyStartedKey: "message.rpg.swordman_job_mission_already_started",
  });
  if (!started) return;

  await context.replyText(i18n.__("message.rpg.swordman_start_job_mission"), {
    sender: systemSender,
  });
  await context.replyFlex("劍士轉職考驗", JobTemplate.swordmanMission);
}

export async function startMageChangeJobMission(context: MissionContext): Promise<void> {
  const started = await startMission(context, {
    job: Mage.key,
    limit: 3,
    alreadyStartedKey: "message.rpg.mage_job_mission_already_started",
  });
  if (!started) return;

  await context.replyText(i18n.__("message.rpg.mage_start_job_mission"), { sender: systemSender });
  await context.replyText(i18n.__("message.rpg.mage_start_job_mission_help"), {
    sender: mageTeacher,
  });
  await context.replyFlex("法師轉職考驗", JobTemplate.mageMission);
}

export async function startThiefChangeJobMission(context: MissionContext): Promise<void> {
  const started = await startMission(context, {
    job: Thief.key,
    limit: 3,
    alreadyStartedKey: "message.rpg.thief_job_mission_already_started",
  });
  if (!started) return;

  await context.replyText(i18n.__("message.rpg.thief_start_job_mission"), { sender: systemSender });
  await context.replyFlex("盜賊轉職考驗", JobTemplate.thiefMission);
  await context.replyText(i18n.__("message.rpg.thief_start_job_mission_help"), {
    sender: thiefTeacher,
  });
}

/** 轉職選單 */
async function showChangeJob(context: CommandContext): Promise<void> {
  const { quoteToken } = context.event.message;
  if (!(await canAcceptMission(context))) return;

  await context.replyText(i18n.__("message.rpg.change_job"), { quoteToken });
  await context.replyFlex("轉職選單", JobTemplate.changeJob);
}

/** 劍士考驗：攻擊一次 */
export async function swordmanAttackTarget(context: MissionContext): Promise<void> {
  const { userId } = context.event.source;
  const mission = activeMission(context, moment());
  // TODO: 檢查是否為冒險者
  if (!mission || mission.count >= mission.limit) return;

  const { count, limit } = mission;
  const isLastHit = count === limit - 1;
  const { level } = await requireProgress(userId);
  const attacker = count < 5 ? new Adventurer({ level }) : new Swordman({ level });
  let damage = attacker.attack();

  const player = playerSender(context);
  const line = SWORDMAN_LINES[count] ?? "錯誤：請回報管理員";

  if (isLastHit) {
    await context.replyText(line, { sender: swordmanTeacher });
    await context.replyText("震地斬擊！", { sender: player });
    await context.replyText("你成功的通過了劍士轉職考驗！", { sender: systemSender });
    damage *= 10;

    // 清除任務狀態
    context.setState({ changeJobMission: null });

    // 更新職業
    await MinigameService.changeUserJob(userId, Swordman.key);
  }

  await context.replyText(`造成了 ${String(damage)} 點傷害！(${String(count + 1)} / 10)`, {
    sender: player,
  });
  if (!isLastHit) await context.replyText(line, { sender: swordmanTeacher });

  context.setState({ changeJobMission: { ...mission, count: count + 1 } });
}

/** 法師考驗：詠唱一個元素，順序不對則沒有反應 */
export async function mageUseElement(
  context: MissionContext,
  { payload }: { payload: { element?: string } }
): Promise<void> {
  const mission = activeMission(context, moment());
  if (!mission) return;

  const step = MAGE_STEPS[mission.count];
  if (step === undefined || step.element !== payload.element) return;

  if (step.chant !== null) {
    context.setState({ changeJobMission: { ...mission, count: mission.count + 1 } });
    await context.replyText(step.chant, { sender: playerSender(context) });
    await context.replyText(step.teacherLine, { sender: mageTeacher });
    return;
  }

  await context.replyText(step.teacherLine, { sender: mageTeacher });
  await context.replyText("你成功的通過了法師轉職考驗！", { sender: systemSender });

  // 清除任務狀態
  context.setState({ changeJobMission: null });

  // 更新職業
  await MinigameService.changeUserJob(context.event.source.userId, Mage.key);
}

/** 盜賊考驗：找到一個錢包，重複的不算 */
export async function thiefSteal(
  context: MissionContext,
  { payload }: { payload: { id: number } }
): Promise<void> {
  const mission = activeMission(context, moment());
  if (!mission) return;

  const { package: found = [] } = mission;
  const line = THIEF_LINES[found.length];
  if (line === undefined || found.includes(payload.id)) return;

  context.setState({ changeJobMission: { ...mission, package: [...found, payload.id] } });
  await context.replyText(line, { sender: thiefTeacher });
  if (found.length < THIEF_LINES.length - 1) return;

  await context.replyText("你成功的通過了盜賊轉職考驗！", { sender: systemSender });

  // 清除任務狀態
  context.setState({ changeJobMission: null });

  // 更新職業
  await MinigameService.changeUserJob(context.event.source.userId, Thief.key);
}

/** swordman / thief 不留效果，由 WorldBossEffectService 決定，不在這裡判斷職業。 */
function effectLine(jobKey: string, damage: number): string {
  switch (WorldBossEffectService.effectTypeLeftBy(jobKey, damage)) {
    case null:
      return "攻擊後不會留下任何效果。";
    case "banner":
      return "攻擊後會留下「鼓舞」效果：其他玩家接力消耗後，你和對方都能額外拿到分數，但不會增加傷害。";
    case "seal":
      return "攻擊後會留下「魔力刻印」效果：其他玩家接力消耗後可以疊加傷害，你也會額外拿到分數。";
  }
}

/**
 * `#我的職業` — answers "what job am I" and "why do damage numbers differ", the two
 * most common player questions. Public-facing but personal-scoped (only the caller's
 * own job/level/skill), so it is safe to reply directly rather than to a group board.
 *
 * Deliberately excludes quota, EXP, season score and ranking — those are personal
 * progress and belong in LIFF, not a chat reply (see CLAUDE.md group message rules).
 */
export async function showMyJob(context: BotContext): Promise<void> {
  const progress = await MinigameService.findByUserId(context.event.source.userId);
  const level = Math.max(progress?.level ?? 1, 1);
  const jobKey = progress?.job_key ?? Adventurer.key;
  const jobName = progress?.job_name ?? "冒險者";

  const character = RPGCharacterService.make(jobKey, { level });
  const { name, cost, rate, criticalRate } = character.skillOne;

  const lines = [
    `職業：${jobName}（等級 ${String(level)}）`,
    `技能：${name}，消耗 ${String(cost)} 點，造成 ${String(rate)} 倍傷害`,
    effectLine(jobKey, character.getStandardDamage()),
    "",
    "攻擊數值為什麼有高有低：",
    "・等級是主要因素，基礎傷害 = 等級的平方 + 等級 × 10",
    "・再乘上各職業的技能倍率",
    "・同一個人每次攻擊會有 ±10% 的熟練度浮動",
    ...(criticalRate === undefined
      ? []
      : [`・有 ${String(criticalRate)}% 機率觸發暴擊，造成更高倍率傷害`]),
  ];

  await context.replyText(lines.join("\n"));
}

export const router = [
  command("job_change", /^[.#/](轉職)$/, showChangeJob),
  command("job_status", /^[.#/](我的職業)$/, showMyJob),
];
