import * as GlobalOrderService from "../../service/GlobalOrderService";
import type { GlobalOrder } from "../../service/GlobalOrderService";
import { randomItem } from "../../util/random";
import { recordSign } from "../../util/traffic";
import * as umami from "../../util/umami";
import { send, type ReplyContext } from "./orderReply";

interface BotContext extends ReplyContext {
  event: {
    isText: boolean;
    message: { text: string };
    source: { type: string; userId?: string; groupId?: string };
  };
  state: ReplyContext["state"] & { guildConfig: { GlobalOrder?: string } };
}

/** The commands `message` triggers: an exact match goes before a keyword in the text. */
function matchingOrders(orders: readonly GlobalOrder[], message: string): GlobalOrder[] {
  const exact = orders.filter(
    ({ order, touchType }) => touchType === "1" && order.toUpperCase() === message.toUpperCase()
  );
  if (exact.length > 0) return exact;
  return orders.filter(({ order, touchType }) => touchType === "2" && message.includes(order));
}

export async function GlobalOrderBase(
  context: BotContext,
  { next }: { next: unknown }
): Promise<unknown> {
  if (!context.event.isText) return next;
  if (context.state.guildConfig.GlobalOrder !== "Y") return next;

  const orders = await GlobalOrderService.fetchAllData();
  const chosen = randomItem(matchingOrders(orders, context.event.message.text));
  if (!chosen) return next;

  recordSign("GlobalOrder");
  umami.track("global_order_hit", "/bot/application/global_order", umami.getSourceData(context));
  await send(context, chosen.replyDatas, {
    name: chosen.senderName,
    iconUrl: chosen.senderIcon,
  });
  return undefined;
}
