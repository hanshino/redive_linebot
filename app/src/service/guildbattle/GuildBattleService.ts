import { getGroupMemberProfile } from "../../lib/line";
import * as Guild from "../../model/group/Guild";
import * as BattleFinish from "../../model/guildbattle/GuildBattleFinish";
import type { BattleDay } from "../../model/guildbattle/GuildBattleFinish";
import * as BattleConfigModel from "../../model/guildbattle/GuildBattleConfig";
import type { BattleConfig } from "../../model/guildbattle/GuildBattleConfig";
import { transaction } from "../../model/queryBuilder";
import { DefaultLogger } from "../../util/Logger";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { fieldsOf } from "../../util/requestBody";
import * as GuildSessionService from "../group/GuildSessionService";

const CONFIG_SECONDS = 15 * 60;
const LIST_COOLDOWN_SECONDS = 30;
/** 戰隊的一天從早上五點開始 */
const DAY_START_HOUR = 5;
const UNKNOWN_NAME = "路人甲";

export interface MemberFinish {
  userId: string;
  isSignin: boolean;
  createDTM?: Date;
}

export type MemberMonth = Readonly<Record<string, unknown>> & {
  guildId: string;
  userId: string;
  /** Days of the month the member reported on. */
  signDates: number[];
};

const dayText = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].join("-");

/** 取得某個時間點所屬的戰隊日 */
function battleDayOf(time: Date): BattleDay {
  const start = new Date(time);
  const end = new Date(time);
  if (time.getHours() < DAY_START_HOUR) start.setDate(start.getDate() - 1);
  else end.setDate(end.getDate() + 1);
  return { start: `${dayText(start)} 05:00:00`, end: `${dayText(end)} 04:59:59` };
}

/** 回報今日出完三刀；同一天只記一筆. A failure is only logged: the caller is not told. */
export async function setFinishBattle(groupId: string, userId: string): Promise<void> {
  const today = battleDayOf(new Date());
  try {
    await transaction(async trx => {
      if (await BattleFinish.hasFinished(groupId, userId, today, trx)) return;
      await BattleFinish.insertFinish(groupId, userId, trx);
    });
  } catch (error) {
    DefaultLogger.error("[guild-battle] finish report failed", error);
  }
}

/** 清除今日的回報 */
export async function resetFinishBattle(groupId: string, userId: string): Promise<void> {
  await BattleFinish.deleteFinish(groupId, userId, battleDayOf(new Date()));
}

/** 群組每位成員在 `time` 那個戰隊日是否已出完三刀 */
export async function getFinishList(groupId: string, time: Date): Promise<MemberFinish[]> {
  const members = await Guild.fetchGuildMembers(groupId);
  const reports = await BattleFinish.getDayFinishList(groupId, battleDayOf(time));
  return members.map(({ userId }) => {
    const report = reports.find(row => row.userId === userId);
    return { userId, isSignin: report !== undefined, ...report };
  });
}

/** Whether the group may list its reports now: at most once every 30 seconds. */
export async function claimFinishList(groupId: string): Promise<boolean> {
  const key = redisKeys.guildBattleListCooldown(groupId);
  if ((await redis.get(key)) !== null) return false;
  void redis.set(key, "1", { expiration: { type: "EX", value: LIST_COOLDOWN_SECONDS } });
  return true;
}

/** Adds the name each member has in the group. */
export async function nameMembers(
  groupId: string,
  members: readonly MemberFinish[]
): Promise<(MemberFinish & { displayName: string })[]> {
  return await Promise.all(
    members.map(async member => {
      const profile: unknown = await getGroupMemberProfile(groupId, member.userId).catch(
        () => null
      );
      const { displayName } = fieldsOf(profile);
      const isNamed = typeof displayName === "string" && displayName !== "";
      return { ...member, displayName: isNamed ? displayName : UNKNOWN_NAME };
    })
  );
}

/**
 * 群組三刀簽到表：每位成員在該月份回報過的日子
 * @param month 1-12
 */
export async function getMonthSigninList(
  groupId: string,
  month: number,
  year: number
): Promise<MemberMonth[]> {
  const [members, reports] = await Promise.all([
    Guild.fetchGuildMembers(groupId),
    BattleFinish.getMonthFinishList(groupId, month, year),
  ]);

  // 回報後才離開群組的人不在成員名單裡，略過
  const signDates = new Map<string, Set<number>>(members.map(({ userId }) => [userId, new Set()]));
  for (const { userId, createDTM } of reports) {
    const date = new Date(createDTM);
    date.setHours(date.getHours() - DAY_START_HOUR);
    signDates.get(userId)?.add(date.getDate());
  }

  return await Promise.all(
    members.map(async member => {
      const profile: unknown = await getGroupMemberProfile(member.guildId, member.userId).catch(
        () => ({ displayName: UNKNOWN_NAME, userId: member.userId })
      );
      return {
        ...fieldsOf(profile),
        ...member,
        signDates: [...(signDates.get(member.userId) ?? [])],
      };
    })
  );
}

function isBattleConfig(value: unknown): value is BattleConfig {
  const { notifyToken, signMessage } = fieldsOf(value);
  return typeof notifyToken === "string" && typeof signMessage === "string";
}

/** 取設定檔，無資料就新增 */
export async function getConfig(groupId: string): Promise<BattleConfig> {
  const cached = await redis.get(redisKeys.guildBattleConfig(groupId));
  if (cached !== null) {
    const hit: unknown = JSON.parse(cached);
    if (isBattleConfig(hit)) return hit;
  }

  let config: BattleConfig | undefined = await BattleConfigModel.findConfig(groupId);
  if (!config) {
    config = {
      notifyToken: "",
      signMessage: "我報名了 *{week}周{boss}王* ，{statusText}\n傷害：{damage}\n備註：{comment}",
    };
    BattleConfigModel.insertConfig(groupId, config).catch((error: unknown) => {
      DefaultLogger.error("[guild-battle] config insert failed", error);
    });
  }

  await redis.set(redisKeys.guildBattleConfig(groupId), JSON.stringify(config), {
    expiration: { type: "EX", value: CONFIG_SECONDS },
  });
  return config;
}

/** Changes the given settings. Returns whether the group has any to change. */
export async function writeConfig(
  groupId: string,
  changes: Partial<BattleConfig>
): Promise<boolean> {
  await GuildSessionService.clearLineSession(groupId);
  return await BattleConfigModel.updateConfig(groupId, changes);
}
