import type { ExpressionBuilder, Selectable } from "kysely";
import pick from "lodash/pick";
import { queryBuilder, type Executor } from "../queryBuilder";
import type {
  DB,
  MinigameJob as MinigameJobTable,
  MinigameLevel as MinigameLevelTable,
} from "../schema.generated";

export const table = "minigame_level";

export type Progress = Selectable<MinigameLevelTable>;
export type ProgressAttributes = Pick<Progress, "level" | "exp">;
type Job = Selectable<MinigameJobTable>;

/** A player's progress with the job they play. */
export type ProgressWithJob = Progress & {
  job_key: Job["key"];
  job_name: Job["name"];
  job_description: Job["description"];
  job_class_advancement: Job["class_advancement"];
};

/**
 * 大多操作藉由 Line userId 取得資料，因此需要到 User 表中找出 user id 的 subquery。
 * @param userId Line user id
 */
function userIdOf(userId: string) {
  return (eb: ExpressionBuilder<DB, "minigame_level">) =>
    eb.selectFrom("user").select("user.id").where("user.platform_id", "=", userId).limit(1);
}

/**
 * 透過 Line ID 取得用戶資料
 * @param userId Line user id
 */
export async function findByUserId(
  userId: string,
  trx?: Executor | null
): Promise<ProgressWithJob | undefined> {
  return await queryBuilder(trx)
    .selectFrom("minigame_level")
    .innerJoin("minigame_job", "minigame_job.id", "minigame_level.job_id")
    .select([
      "minigame_level.id as id",
      "minigame_level.user_id as user_id",
      "minigame_level.level as level",
      "minigame_level.exp as exp",
      "minigame_level.job_id as job_id",
      "minigame_job.key as job_key",
      "minigame_job.name as job_name",
      "minigame_job.description as job_description",
      "minigame_job.class_advancement as job_class_advancement",
      "minigame_level.created_at as created_at",
      "minigame_level.updated_at as updated_at",
    ])
    .where("minigame_level.user_id", "=", userIdOf(userId))
    .limit(1)
    .executeTakeFirst();
}

/** @returns the new row id, in a list */
export async function createByUserId(
  userId: string,
  attributes: ProgressAttributes,
  trx?: Executor | null
): Promise<number[]> {
  const result = await queryBuilder(trx)
    .insertInto("minigame_level")
    .values(eb => ({
      ...pick(attributes, ["level", "exp"]),
      user_id: eb
        .selectFrom("user")
        .select("user.id")
        .where("user.platform_id", "=", userId)
        .limit(1),
    }))
    .executeTakeFirstOrThrow();
  return [Number(result.insertId)];
}

/** @returns the number of rows matched */
export async function updateByUserId(
  userId: string,
  attributes: Partial<ProgressAttributes>,
  trx?: Executor | null
): Promise<number> {
  const result = await queryBuilder(trx)
    .updateTable("minigame_level")
    .set(pick(attributes, ["level", "exp"]))
    .where("user_id", "=", userIdOf(userId))
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}

/**
 * Locks the user row, then their progress row, creating the progress from `defaults` when the
 * player has none yet.
 */
export async function lockUserAndProgress(
  userId: string,
  defaults: ProgressAttributes,
  trx: Executor
): Promise<Progress | undefined> {
  const db = queryBuilder(trx);
  const user = await db
    .selectFrom("user")
    .selectAll()
    .where("platform_id", "=", userId)
    .limit(1)
    .forUpdate()
    .executeTakeFirst();
  if (!user) throw Object.assign(new Error("USER_NOT_FOUND"), { code: "USER_NOT_FOUND" });

  const lockedProgress = db
    .selectFrom("minigame_level")
    .selectAll()
    .where("user_id", "=", user.id)
    .limit(1)
    .forUpdate();
  const row = await lockedProgress.executeTakeFirst();
  if (row) return row;
  await db
    .insertInto("minigame_level")
    .values({ user_id: user.id, level: defaults.level, exp: defaults.exp })
    .execute();
  return await lockedProgress.executeTakeFirst();
}

/** @returns the number of rows matched */
export async function changeUserJob(userId: string, jobKey: string): Promise<number> {
  const result = await queryBuilder()
    .updateTable("minigame_level")
    .set(eb => ({
      job_id: eb
        .selectFrom("minigame_job")
        .select("minigame_job.id")
        .where("minigame_job.key", "=", jobKey),
    }))
    .where("user_id", "=", userIdOf(userId))
    .executeTakeFirstOrThrow();
  return Number(result.numUpdatedRows);
}
