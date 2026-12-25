import { sql, type SqlBool } from "kysely";
import { errorInfo } from "../../util/errorInfo";
import { queryBuilder, type Executor } from "../queryBuilder";
import type { Title } from "./Title";

const USER_TITLE_UNIQUE = "user_titles_user_id_title_id_unique";

export interface OwnedTitle extends Title {
  granted_at: Date;
}

export async function findByUser(userId: string): Promise<OwnedTitle[]> {
  return await queryBuilder()
    .selectFrom("user_titles")
    .innerJoin("titles", "user_titles.title_id", "titles.id")
    .where("user_titles.user_id", "=", userId)
    .selectAll("titles")
    .select("user_titles.granted_at")
    .orderBy("titles.order", "asc")
    .execute();
}

/**
 * Takes every title from every player, except titles whose key starts with `titleKeyPrefix`.
 * @returns how many rows were deleted
 */
export async function clearAllExcept(
  titleKeyPrefix: string,
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .deleteFrom("user_titles")
    .where("title_id", "not in", eb =>
      eb
        .selectFrom("titles")
        .select("titles.id")
        .where(
          title =>
            sql<SqlBool>`LEFT(${title.ref("titles.key")}, ${titleKeyPrefix.length}) = ${titleKeyPrefix}`
        )
    )
    .executeTakeFirstOrThrow();
  return Number(result.numDeletedRows);
}

/**
 * Gives a player a title.
 * @returns the new row's id, or undefined when the player already had the title
 */
export async function grantByPlatformId(
  platformId: string,
  titleId: number,
  trx?: Executor | null
): Promise<number | undefined> {
  try {
    const result = await queryBuilder(trx)
      .insertInto("user_titles")
      .values({ user_id: platformId, title_id: titleId })
      .executeTakeFirstOrThrow();
    return Number(result.insertId);
  } catch (error) {
    const { code, sqlMessage, message } = errorInfo(error);
    if (code === "ER_DUP_ENTRY" && `${sqlMessage} ${message ?? ""}`.includes(USER_TITLE_UNIQUE)) {
      return undefined;
    }
    throw error;
  }
}
