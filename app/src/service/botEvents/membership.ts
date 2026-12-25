// Keeps `user`, `guild`, `guild_members` and `message_record` in step with the webhook events.
import * as Guild from "../../model/application/Guild";
import * as MessageRecord from "../../model/application/MessageRecord";
import type { MessageCounter } from "../../model/application/MessageRecord";
import * as UserModel from "../../model/application/UserModel";
import { DefaultLogger } from "../../util/Logger";
import { redis } from "../../util/redis";
import { fieldsOf } from "../../util/requestBody";
import { hasId, type BotEvent } from "./event";

const USER_CACHE_SECONDS = 600;

interface TrackedMembership {
  id: number;
  guildId: string;
  status: number;
}

interface TrackedUser {
  userId: string;
  /** 1 active, 0 closed, -1 not in the database yet */
  status: number;
  groupList: TrackedMembership[];
}

const COUNTERS: ReadonlyMap<string | undefined, MessageCounter> = new Map([
  ["text", "MR_TEXT"],
  ["image", "MR_IMAGE"],
  ["sticker", "MR_STICKER"],
  ["video", "MR_VIDEO"],
  ["unsend", "MR_UNSEND"],
]);

/** An event without the id it is about fails, and is logged by the caller. */
function requireId(id: string | undefined, name: string): string {
  if (id === undefined) throw new TypeError(`The event has no ${name}`);
  return id;
}

export async function handleFollow(event: BotEvent): Promise<void> {
  await recordUser(requireId(event.source?.userId, "userId"));
}

export async function handleUnfollow(event: BotEvent): Promise<void> {
  const userId = requireId(event.source?.userId, "userId");
  clearUserCache(userId);
  await UserModel.close(userId);
}

export async function handleJoin(event: BotEvent): Promise<void> {
  await recordGroup(requireId(event.source?.groupId, "groupId"));
}

export async function handleLeave(event: BotEvent): Promise<void> {
  await Guild.close(requireId(event.source?.groupId, "groupId"));
}

export async function handleMemberJoined(event: BotEvent): Promise<void> {
  const groupId = event.source?.groupId;
  const userId = hasId(event.source?.userId) ? event.source.userId : event.joinedUserId;
  if (!hasId(userId) || !hasId(groupId)) return;

  const { groupList } = await getTrackedUser(userId);
  const membership = groupList.find(({ guildId }) => guildId === groupId);

  if (!membership) {
    await Guild.insertMember(groupId, userId);
    clearUserCache(userId);
  } else if (membership.status === 0) {
    await setMemberStatus(userId, groupId, 1);
  }
}

export async function handleMemberLeft(event: BotEvent): Promise<void> {
  const groupId = event.source?.groupId;
  const userId = event.leftUserId;
  if (!hasId(userId) || !hasId(groupId)) return;
  await setMemberStatus(userId, groupId, 0);
}

export async function handleMessage(event: BotEvent): Promise<void> {
  if (event.source?.type !== "group") return;
  const { userId, groupId } = event.source;
  if (!hasId(userId) || !hasId(groupId)) return;

  // Not awaited: the message is counted whether or not the user row is written.
  recordUser(userId).catch((err: unknown) => {
    DefaultLogger.error("[EventDequeue] user record failed", err);
  });
  await Promise.all([recordGroup(groupId), handleMemberJoined(event)]);

  const { groupList } = await getTrackedUser(userId);
  const member = groupList.find(({ guildId }) => guildId === groupId);
  if (!member) return;

  if (event.message?.type === "text") await Guild.countSpeak(groupId, userId);

  const counter = COUNTERS.get(event.message?.type);
  if (counter !== undefined) await countMessage(member.id, counter);
}

/** Counted as a message of its own type, without waiting for it. */
export function handleUnsend(event: BotEvent): Promise<void> {
  handleMessage({ ...event, message: { type: "unsend" } }).catch((err: unknown) => {
    DefaultLogger.error("[EventDequeue] unsend record failed", err);
  });
  return Promise.resolve();
}

function isTrackedMembership(value: unknown): value is TrackedMembership {
  const { id, guildId, status } = fieldsOf(value);
  return typeof id === "number" && typeof guildId === "string" && typeof status === "number";
}

function isTrackedUser(value: unknown): value is TrackedUser {
  const { userId, status, groupList } = fieldsOf(value);
  return (
    typeof userId === "string" &&
    typeof status === "number" &&
    Array.isArray(groupList) &&
    groupList.every(isTrackedMembership)
  );
}

const userCacheKey = (userId: string): string => `JOB_USERDATA_${userId}`;

async function getTrackedUser(userId: string): Promise<TrackedUser> {
  const cached = await redis.get(userCacheKey(userId));
  if (cached !== null) {
    const hit: unknown = JSON.parse(cached);
    if (isTrackedUser(hit)) return hit;
  }

  const status = await UserModel.findStatus(userId);
  const user: TrackedUser =
    status === undefined
      ? { userId, status: -1, groupList: [] }
      : { userId, status, groupList: await Guild.listMemberships(userId) };

  await redis.set(userCacheKey(userId), JSON.stringify(user), {
    expiration: { type: "EX", value: USER_CACHE_SECONDS },
  });
  return user;
}

function clearUserCache(userId: string): void {
  void redis.del(userCacheKey(userId));
}

async function recordUser(userId: string): Promise<void> {
  const { status } = await getTrackedUser(userId);
  if (status === -1) {
    await UserModel.insertUser(userId, "line");
    clearUserCache(userId);
  } else if (status === 0) {
    await UserModel.reopen(userId);
  }
}

async function recordGroup(groupId: string): Promise<void> {
  const status = await Guild.findStatus(groupId);
  if (status === undefined) {
    await Guild.insertGuild(groupId);
  } else if (status === 0) {
    await Guild.reopen(groupId);
  }
}

async function setMemberStatus(userId: string, groupId: string, status: 0 | 1): Promise<void> {
  clearUserCache(userId);
  await Guild.setMemberStatus(groupId, userId, status);
}

async function countMessage(memberId: number, counter: MessageCounter): Promise<void> {
  const isCounted = await MessageRecord.increment(memberId, counter);
  if (!isCounted) await MessageRecord.insertFirst(memberId, counter);
}
