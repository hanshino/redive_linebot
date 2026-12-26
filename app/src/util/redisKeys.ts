// Every Redis key the app uses. No other file spells one out (lint: arch/no-inline-redis-key).
//
// The rule is `<domain>:<use>[:<id>...]`: lower case, "-" inside a part, ids last. Production holds
// data under these names: a rename has to move it (docs/plans/redis-keys.md).
//
// A key gets a lifetime where it is written. One that has none says why here.

const ALIAS_PREFIX = "alias:";
const BROADCAST_QUEUE_PREFIX = "broadcast:queue:";

export const redisKeys = {
  // --- players and sessions ---
  adminList: "admin:list",
  authSession: (tokenHash: string): string => `auth:session:${tokenHash}`,
  /** The conversation state of a chat. */
  botState: (type: string, id: string, prefix = "bot:native:v1:line"): string =>
    `${prefix}:${type}:${id}`,
  lineProfile: (userId: string): string => `profile:${userId}`,
  postbackCooldown: (userId: string, action: string): string =>
    `postback:cooldown:${userId}:${action}`,
  /** @param id the player, or the chat of a member without a user id */
  rateLimit: (id: string): string => `rate-limit:${id}`,
  /** No lifetime: the id of a user row never changes. */
  userRowId: (userId: string): string => `user:${userId}`,

  // --- groups, commands and what LINE says about them ---
  alias: (alias: string): string => `${ALIAS_PREFIX}${alias}`,
  aliasPrefix: ALIAS_PREFIX,
  /** Set once a player was told where a private chat with the AI goes. */
  aiPrivacyNotice: (userId: string): string => `ai:privacy-notice:${userId}`,
  /** @param id the player, or the chat of a member without a user id */
  aiReplyCount: (id: string): string => `ai:reply-count:${id}`,
  /** The recent messages the AI reads before it answers. */
  conversation: (chatId: string | undefined): string => `group:session:${String(chatId)}`,
  customCommands: (sourceId: string, status: number | "" = ""): string =>
    `custom-command:list:${sourceId}:${status === "" ? "all" : String(status)}`,
  globalCommands: "global-command:list",
  groupConfig: (groupId: string): string => `group:config:${groupId}`,
  groupDiscordWebhook: (groupId: string): string => `group:discord-webhook:${groupId}`,
  groupMemberCount: (groupId: string): string => `group:member-count:${groupId}`,
  groupSender: (groupId: string): string => `group:sender:${groupId}`,
  /** No lifetime: every write drops the speakers older than half an hour. */
  groupSpeakers: (groupId: string): string => `group:speakers:${groupId}`,
  lineGroupCount: (groupId: string): string => `line:group-count:${groupId}`,
  lineGroupSummary: (groupId: string): string => `line:group-summary:${groupId}`,
  lineMemberProfile: (groupId: string, userId: string): string =>
    `line:member-profile:${groupId}:${userId}`,
  /** No lifetime: a queue. */
  memberAuditQueue: "group:member-audit-queue",

  // --- LINE events ---
  /** No lifetime: a queue. */
  eventQueue: "event:queue",
  eventUser: (userId: string): string => `event:user:${userId}`,
  replyTokens: (sourceId: string): string => `reply-token:queue:${sourceId}`,
  broadcastQueue: (groupId: string): string => `${BROADCAST_QUEUE_PREFIX}${groupId}`,
  broadcastQueuePrefix: BROADCAST_QUEUE_PREFIX,
  broadcastDrainLock: (groupId: string): string => `broadcast:drain-lock:${groupId}`,

  // --- chat exp and topics ---
  /** No lifetime: a switch set by hand. "1" stops recording exp. */
  chatExpPaused: "chat:exp-paused",
  /** No lifetime: a queue. */
  chatExpQueue: "chat:exp-queue",
  /** No lifetime: a setting made by hand, over the rate in the config. */
  chatExpRate: "chat:exp-rate",
  chatLastGroup: (userId: string): string => `chat:last-group:${userId}`,
  chatLastMessage: (userId: string): string => `chat:last-message:${userId}`,
  chatUserState: (userId: string): string => `chat:user-state:${userId}`,
  /** No lifetime: a switch set by hand. "1" stops recording topics. */
  topicPaused: "topic:paused",
  /** No lifetime: a queue. */
  topicQueue: "topic:message-queue",

  // --- games ---
  achievementRanking: "achievement:ranking:v2",
  /** Only read: progress from before it moved to the database. */
  achievementTracked: (userId: string, achievementId: number): string =>
    `achievement:tracked:${userId}:${String(achievementId)}`,
  gachaCooldown: (userId: string, groupId?: string): string =>
    groupId === undefined ? `gacha:cooldown:${userId}` : `gacha:cooldown:${userId}:${groupId}`,
  gachaPrincessCount: "gacha:princess-count",
  /** @param day MMDD */
  gachaQuotaUsed: (userId: string, day: string): string => `gacha:quota-used:${userId}:${day}`,
  gachaRank: (type: number): string => `gacha:rank:${String(type)}`,
  guildBattleConfig: (groupId: string): string => `guild-battle:config:${groupId}`,
  guildBattleListCooldown: (groupId: string): string => `guild-battle:list-cooldown:${groupId}`,
  jankenChallenge: (groupId: string, holderUserId: string): string =>
    `janken:challenge:${groupId}:${holderUserId}`,
  jankenChoice: (matchId: string, userId: string): string => `janken:choice:${matchId}:${userId}`,
  jankenEscrowLock: (matchId: string, userId: string): string =>
    `janken:escrow-lock:${matchId}:${userId}`,
  /** No lifetime: the stakes to pay back when a match is never settled, by when they were taken. */
  jankenEscrowPending: "janken:escrow-pending",
  jankenResolveLock: (matchId: string): string => `janken:resolve-lock:${matchId}`,
  playerEquipment: (userId: string): string => `equipment:player:${userId}`,
  stoneTransfer: (transferId: string): string => `stone:transfer:${transferId}`,
  worldBossCooldown: (userId: string): string => `world-boss:cooldown:${userId}`,
} as const;
