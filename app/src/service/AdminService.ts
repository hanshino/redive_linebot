import * as AdminModel from "../model/application/Admin";
import type { AdminRow } from "../model/application/Admin";

/** The admin row of a player, or undefined when the player is not a site admin. */
export async function findAdmin(userId: string | undefined): Promise<AdminRow | undefined> {
  const admins = await AdminModel.getList();
  return admins.find(admin => admin.userId === userId);
}
