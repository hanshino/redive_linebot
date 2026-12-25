import config from "config";
import type { Selectable } from "kysely";
import { redis } from "../../util/redis";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { Admin } from "../schema.generated";

export type AdminRow = Selectable<Admin>;

export async function getList(trx?: Executor | null): Promise<AdminRow[]> {
  return await queryBuilder(trx).selectFrom("admin").selectAll().execute();
}

export async function find(userId: string, trx?: Executor | null): Promise<AdminRow | undefined> {
  return await queryBuilder(trx)
    .selectFrom("admin")
    .selectAll()
    .where("userId", "=", userId)
    .limit(1)
    .executeTakeFirst();
}

/** 驗證是否為管理員 */
export async function isAdmin(userId: string, trx?: Executor | null): Promise<boolean> {
  const rows = await queryBuilder(trx)
    .selectFrom("admin")
    .select("ID")
    .where("userId", "=", userId)
    .execute();
  return rows.length > 0;
}

export async function isAdminFromCache(userId: string): Promise<boolean> {
  const key = config.get<string>("redis.keys.adminList");
  const cached = await redis.get(key);
  if (cached !== null && cached !== "") {
    const adminList: unknown = JSON.parse(cached);
    return Array.isArray(adminList) && adminList.includes(userId);
  }

  const rows = await queryBuilder().selectFrom("admin").select("userId").execute();
  const adminList = rows.map(row => row.userId);
  await redis.set(key, JSON.stringify(adminList), {
    expiration: { type: "EX", value: 60 * 60 },
  });
  return adminList.includes(userId);
}
