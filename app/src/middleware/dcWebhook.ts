import * as GroupConfigService from "../service/group/GroupConfigService";
import * as discord from "../util/discord";
import type { WebhookMessage } from "../util/discord";
import { DefaultLogger } from "../util/Logger";

/** What this middleware uses of the bot context. */
interface BotContext {
  event: {
    isText: boolean;
    source: { type: string; groupId?: string; userId?: string };
    message: { text: string };
  };
  state: {
    userDatas: Partial<Record<string, { displayName?: string | null; pictureUrl?: string | null }>>;
  };
}

const DEFAULT_AVATAR = "https://i.imgur.com/C9szJ1u.png";

/** Mirrors the text messages of a group to the Discord webhook it is bound to. */
export async function transfer(
  context: BotContext,
  { next }: { next?: unknown }
): Promise<unknown> {
  const { groupId, type } = context.event.source;
  if (type !== "group" || groupId === undefined) return next;
  if (!context.event.isText) return next;

  const webhook = await GroupConfigService.getDiscordWebhook(groupId);
  if (webhook === null || !/discord.com\/api\/webhooks\/([^/]+)\/([^/]+)/.test(webhook)) {
    return next;
  }

  mirror(groupId, webhook, toDiscordMessage(context)).catch((error: unknown) => {
    DefaultLogger.error("[discord] unbinding the webhook failed", error);
  });

  return next;
}

async function mirror(groupId: string, webhook: string, message: WebhookMessage): Promise<void> {
  const isSent = await discord.webhook.send(webhook, message);
  // 發送失敗，清除此群組的Webhook
  if (!isSent) await GroupConfigService.removeDicordWebhook(groupId);
}

function toDiscordMessage({ event, state }: BotContext): WebhookMessage {
  const user = state.userDatas[String(event.source.userId)];
  const picture = user?.pictureUrl ?? "";
  return {
    content: event.message.text,
    username: user && `${String(user.displayName)} - From Line`,
    avatar_url: user && (picture === "" ? DEFAULT_AVATAR : picture),
  };
}
