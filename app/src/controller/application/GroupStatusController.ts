import {
  generateGroupConfigText,
  generateGroupStatusBubble,
} from "../../templates/application/Group/line";
import type { GroupSummary, GroupSwitches } from "../../templates/application/Group/line";
import { getLiffUri } from "../../templates/common";

/** What these commands use of the bot context. They are mounted for group events only. */
interface GroupContext {
  event: { source: { groupId: string } };
  state: { groupDatas: GroupSummary; guildConfig: GroupSwitches };
  replyText: (message: string) => Promise<unknown>;
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

export async function showGroupStatus(context: GroupContext): Promise<void> {
  const group = context.state.groupDatas;
  const name = group.groupName === undefined || group.groupName === "" ? "群組" : group.groupName;
  const bubble = generateGroupStatusBubble({
    groupId: context.event.source.groupId,
    group,
    liffUri: getLiffUri("default"),
  });
  await context.replyFlex(`${name} 群組管理`, bubble);
}

export async function showGroupConfig(context: GroupContext): Promise<void> {
  const { groupDatas, guildConfig } = context.state;
  await context.replyText(generateGroupConfigText(groupDatas, guildConfig));
}
