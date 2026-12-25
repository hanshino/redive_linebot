import { getClient } from "../../lib/bot";

export interface MemberProfile {
  displayName: string | undefined;
  pictureUrl: string | undefined;
}

const lineClient: unknown = getClient("line");

/** Calls a lookup of the LINE client, which is still JavaScript. */
async function lookUp(method: string, ...ids: (string | undefined)[]): Promise<object> {
  const lookup: unknown =
    typeof lineClient === "object" && lineClient !== null
      ? Reflect.get(lineClient, method)
      : undefined;
  if (typeof lookup !== "function") throw new TypeError(`The LINE client has no ${method}`);
  const found: unknown = await Reflect.apply(lookup, lineClient, ids);
  return typeof found === "object" && found !== null ? found : {};
}

/** What LINE has on a group member right now. Rejects when LINE cannot return it. */
export async function memberProfile(
  groupId: string | undefined,
  userId: string
): Promise<MemberProfile> {
  const { displayName, pictureUrl }: { displayName?: unknown; pictureUrl?: unknown } = await lookUp(
    "getGroupMemberProfile",
    groupId,
    userId
  );
  return {
    displayName: typeof displayName === "string" ? displayName : undefined,
    pictureUrl: typeof pictureUrl === "string" ? pictureUrl : undefined,
  };
}

/** The member's profile, or null when LINE cannot return it. */
export async function memberProfileOrNull(
  groupId: string | undefined,
  userId: string
): Promise<MemberProfile | null> {
  return await memberProfile(groupId, userId).catch(() => null);
}

/** The group's name, or null when LINE cannot return it. */
export async function groupNameOrNull(groupId: string): Promise<string | null> {
  try {
    const { groupName }: { groupName?: unknown } = await lookUp("getGroupSummary", groupId);
    return typeof groupName === "string" && groupName !== "" ? groupName : null;
  } catch {
    return null;
  }
}
