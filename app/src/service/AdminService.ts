import * as AdminModel from "../model/application/Admin";
import type { AdminRow } from "../model/application/Admin";

/** 驗證是否為管理員 */
export async function isAdmin(userId: string): Promise<boolean> {
  return await AdminModel.isAdmin(userId);
}

/** The same check for every message: the list of admins is cached for an hour. */
export async function isAdminFromCache(userId: string): Promise<boolean> {
  return await AdminModel.isAdminFromCache(userId);
}

/** The admin row of one player, looked up by id: what `GET /api/me` adds to the profile. */
export async function getAdminRow(userId: string): Promise<AdminRow | undefined> {
  return await AdminModel.find(userId);
}

/** The admin row of a player, or undefined when the player is not a site admin. */
export async function findAdmin(userId: string | undefined): Promise<AdminRow | undefined> {
  const admins = await AdminModel.getList();
  return admins.find(admin => admin.userId === userId);
}
