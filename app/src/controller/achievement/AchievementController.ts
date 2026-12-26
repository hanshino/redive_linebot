import * as AchievementEngineService from "../../service/achievement/AchievementEngineService";
import * as AchievementService from "../../service/achievement/AchievementService";
import * as AchievementTemplate from "../../templates/achievement/Achievement";
import { command } from "../common/tracked";

/** What these commands use of the bot context. */
interface BotContext {
  event: { source: { userId: string; displayName?: string } };
  replyText: (message: string) => Promise<unknown>;
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

function nameOr(displayName: string | undefined, fallback: string): string {
  return displayName === undefined || displayName === "" ? fallback : displayName;
}

async function showAchievements(context: BotContext): Promise<unknown> {
  const { userId, displayName } = context.event.source;
  const summary = await AchievementEngineService.getUserSummary(userId);

  if (summary.unlocked === 0 && summary.nearCompletion.length === 0) {
    return await context.replyText(AchievementTemplate.generateNoDataText());
  }

  const flex = AchievementTemplate.generateSummaryFlex({ ...summary, displayName });
  const name = nameOr(displayName, "玩家");
  return await context.replyFlex(
    `${name} 的成就：已解鎖 ${String(summary.unlocked)} / ${String(summary.total)}`,
    flex
  );
}

async function showTitles(context: BotContext): Promise<unknown> {
  const { userId, displayName } = context.event.source;
  const titles = await AchievementService.listTitles(userId);

  if (titles.length === 0) {
    return await context.replyText(AchievementTemplate.generateNoTitlesText());
  }

  const flex = AchievementTemplate.generateTitlesFlex(titles);
  const name = nameOr(displayName, "玩家");
  return await context.replyFlex(`${name} 的稱號（共 ${String(titles.length)} 個）`, flex);
}

export const router = [command("achievement", /^[.#/](成就|achievement|adv)$/, showAchievements)];

export const titleRouter = [command("title", /^[.#/](稱號|title)$/, showTitles)];

export const adminRouter = [];
