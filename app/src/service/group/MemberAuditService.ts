// The weekly check that the members we list are still in their groups: every active membership is
// queued, then looked up on LINE a batch at a time.
import * as line from "../../lib/line";
import * as Guild from "../../model/group/Guild";
import { CustomLogger } from "../../util/Logger";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import { fieldsOf } from "../../util/requestBody";

const MAX_LOOKUPS = 1001;

export async function queueAudit(): Promise<void> {
  const members = await Guild.listActiveMembers();

  CustomLogger.info(`七天固定盤點會員資料，此次處理筆數 ${String(members.length)}`);

  for (const member of members) {
    await redis.lPush(redisKeys.memberAuditQueue, JSON.stringify(member));
  }
}

function isQueuedMember(value: unknown): value is Guild.ActiveMember {
  const { id, groupId, userId } = fieldsOf(value);
  return typeof id === "number" && typeof groupId === "string" && typeof userId === "string";
}

/** Closes the queued memberships whose member LINE no longer shows in the group. */
export async function consumeAuditQueue(): Promise<void> {
  const goneIds: number[] = [];

  for (let count = 1; count <= MAX_LOOKUPS; count++) {
    if (count > 1) await delay(Math.random());

    const raw = await redis.rPop(redisKeys.memberAuditQueue);
    if (raw === null) break;
    const member: unknown = JSON.parse(raw);
    if (!isQueuedMember(member)) continue;

    if (!(await isInGroup(member.groupId, member.userId))) {
      CustomLogger.info(member.id, "準備標記刪除");
      goneIds.push(member.id);
    }
  }

  CustomLogger.info(`關閉 ${String(goneIds.length)} 個 群組會員資料`);

  if (goneIds.length > 0) await Guild.closeMembers(goneIds);
}

/** A lookup that fails for any reason counts as not in the group. */
async function isInGroup(groupId: string, userId: string): Promise<boolean> {
  try {
    return Boolean(await line.fetchGroupMember(groupId, userId));
  } catch {
    return false;
  }
}

function delay(seconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, seconds * 1000));
}
