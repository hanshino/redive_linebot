import axios from "axios";
import { redis } from "../util/redis";
import { redisKeys } from "../util/redisKeys";
import { getClient } from "./bot";

interface MemberProfileClient {
  getGroupMemberProfile: (groupId: string, userId: string) => Promise<unknown>;
}

export interface Mentionee {
  index: number;
  length: number;
}

const token = process.env["LINE_ACCESS_TOKEN"];
const apiURL = "https://api.line.me/v2";
const lineClient: unknown = getClient("line");

/** The cached JSON under `key`, or what `load` returns, which is then cached. */
async function cached(
  key: string,
  seconds: number,
  load: () => Promise<unknown>
): Promise<unknown> {
  const cache = await redis.get(key);
  if (cache !== null) {
    const hit: unknown = JSON.parse(cache);
    return hit;
  }
  const value = await load();
  void redis.set(key, JSON.stringify(value), { expiration: { type: "EX", value: seconds } });
  return value;
}

export const getGroupSummary = (groupId: string): Promise<unknown> =>
  cached(redisKeys.lineGroupSummary(groupId), 60, () => doGet(`/bot/group/${groupId}/summary`));

export const getGroupCount = (groupId: string): Promise<unknown> =>
  cached(redisKeys.lineGroupCount(groupId), 60, () => doGet(`/bot/group/${groupId}/members/count`));

export const getGroupMemberProfile = (groupId: string, userId: string): Promise<unknown> =>
  cached(redisKeys.lineMemberProfile(groupId, userId), 60 * 60, async () => {
    if (!canLookUpMembers(lineClient)) throw new TypeError("The LINE client has no member lookup");
    return await lineClient.getGroupMemberProfile(groupId, userId);
  });

/** The member as LINE lists them now, never from the cache. Rejects when they are not in the group. */
export const fetchGroupMember = (groupId: string, userId: string): Promise<unknown> =>
  doGet(`/bot/group/${groupId}/member/${userId}`);

function canLookUpMembers(client: unknown): client is MemberProfileClient {
  return (
    typeof client === "object" &&
    client !== null &&
    "getGroupMemberProfile" in client &&
    typeof client.getGroupMemberProfile === "function"
  );
}

/** 去除訊息內 tag 別人的姓名 */
export const trimMentionees = (text: string, mentionees: readonly Mentionee[]): string => {
  let result = text;
  mentionees.forEach(mention => {
    const remove = result.substring(mention.index, mention.index + mention.length);
    result = result.replace(remove, "");
  });
  return result.trim();
};

/** 取出訊息內的標記對象姓名 */
export const getMentionName = (text: string, mention: Mentionee): string =>
  text.substring(mention.index, mention.index + mention.length).replace("@", "");

async function doGet(path: string): Promise<unknown> {
  const { data } = await axios.get<unknown>(`${apiURL}${path}`, {
    headers: { Authorization: `Bearer ${String(token)}` },
  });
  return data;
}
