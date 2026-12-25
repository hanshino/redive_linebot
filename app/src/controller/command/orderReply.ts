import { listCharacters } from "../../service/character/CharacterService";
import * as OrderTemplate from "../../templates/command/Order";
import type { OrderReply, Sender } from "../../templates/command/Order";

/** What answering a custom or global command uses of the bot context. */
export interface ReplyContext {
  event: { source: { userId?: string } };
  state: {
    /** The sender the group set for the bot. */
    sender?: Sender | null;
    userDatas: Partial<Record<string, { displayName?: string | null }>>;
  };
  reply: (messages: object[]) => unknown;
}

/** Answers with the replies of a command, as the command's own sender when it has one. */
export async function send(
  context: ReplyContext,
  replies: readonly OrderReply[],
  { name, iconUrl }: { name: string | null; iconUrl: string | null }
): Promise<void> {
  const { state, event } = context;
  const user = state.userDatas[String(event.source.userId)];
  const messages = OrderTemplate.buildMessages(replies, {
    sender: name === null && iconUrl === null ? (state.sender ?? {}) : { name, iconUrl },
    userName: user ? String(user.displayName) : "路人甲",
    characters: listCharacters(),
  });
  if (messages.length > 0) await context.reply(messages);
}
