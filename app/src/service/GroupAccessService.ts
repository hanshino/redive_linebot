import * as AdminModel from "../model/application/Admin";
import * as GuildModel from "../model/application/Guild";

export interface GroupAccess {
  member: boolean;
  admin: boolean;
}

/**
 * Who may see / manage a LINE group from the web (LIFF) side.
 *
 * - member: the user has an active `guild_members` row (Status = 1) for the group.
 *   That table is maintained by bin/EventDequeue.js (message / memberJoined /
 *   memberLeft events) and audited weekly by WeeklyMemberAudit + ConsumeCleanUpMembers.
 * - admin: may change the group's settings. LINE groups have no admin/owner role
 *   (the Messaging API exposes none, and every member can rename / invite / kick),
 *   and in chat every member can already run config commands (#自訂頭像, #新增指令).
 *   So every active member is a group admin, plus site admins (`admin` table,
 *   privilege >= 5, the same bar as /api/admin) for support. A per-group role
 *   would change only this function — callers just read the two flags.
 */
const SITE_ADMIN_MIN_PRIVILEGE = 5;

async function isSiteAdmin(userId: string): Promise<boolean> {
  const row = await AdminModel.find(userId);
  const level = Number(row?.privilege);
  return Number.isInteger(level) && level >= SITE_ADMIN_MIN_PRIVILEGE;
}

export async function resolve(
  groupId: string | undefined,
  userId: string | undefined
): Promise<GroupAccess> {
  if (groupId === undefined || groupId === "" || userId === undefined || userId === "")
    return { member: false, admin: false };

  const [member, siteAdmin] = await Promise.all([
    GuildModel.isActiveMember(groupId, userId),
    isSiteAdmin(userId),
  ]);

  return { member, admin: member || siteAdmin };
}
