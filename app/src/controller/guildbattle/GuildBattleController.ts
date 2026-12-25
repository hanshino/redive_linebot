import * as GuildBattleService from "../../service/guildbattle/GuildBattleService";
import { generateFinishList } from "../../templates/guildbattle/GuildBattle";

/** What these commands use of the bot context. They are mounted for group events only. */
interface GroupContext {
  event: { source: { groupId: string; userId?: string } };
  state: { userDatas: Partial<Record<string, { displayName?: string | null }>> };
  replyText: (message: string, options: { sender: typeof BATTLE_SENDER }) => unknown;
  replyFlex: (altText: string, contents: object) => unknown;
}

const BATTLE_SENDER = { name: "戰隊秘書", iconUrl: "https://i.imgur.com/NuZZR7Q.jpg" };
const MAX_GUILD_MEMBERS = 50;

function getUserId({ event: { source } }: GroupContext): string {
  if (source.userId === undefined) throw new TypeError("The event has no user id");
  return source.userId;
}

/** 回報戰隊出完三刀，並寫進資料庫 */
export async function reportFinish(context: GroupContext): Promise<void> {
  const userId = getUserId(context);
  const displayName = context.state.userDatas[userId]?.displayName ?? "";
  const userName = displayName === "" ? "路人甲" : displayName;

  await GuildBattleService.setFinishBattle(context.event.source.groupId, userId);
  await context.replyText(`恭喜${userName}今日已成為成功人士(出完三刀)！`, {
    sender: BATTLE_SENDER,
  });
}

/** 將當天回報紀錄刪除 */
export async function reportReset(context: GroupContext): Promise<void> {
  await GuildBattleService.resetFinishBattle(context.event.source.groupId, getUserId(context));
  await context.replyText("吶吶，那你剛剛回報是不是騙我，嘖！\n幫你清除了啦！", {
    sender: BATTLE_SENDER,
  });
}

/** 顯示本月某日（預設今日）的簽到列表 */
export async function showSigninList(
  context: GroupContext,
  { match }: { match: { groups: { date?: string } } }
): Promise<void> {
  const { groupId } = context.event.source;
  const time = new Date();
  const month = time.getMonth();
  const date = match.groups.date ?? String(time.getDate());
  time.setDate(parseInt(date, 10));
  time.setMonth(month);

  const members = await GuildBattleService.getFinishList(groupId, time);
  const signed = members.filter(({ isSignin }) => isSignin).length;

  const refusal = await refusalOf(groupId, { date, signed, total: members.length });
  if (refusal !== null) {
    await context.replyText(refusal, { sender: BATTLE_SENDER });
    return;
  }

  const { altText, contents } = generateFinishList(
    await GuildBattleService.nameMembers(groupId, members)
  );
  await context.replyFlex(altText, contents);
}

/** Why the list is not shown, or null. Only a list that will be shown starts the cooldown. */
async function refusalOf(
  groupId: string,
  { date, signed, total }: { date: string; signed: number; total: number }
): Promise<string | null> {
  if (total > MAX_GUILD_MEMBERS) return "此指令不適用於非戰隊群組（人數超過50人）";
  if (signed === 0) return `${date}號查無任何出刀紀錄！`;
  if (signed === total) return `${date}號全群皆已完成出刀！`;
  if (!(await GuildBattleService.claimFinishList(groupId))) return "此指令限制30秒呼叫一次";
  return null;
}
