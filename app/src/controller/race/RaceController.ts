import * as RaceBoardService from "../../service/race/RaceBoardService";
import * as RaceService from "../../service/race/RaceService";
import { generateRaceCarousel } from "../../templates/race/Race";
import { notifyUnlocks } from "../achievement/unlockNotice";
import { command } from "../command/tracked";

/** What these commands use of the bot context. */
interface BotContext {
  event: { source: { userId: string; groupId?: string } };
  replyText: (message: string) => Promise<unknown>;
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

async function showRaceStatus(context: BotContext): Promise<void> {
  const { races, recentFinished } = await RaceBoardService.getBoard();
  if (races.length === 0 && recentFinished.length === 0) {
    await context.replyText("目前沒有進行中的比賽，請等待下一場開賽！");
    return;
  }

  const flexMessage = generateRaceCarousel(races, recentFinished);
  await context.replyFlex(flexMessage.altText, flexMessage.contents);
}

async function placeBet(
  context: BotContext,
  { match }: { match: RegExpMatchArray }
): Promise<void> {
  const { userId } = context.event.source;
  const lane = parseInt(String(match[1]), 10);
  const amount = parseInt(String(match[2]), 10);

  const race = await RaceBoardService.getOpenRace();
  if (!race) {
    await context.replyText("目前沒有開放下注的比賽！");
    return;
  }

  const target = race.runners.find(r => r.lane === lane);
  if (!target) {
    const names = race.runners.map(r => `${String(r.lane)}. ${r.character_name}`).join("\n");
    await context.replyText(`找不到角色編號 ${String(lane)}，本場參賽角色:\n${names}`);
    return;
  }

  const result = await RaceService.placeBet(userId, race.id, target.id, amount);
  if (!result.success) {
    await context.replyText(result.error);
    return;
  }

  await notifyUnlocks(context, userId, result.unlocked);

  const odds = await RaceService.getOdds(race.id);
  const targetOdds = odds.find(o => o.runnerId === target.id);
  await context.replyText(
    `✅ 成功下注 ${String(amount)} 女神石在 ${String(target.lane)}號「${target.character_name}」！\n` +
      `目前賠率: ${targetOdds ? targetOdds.odds : "-"}x`
  );
}

async function placeBetHelp(context: BotContext): Promise<void> {
  await context.replyText(
    "📋 下注指令說明\n" +
      "格式：.賽跑下注 {角色編號} {金額}\n" +
      "範例：.賽跑下注 1 500\n\n" +
      "輸入 .賽跑 查看目前比賽及角色編號"
  );
}

function betLine(bet: { character_name: string; amount: number; payout: number | null }): string {
  const stake = `${bet.character_name} | ${String(bet.amount)} 石`;
  if (bet.payout === null) return `⏳ ${stake}`;
  return bet.payout > 0 ? `🏆 ${stake} → +${String(bet.payout)}` : `❌ ${stake} → 未中獎`;
}

async function showBetHistory(context: BotContext): Promise<void> {
  const { userId } = context.event.source;
  const recentBets = await RaceBoardService.getLatestBets(userId, 10);

  if (recentBets.length === 0) {
    await context.replyText("你還沒有下注紀錄！");
    return;
  }

  const lines = recentBets.map(bet => `${betLine(bet)}\n`);
  await context.replyText(`🏇 最近下注紀錄:\n\n${lines.join("")}`);
}

export const router = [
  command("race_status", /^[.#/](賽跑)$/i, showRaceStatus),
  command("race_bet_manual", /^[.#/]賽跑下注\s*$/i, placeBetHelp),
];

export const playerRouter = [
  command("race_bet", /^[.#/]賽跑下注\s*(\d+)\s+(\d+)$/i, placeBet),
  command("race_history", /^[.#/](賽跑紀錄)$/i, showBetHistory),
];
