import * as CustomerOrder from "../model/application/CustomerOrder";
import * as Guild from "../model/application/Guild";
import * as GuildConfig from "../model/application/GuildConfig";
import { transaction } from "../model/queryBuilder";
import { CustomLogger } from "../util/Logger";

function daysAgo(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
}

function monthsAgo(months: number): Date {
  const date = new Date();
  date.setMonth(date.getMonth() - months);
  return date;
}

/** Deletes what was closed, left or disabled long enough ago, and commands nobody uses. */
export async function runDailyCleanup(): Promise<void> {
  await Promise.all([
    CustomerOrder.deleteDisabledBefore(daysAgo(3)),
    deleteUnusedOrders(),
    deleteClosedGuilds(),
    deleteLeftMembers(),
  ]);
}

async function deleteUnusedOrders(): Promise<void> {
  const count = await CustomerOrder.deleteUnusedSince(monthsAgo(2));
  CustomLogger.info({ message: `已將 ${String(count)} 個不常用指令標記刪除`, alert: true });
}

async function deleteClosedGuilds(): Promise<void> {
  const guildIds = await Guild.listClosedBefore(daysAgo(7));
  if (guildIds.length === 0) {
    CustomLogger.info({ message: "沒有關閉的群組需要清除", alert: true });
    return;
  }

  const records = await transaction(async trx => {
    const guilds = await Guild.deleteGuilds(guildIds, trx);
    const members = await Guild.deleteMembersOf(guildIds, trx);
    const configs = await GuildConfig.deleteConfigs(guildIds, trx);
    const orders = await CustomerOrder.deleteBySources(guildIds, trx);
    return [
      `刪除了 ${String(guilds)} 個群組`,
      `刪除了 ${String(members)} 個群組會員資料`,
      `刪除了 ${String(configs)} 個群組設定`,
      `刪除了 ${String(orders)} 個群組自訂指令`,
    ];
  });

  CustomLogger.info({ message: records.join("\n"), alert: true });
}

async function deleteLeftMembers(): Promise<void> {
  const count = await Guild.deleteMembersLeftBefore(daysAgo(7));
  CustomLogger.info({ message: `清除了 ${String(count)} 退出成員資料` });
}
