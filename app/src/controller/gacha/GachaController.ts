import * as GachaBannerService from "../../service/gacha/GachaBannerService";
import * as GachaPoolService from "../../service/gacha/GachaPoolService";
import * as GachaService from "../../service/gacha/GachaService";
import type { DailyDrawResult } from "../../service/gacha/GachaService";
import * as StoneLedger from "../../service/stone/StoneLedger";
import { genActionBubble, getLiffUri } from "../../templates/common";
import * as GachaTemplate from "../../templates/gacha/Gacha";
import { errorInfo } from "../../util/errorInfo";
import * as i18n from "../../util/i18n";
import { DefaultLogger } from "../../util/Logger";
import { time } from "../../util/timing";
import { notifyUnlocks } from "../achievement/unlockNotice";

/** What these commands use of the bot context. */
interface BotContext {
  event: { source: { type: string; userId?: string; groupId?: string } };
  state: { guildConfig: { Gacha?: string } };
  replyText: (message: string) => unknown;
  replyFlex: (altText: string, contents: object) => unknown;
}

interface GachaProps {
  match: { groups?: Readonly<Record<string, string | undefined>> | undefined };
  /** 祈願 */
  pickup?: boolean;
  /** 保證 */
  ensure?: boolean;
  /** 歐洲 */
  europe?: boolean;
}

/** 檢視自己的轉蛋包包 */
export async function showGachaBag(context: BotContext): Promise<void> {
  if (context.state.guildConfig.Gacha === "N") return;
  const bubble = genActionBubble({
    icon: "🎁",
    title: "轉蛋包包",
    subtitle: "管理你的抽卡紀錄",
    url: getLiffUri("tall", "/bag"),
    theme: "indigo",
    cta: "開啟包包",
  });

  await context.replyFlex("轉蛋包包：管理你的抽卡紀錄", bubble);
}

/** 進行轉蛋：公主池先用每日一抽的額度，額度用完或其他池則為不入帳的模擬轉蛋。 */
export async function play(
  context: BotContext,
  { match, pickup = false, ensure = false, europe = false }: GachaProps
): Promise<unknown> {
  const tag = match.groups?.["tag"];
  const { type, groupId, userId = "" } = context.event.source;
  const isGroup = type === "group";

  // Europe banner pre-check for the early-return text; the service resolves the cost itself.
  const activeBanners = await time("gacha.banners", () => GachaBannerService.listActiveBanners());
  const rateUpBanners = activeBanners.filter(b => b.type === "rate_up");

  if (europe && !activeBanners.some(b => b.type === "europe")) {
    return await context.replyText(i18n.__("message.gacha.cross_year_only"));
  }

  if (isGroup && context.state.guildConfig.Gacha === "N") {
    DefaultLogger.info(`${userId} 在群組 ${String(groupId)} 嘗試進行轉蛋，但該群組已關閉轉蛋功能`);
    return;
  }

  // 測試環境中，不進行冷卻時間檢查
  if (
    process.env["NODE_ENV"] === "production" &&
    !(await GachaService.startCooldown(userId, isGroup ? String(groupId) : undefined))
  ) {
    return;
  }

  const pool = await time("gacha.pool", () => GachaPoolService.loadPool(tag));

  // 不包含每日一抽的普通模擬轉蛋
  const normalGacha = async (): Promise<unknown> => {
    const { rewards, rareCount } = GachaService.simulateDraw(pool, { userId, tag, rateUpBanners });
    const bubble = GachaTemplate.generateGachaResult({
      rewards,
      tag,
      rareCount,
      hasCooldown: isGroup,
    });
    return await time("gacha.reply.normal", () =>
      context.replyFlex(`轉蛋結果：${GachaTemplate.formatRareSummary(rareCount)}`, bubble)
    );
  };

  // 非公主轉蛋池，無法進行每日一抽，直接抽完並且發送結果
  if (pool.some(character => Number(character.isPrincess) === 0)) return await normalGacha();

  // 進行每日一抽：額度與女神石是否足夠由 GachaService.runDailyDraw 判斷。
  // 這裡讀的餘額只用來顯示在結果卡上。
  const userOwnStone = await StoneLedger.getBalance(userId);

  let result: DailyDrawResult;
  try {
    result = await time("gacha.runDaily", () =>
      GachaService.runDailyDraw(userId, { tag, pickup, ensure, europe })
    );
  } catch (err) {
    // 今日額度已用完：改成不入帳的模擬轉蛋
    if (err instanceof GachaService.DailyQuotaExhaustedError) return await normalGacha();
    if (err instanceof StoneLedger.InsufficientStoneError) {
      return await context.replyText(i18n.__("message.gacha.not_enough_stone"));
    }
    DefaultLogger.warn(
      `[gacha] runDailyDraw failed for ${userId}: ${String(errorInfo(err).message)}`,
      err
    );
    return await context.replyText(
      i18n.__("message.error_contact_admin", {
        user_id: userId,
        error_key: "gacha_daily: transaction error when insert data",
      })
    );
  }

  const resultBubble = GachaTemplate.generateGachaResult({
    rewards: result.rewards,
    tag,
    rareCount: result.rareCount,
    hasCooldown: isGroup,
  });

  const allCharactersCount = await time("gacha.allChars", () =>
    GachaPoolService.countPrincessCharacters()
  );

  const dailyBubble = GachaTemplate.generateDailyGachaInfo({
    newCharacters: result.newCharacters,
    collectedCount: result.ownCharactersCount + result.newCharacters.length,
    allCount: allCharactersCount,
    ownGodStone: userOwnStone,
    costGodStone: result.godStoneCost,
    gainGodStoneAmount: result.repeatReward,
  });

  await time("gacha.notify", () => notifyUnlocks(context, userId, result.unlocks));

  return await time("gacha.reply.daily", () =>
    context.replyFlex(`每日一抽結果：${GachaTemplate.formatRareSummary(result.rareCount)}`, {
      type: "carousel",
      contents: [dailyBubble, resultBubble],
    })
  );
}
