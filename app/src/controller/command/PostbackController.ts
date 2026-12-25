import { route, router, withProps, type BotAction } from "../../lib/bot";
import { claimPostback } from "../../service/command/PostbackGuardService";
import { DefaultLogger } from "../../util/Logger";
import { fieldsOf } from "../../util/requestBody";
import * as JankenController from "../janken/JankenController";
import * as JobController from "../job/JobController";
import * as MarketController from "../market/MarketController";
import * as WorldBossController from "../worldboss/WorldBossController";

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
      route(() => action === "janken", withProps(JankenController.decide, { payload })),
      route(
        () => action === "worldBossAttack",
        withProps(WorldBossController.attackOnBoss, { payload })
      ),
      route(() => action === "challenge", withProps(JankenController.challenge, { payload })),
      route(
        () => action === "confirmTransfer",
        withProps(MarketController.doTransfer, { payload })
      ),
      route(
        () => isPrivateAction("startSwordmanChangeJobMission"),
        withProps(JobController.startSwordmanJobMission, { payload })
      ),
      route(
        () => isPrivateAction("swordmanChangeJobMission"),
        withProps(JobController.swordmanAttackTarget, { payload })
      ),
      route(
        () => isPrivateAction("startMageChangeJobMission"),
        withProps(JobController.startMageChangeJobMission, { payload })
      ),
      route(
        () => isPrivateAction("mageChangeJobMission"),
        withProps(JobController.mageUseElement, { payload })
      ),
      route(
        () => isPrivateAction("startThiefChangeJobMission"),
        withProps(JobController.startThiefChangeJobMission, { payload })
      ),
      route(
        () => isPrivateAction("thiefChangeJobMission"),
        withProps(JobController.thiefSteal, { payload })
      ),
      route("*", next),
    ]);
  } catch (e) {
    DefaultLogger.error("HandlePostback failed", e);
    return next;
  }
}
