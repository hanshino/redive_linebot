// Every Redis key the app uses. No other file spells one out (lint: arch/no-inline-redis-key).
//
// The rule is `<domain>:<use>[:<id>...]`: lower case, "-" inside a part, ids last. Names that do
// not follow it yet are listed in __tests__/util/redisKeys.test.ts and are renamed in the order of
// docs/plans/redis-keys.md. Production holds data under these names: a rename needs the plan.
//
// A key gets a lifetime where it is written. One that has none says why here.

const ALIAS_PREFIX = "alias:";
const BROADCAST_QUEUE_PREFIX = "BROADCAST_QUEUE_";

export const redisKeys = {
  // --- players and sessions ---
  adminList: "adminList",
  authSession: (tokenHash: string): string => `auth:session:${tokenHash}`,
  /** The conversation state of a chat. */
  botState: (type: string, id: string, prefix = "bot:native:v1:line"): string =>
    `${prefix}:${type}:${id}`,
  lineProfile: (userId: string): string => `profile:${userId}`,
  postbackCooldown: (userId: string, action: string): string => `Postback_${userId}_${action}`,
  rateLimit: (userId: string): string => `rate-limit:${userId}`,
  /** No lifetime: the id of a user row never changes. */
  userRowId: (userId: string): string => `user:${userId}`,

  // --- groups, commands and what LINE says about them ---
  alias: (alias: string): string => `${ALIAS_PREFIX}${alias}`,
  aliasPrefix: ALIAS_PREFIX,
  /** The recent messages the AI reads before it answers. */
  conversation: (chatId: string | undefined): string => `group:session:${String(chatId)}`,
  /** @param status "" for the commands of every status */
  customCommands: (sourceId: string, status: number | "" = ""): string =>
    `CustomerOrder_${sourceId}_${String(status)}`,
  globalCommands: "GlobalOrders",
  groupConfig: (groupId: string): string => `GuildConfig_${groupId}`,
  groupDiscordWebhook: (groupId: string): string => `DiscordWebhook_${groupId}`,
  groupMemberCount: (groupId: string): string => `LINE_GROUP_MEMBER_COUNT_${groupId}`,
  groupSender: (groupId: string): string => `Sender_${groupId}`,
  /** No lifetime: every write drops the speakers older than half an hour. */
  groupSpeakers: (groupId: string): string => `latestGroupUser:${groupId}`,
  lineGroupCount: (groupId: string): string => `${groupId}_count`,
  lineGroupSummary: (groupId: string): string => `${groupId}_summary`,
  lineMemberProfile: (groupId: string, userId: string): string =>
    `GroupMemberProfile_${groupId}_${userId}`,
  /** No lifetime: a queue. */
  memberAuditQueue: "CleanUpMembers",

  // --- LINE events ---
  /** No lifetime: a queue. */
  eventQueue: "ChatBotEvent",
  eventUser: (userId: string): string => `JOB_USERDATA_${userId}`,
  replyTokens: (sourceId: string): string => `REPLY_TOKEN_QUEUE_${sourceId}`,
  broadcastQueue: (groupId: string): string => `${BROADCAST_QUEUE_PREFIX}${groupId}`,
  broadcastQueuePrefix: BROADCAST_QUEUE_PREFIX,
  broadcastDrainLock: (groupId: string): string => `BROADCAST_DRAIN_LOCK_${groupId}`,

  // --- chat exp and topics ---
  /** No lifetime: a switch set by hand. "1" stops recording exp. */
  chatExpPaused: "CHAT_XP_PAUSED",
  /** No lifetime: a queue. */
  chatExpQueue: "CHAT_EXP_RECORD",
  /** No lifetime: a setting made by hand, over the rate in the config. */
  chatExpRate: "CHAT_GLOBAL_RATE",
  chatLastGroup: (userId: string): string => `CHAT_USER_LAST_GROUP_${userId}`,
  chatLastMessage: (userId: string): string => `CHAT_TOUCH_TIMESTAMP_${userId}`,
  chatUserState: (userId: string): string => `CHAT_USER_STATE_${userId}`,
  /** No lifetime: a switch set by hand. "1" stops recording topics. */
  topicPaused: "TOPIC_ANALYSIS_PAUSED",
  /** No lifetime: a queue. */
  topicQueue: "TOPIC_ANALYSIS_RECORD",

  // --- games ---
  achievementRanking: "AchievementRanking_v2",
  /** Only read: progress from before it moved to the database. */
  achievementTracked: (userId: string, achievementId: number): string =>
    `achievement:tracked:${userId}:${String(achievementId)}`,
  gachaCooldown: (userId: string, groupId?: string): string =>
    groupId === undefined ? `GachaCoolDown_${userId}` : `GachaCoolDown_${userId}_${groupId}`,
  gachaPrincessCount: "PrincessCharacterCount",
  /** @param day MMDD */
  gachaQuotaUsed: (userId: string, day: string): string => `daily_gacha_${userId}_${day}`,
  gachaRank: (type: number, limit: number, content: "named" | "ids"): string =>
    `GachaRank_${String(type)}_${String(limit)}_${content}`,
  guildBattleConfig: (groupId: string): string => `BattleConfig_${groupId}`,
  guildBattleListCooldown: (groupId: string): string => `FinishList_${groupId}`,
  jankenChallenge: (groupId: string, holderUserId: string): string =>
    `jankenChallenge:${groupId}:${holderUserId}`,
  jankenChoice: (matchId: string, userId: string): string => `jankenDecide:${matchId}:${userId}`,
  jankenEscrowLock: (matchId: string, userId: string): string =>
    `jankenDecide:escrow:${matchId}:${userId}`,
  /** No lifetime: the stakes to pay back when a match is never settled, by when they were taken. */
  jankenEscrowPending: "jankenDecide:escrow:pending",
  jankenResolveLock: (matchId: string): string => `jankenDecide:resolve:${matchId}`,
  playerEquipment: (userId: string): string => `playerEquipment:${userId}`,
  stoneTransfer: (transferId: string): string => `atm:${transferId}`,
  worldBossCooldown: (userId: string): string => `worldboss-v2:${userId}`,
} as const;
