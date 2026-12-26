import moment from "moment";
import * as SubscribeCard from "../../model/subscription/SubscribeCard";
import type { CardKey } from "../../model/subscription/SubscribeCard";
import * as SubscribeJobLog from "../../model/subscription/SubscribeJobLog";
import * as SubscribeUser from "../../model/subscription/SubscribeUser";
import { transaction } from "../../model/queryBuilder";
import { CustomLogger } from "../../util/logger";
import * as StoneLedgerService from "../stone/StoneLedgerService";
import * as SubscriptionService from "../subscription/SubscriptionService";

const CARD_KEYS: readonly CardKey[] = [
  SubscribeCard.key.month,
  SubscribeCard.key.season,
  SubscribeCard.key.month_plus,
];

/** 發放今天還沒領到的每日配給，逐一卡種、逐一玩家；同一天重跑不會重複發。 */
export async function grantDailyRations(): Promise<void> {
  for (const key of CARD_KEYS) {
    await grantForCard(key);
  }
}

async function grantForCard(key: CardKey): Promise<void> {
  const users = await SubscribeUser.getDailyRation({ key, now: moment() });

  if (users.length === 0) {
    CustomLogger.info(`No user to handle for key: ${key}`);
    return;
  }

  const card = await SubscribeCard.findByKey(key);

  if (!card) {
    CustomLogger.error(`No card found for key: ${key}`);
    return;
  }

  const effect = SubscriptionService.parseEffects(card.effects)
    .filter(SubscriptionService.isEffect)
    .find(item => item.type === "daily_ration");

  if (!effect) {
    CustomLogger.error("No daily ration effect found");
    return;
  }

  // effects is JSON: tolerate a numeric string, the 帳本 only takes integers.
  const rewardCount = Number(effect.value ?? 0);

  if (rewardCount === 0) {
    CustomLogger.error("No reward count found");
    return;
  }

  const type = SubscribeJobLog.type[`${key}_daily_ration`];

  for (const { user_id: userId } of users) {
    try {
      // The job-log row and the 分錄 commit together: a retry after a crash cannot grant twice.
      await transaction(async trx => {
        await SubscribeJobLog.insert({ user_id: userId, type }, trx);
        await StoneLedgerService.grant({
          userId,
          amount: rewardCount,
          kind: "daily_ration",
          ref: key,
          trx,
        });
      });

      CustomLogger.info(`User ${userId} handled`);
    } catch (error) {
      CustomLogger.error(`User ${userId} handle failed`);
      CustomLogger.error(error);
    }
  }
}
