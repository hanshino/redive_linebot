import * as AdminService from "../service/system/AdminService";
import * as GroupConfigService from "../service/group/GroupConfigService";

/** What this middleware uses of the bot context. */
interface BotContext {
  platform: string;
  event: {
    source:
      { type: "user"; userId: string } | { type: "group"; groupId: string } | { type: "room" };
  };
  state: { isAdmin?: boolean };
  setState: (patch: object) => void;
}

/**
 * 將群組設定檔寫入Session
 */
export async function config(context: BotContext, props: { next?: unknown }): Promise<unknown> {
  if (context.platform !== "line") return props.next;

  const { source } = context.event;

  if (source.type === "user" && context.state.isAdmin === undefined) {
    context.setState({ isAdmin: await AdminService.isAdmin(source.userId) });
  }

  if (source.type !== "group") return props.next;

  // 每次事件都重新取（兩端皆走 Redis 快取，寫入時即時 invalidate），
  // 避免 bot session state 把舊的 guildConfig 持久化導致 LIFF 設定不生效。
  const [sender, guildConfig] = await Promise.all([
    GroupConfigService.getSender(source.groupId),
    GroupConfigService.fetchConfig(source.groupId),
  ]);

  context.setState({ sender, guildConfig });

  return props.next;
}
