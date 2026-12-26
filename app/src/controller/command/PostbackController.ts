import { route, router, withProps, type BotAction } from "../../lib/bot";
import { claimPostback } from "../../service/command/PostbackGuardService";
import { DefaultLogger } from "../../util/logger";
import { fieldsOf } from "../../util/requestBody";
import * as JankenController from "../janken/JankenController";
import * as JobController from "../job/JobController";
import * as MarketController from "../market/MarketController";
import * as WorldBossController from "../worldboss/WorldBossController";
import { tracked } from "../common/tracked";

/** What this controller uses of the bot context. */
interface BotContext {
  event: {
    isPayload: boolean;
    payload: string | null;
    source: { type: string; userId?: string };
  };
}

/** 按鈕（postback）的動作分派 */
export async function HandlePostback(
  context: BotContext,
  { next }: { next: BotAction }
): Promise<unknown> {
  if (!context.event.isPayload) return next;

  try {
    const payload = fieldsOf(JSON.parse(String(context.event.payload)));
    const { action, cooldown } = payload;
    const { type, userId = "" } = context.event.source;
    // 每個按鈕都是玩家的動作，認不出玩家就不處理
    if (userId === "") return next;

    const isPrivateAction = (expectedAction: string): boolean =>
      type === "user" && action === expectedAction;

    // 預設每位使用者 1 秒內不能連續重複動作，payload 可指定別的秒數
    const isClaimed = await claimPostback(
      userId,
      String(action),
      typeof cooldown === "number" ? cooldown : 1
    );
    if (!isClaimed) return undefined;

    return router([
      route(
        () => action === "janken",
        tracked("janken_decide", withProps(JankenController.decide, { payload }))
      ),
      route(
        () => action === "worldBossAttack",
        tracked("worldboss_attack", withProps(WorldBossController.attackOnBoss, { payload }))
      ),
      route(
        () => action === "challenge",
        tracked("janken_challenge_accept", withProps(JankenController.challenge, { payload }))
      ),
      route(
        () => action === "confirmTransfer",
        tracked("market_transfer_confirm", withProps(MarketController.doTransfer, { payload }))
      ),
      route(
        () => isPrivateAction("startSwordmanChangeJobMission"),
        tracked("job_swordman_start", withProps(JobController.startSwordmanJobMission, { payload }))
      ),
      route(
        () => isPrivateAction("swordmanChangeJobMission"),
        tracked("job_swordman_play", withProps(JobController.swordmanAttackTarget, { payload }))
      ),
      route(
        () => isPrivateAction("startMageChangeJobMission"),
        tracked("job_mage_start", withProps(JobController.startMageChangeJobMission, { payload }))
      ),
      route(
        () => isPrivateAction("mageChangeJobMission"),
        tracked("job_mage_play", withProps(JobController.mageUseElement, { payload }))
      ),
      route(
        () => isPrivateAction("startThiefChangeJobMission"),
        tracked("job_thief_start", withProps(JobController.startThiefChangeJobMission, { payload }))
      ),
      route(
        () => isPrivateAction("thiefChangeJobMission"),
        tracked("job_thief_play", withProps(JobController.thiefSteal, { payload }))
      ),
      route("*", next),
    ]);
  } catch (e) {
    DefaultLogger.error("HandlePostback failed", e);
    return next;
  }
}
