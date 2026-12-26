// 前端用到的後端回應形狀。後端是 CommonJS JavaScript，沒有共用型別，這裡手寫、只列前端真的讀的欄位。

/** GET /api/manual：手冊裡會變的部分（別名在 Redis、轉蛋花費在 config） */
export interface ManualInfo {
  aliases: { alias: string; command: string }[];
  gacha: { pickupCost: number; ensureCost: number };
}

export interface Profile {
  userId: string;
  displayName: string;
  pictureUrl?: string;
  /** 只有管理員會有這個欄位 */
  privilege?: number | string;
  canManageSponsorship?: boolean;
}

export interface SigninEntry {
  /** YYYY-MM-DD */
  date: string;
  source: "normal" | "makeup";
  costStones: number;
}

/** GET /api/me/signins — 永遠是台北時間的當月 */
export interface SigninMonth {
  /** YYYY-MM */
  month: string;
  /** YYYY-MM-DD */
  today: string;
  daysInMonth: number;
  entries: SigninEntry[];
  stats: { streak: number; total: number; monthCount: number; fullMonth: boolean };
  godStoneBalance: number;
  makeupCost: number;
}

/** 解鎖成就通知（補簽等動作的回應裡帶回來） */
export interface UnlockedAchievement {
  id: number;
  key: string;
  name: string;
  icon: string | null;
  rarity: number;
  reward_stones: number;
  category_key: string;
}

/** POST /api/me/signins/makeup */
export interface MakeupResponse extends SigninMonth {
  ok: true;
  created: { date: string; cost: number };
  unlocked: UnlockedAchievement[];
}

export type AchievementType = "milestone" | "challenge" | "hidden" | "social";

export interface Achievement {
  id: number;
  key: string;
  name: string;
  /** DB 裡的 emoji */
  icon: string;
  type: AchievementType;
  rarity: number;
  target_value: number;
  reward_stones: number;
  order: number;
  category_key: string;
  isUnlocked: boolean;
  currentValue: number;
  unlockedAt: string | null;
  /** 只有已解鎖才有 */
  description?: string;
}

export interface AchievementCategory {
  id: number;
  key: string;
  name: string;
  icon: string;
  order: number;
  total: number;
  unlocked: number;
  achievements: Achievement[];
}

/** GET /api/achievements/user/:userId（不需登入） */
export interface AchievementSummary {
  total: number;
  unlocked: number;
  percentage: number;
  categories: AchievementCategory[];
  profile: { displayName: string; pictureUrl: string } | null;
}

/** GET /api/achievements/stats — 只有至少一人解鎖的成就才有列 */
export interface AchievementStat {
  achievement_id: number;
  unlock_count: number;
  total_users: number;
  /** 0–100 */
  unlock_rate: number;
}

/** GET /api/inventory */
export interface InventoryRow {
  itemId: number;
  star: number;
  name: string;
  headImage: string;
}

/** GET /api/me/stones — months 由舊到新，沒有進出的月份也在 */
export interface StoneMonth {
  /** YYYY-MM */
  month: string;
  income: number;
  spent: number;
  /** 月底餘額 */
  balance: number;
}
export interface StoneOverview {
  balance: number;
  months: StoneMonth[];
}

/** GET /api/me/stones/:month/categories */
export interface StoneCategory {
  key: string;
  label: string;
  net: number;
}

/** GET /api/me/stones/:month/entries — 由新到舊；next 帶回 before 拿下一頁 */
export interface StoneEntry {
  id: string;
  title: string;
  detail: string | null;
  amount: number;
  balanceAfter: number;
  at: string;
}
export interface StoneEntryPage {
  entries: StoneEntry[];
  next: string | null;
}

/** GET /api/inventory/pool（公開） */
export interface PoolCharacter {
  itemId: number;
  headImage: string;
  name: string;
  star: number;
}

export type GachaMode = "normal" | "pickup" | "ensure" | "europe";
export type WorldBossMode = "standard" | "skill";
export type Hand = "rock" | "paper" | "scissors";

/** GET/PUT /api/auto-preference */
export interface AutoPreference {
  auto_daily_gacha: 0 | 1;
  auto_daily_gacha_mode: GachaMode;
  auto_janken_fate: 0 | 1;
  auto_janken_fate_with_bet: 0 | 1;
  /** 沒有偏好列時預設 1，沒訂閱也一樣，要搭配 entitlements 看 */
  auto_world_boss: 0 | 1;
  auto_world_boss_mode: WorldBossMode;
  entitlements: {
    auto_daily_gacha: boolean;
    auto_janken_fate: boolean;
    auto_janken_fate_with_bet: boolean;
    auto_world_boss: boolean;
  };
  gacha_context: {
    stone_balance: number;
    daily_quota: { total: number; used: number; remaining: number };
    costs: Record<GachaMode, number>;
    europe_banner_active: boolean;
  };
  world_boss_context: {
    daily_cost_limit: number;
    standard_cost: number;
    skill_cost: number;
    skill_name: string;
  } | null;
}

/** GET/PUT /api/auto-preference/match 與 /match-bet（cap 只有 match-bet） */
export interface MatchPreference {
  eligible: boolean;
  enabled: boolean;
  effective: boolean;
  cap?: number;
}

export interface AutoMatchDetail {
  result: "win" | "lose" | "draw";
  choice: Hand;
  opponentChoice: Hand;
  settlement: {
    betAmount: number;
    fee: number;
    eloChange: number | null;
    streakBroken: number | null;
    bountyWon: number;
  };
  opponent: { displayName: string; pictureUrl: string | null };
}

export interface JankenTier {
  key: string;
  name: string;
  minElo: number;
}

/** GET /api/janken/me */
export interface JankenMe {
  seasonId: number | null;
  tiers: JankenTier[];
  rating: {
    elo: number;
    tierKey: string;
    rankLabel: string;
    serverRank: number;
    winCount: number;
    loseCount: number;
    drawCount: number;
    streak: number;
    maxStreak: number;
    bounty: number;
  } | null;
}

/** GET /api/janken/rankings 的 items */
export interface JankenRanking {
  rank: number;
  displayName: string;
  rankLabel: string;
  elo: number;
  winCount: number;
  loseCount: number;
  drawCount: number;
  winRate: number;
  streak: number;
}

/** GET /api/janken/bounties 的每一筆 */
export interface JankenBounty {
  displayName: string;
  rankLabel: string;
  streak: number;
  bounty: number;
}

interface JankenSide {
  displayName: string;
  choice: string;
  result: "win" | "lose" | "draw";
}

/** GET /api/janken/recent-matches 的每一筆 */
export interface JankenMatch {
  id: string;
  player1: JankenSide;
  player2: JankenSide;
  betAmount: number;
  eloChange: number;
  streakBroken: number | null;
  bountyWon: number | null;
  createdAt: string;
}

/** GET /api/janken/auto-match/today 與 history 的每一筆 */
export interface AutoMatchDay {
  run_date: string;
  status: "completed" | "bye" | "failed" | "not_executed";
  reason: string | null;
  match: AutoMatchDetail | null;
}

/** GET /api/auto-history；run_date 是 DATE 序列化後的 ISO（台北午夜） */
export type AutoHistoryItem =
  | {
      type: "gacha";
      occurred_at: string;
      status: "success" | "failed" | "skipped";
      summary: {
        run_date: string;
        pulls_made: number;
        error: string | null;
        reward_summary: {
          rareCount: Partial<Record<"1" | "2" | "3", number>>;
          newCharactersCount: number;
          mode_breakdown?: Partial<Record<GachaMode, number>>;
          fallback_reason?: "europe_unavailable" | "insufficient_stone" | null;
        } | null;
      };
    }
  | {
      type: "janken";
      occurred_at: string;
      status: "submitted";
      summary: { match_id: string; role: "p1" | "p2"; choice: Hand };
    }
  | {
      type: "worldboss";
      occurred_at: string;
      status: "success";
      summary: { run_date: string; hits: number; skill_hits: number; cost_spent: number };
    };

/** GET /api/god-stone-shop（公開）；stock / limit 後端沒在用 */
export interface ShopItem {
  id: number;
  itemId: number;
  price: number;
  isEnable: number;
  name: string;
  headImage: string;
  star: string;
}

export type RestrictionMeta = { type: string; value?: number } | null;
export type RewardMeta = { type: string; value?: number } | null;
export interface Trial {
  id: number;
  slug: string;
  star: number;
  displayName: string;
  description: string | null;
  requiredExp: number;
  restrictionMeta: RestrictionMeta;
  rewardMeta: RewardMeta;
}
export interface Blessing {
  id: number;
  slug: string;
  displayName: string;
  description: string | null;
}

/** GET /api/prestige/status */
export interface PrestigeStatus {
  prestigeCount: number;
  awakened: boolean;
  currentLevel: number;
  /** 累積經驗（不是這一級的） */
  currentExp: number;
  maxLevel: number;
  /** 升到最高等級要的累積經驗 */
  levelCapExp: number | null;
  /** 每次轉生用掉哪道試煉、選了哪個祝福，舊到新 */
  history: {
    prestigeCount: number;
    trialStar: number | null;
    trialName: string | null;
    blessingId: number;
    blessingName: string | null;
  }[];
  /** 覺醒後解鎖的祝福組合成就 key */
  builds: string[];
  canPrestige: boolean;
  activeTrial: (Trial & { progress: number; startedAt: string; expiresAt: string }) | null;
  /** 還沒通過的試煉（含進行中那道） */
  availableTrials: Trial[];
  availableBlessings: Blessing[];
  ownedBlessingDetails: Blessing[];
  passedTrials: { id: number; star: number; displayName: string }[];
  unconsumedTrialIds: number[];
  hasUnconsumedPassedTrial: boolean;
}

/** GET /api/me/xp-summary */
export interface XpSummary {
  today: {
    date: string;
    raw_exp: number;
    effective_exp: number;
    alchemy_exp: number;
    alchemy_stones: number;
    msg_count: number;
    tier: 1 | 2 | 3;
    tier1_upper: number;
    tier2_upper: number;
  };
}

/** GET /api/me/xp-events 的一筆：一句話的經驗明細 */
export interface XpEvent {
  id: number;
  ts: string;
  group_id: string | null;
  raw_exp: number;
  effective_exp: number;
  cooldown_rate: number | null;
  group_bonus: number | null;
  /** null = 早於明細紀錄的舊資料 */
  base_xp: number | null;
  blessing1_mult: number | null;
  honeymoon_mult: number | null;
  diminish_factor: number | null;
  trial_mult: number | null;
  permanent_mult: number | null;
  weather_protected: boolean;
  modifiers: {
    active_trial_star?: number | null;
    catchup_mult?: number;
    weather?: { name: string; category: string; effects: Record<string, unknown> };
  };
}

/** GET /api/me/xp-daily 的一天（沒說話的日子不會出現） */
export interface XpDay {
  date: string;
  raw_exp: number;
  effective_exp: number;
  msg_count: number;
}

/** GET /api/me/chat-weather/today */
export interface WeatherToday {
  weather: {
    name: string;
    category: "buff" | "debuff" | string;
    flavor_text: string | null;
    effects: Record<string, unknown>;
    protection_name: string | null;
    protection_cost: number | null;
  } | null;
  protection: { protection_name: string } | null;
  god_stone_balance: number;
  purchase_enabled: boolean;
}

/** GET /api/guilds — 我在的群組，最近說過話的排前面 */
export interface GuildSummary {
  groupId: string;
  groupName: string;
  pictureUrl?: string | null;
  /** 我在這群累積說了幾句 */
  speakTimes?: number;
  lastSpeakTS?: number | null;
}

// 群組頁（/group/:groupId/*）。端點都要登入（401）且是群組成員（403）。
/** GET /api/groups/:groupId/me */
export interface GroupAccess {
  member: boolean;
  admin: boolean;
}

/** GET /api/guilds/:groupId（LINE 群組摘要＋人數） */
export interface GuildDetail {
  groupId: string;
  groupName: string;
  pictureUrl?: string | null;
  count?: number;
}

/** GET /api/groups/:groupId/speak-rank 的一列；status 0 = 已離開 */
export interface SpeakRankRow {
  userId: string;
  rank: number;
  status: number;
  displayName: string;
  pictureUrl: string | null;
  speakTimes: number;
  textCnt: number;
  imageCnt: number;
  stickerCnt: number;
  videoCnt: number;
  unsendCnt: number;
  lastSpeakTS: number;
  joinedTS: number | null;
  leftTS: number | null;
}

/** GET /api/groups/:groupId/config；非管理員拿到的 DiscordWebhook 是遮過的 */
export interface GroupConfigState {
  GroupConfig: Record<string, string>;
  DiscordWebhook: string | null;
  WelcomeMessage: string;
  Sender: { name?: string | null; iconUrl?: string | null };
}

/** GET /api/group-config */
export interface GroupFeature {
  name: string;
  title: string;
  description: string;
}

/** GET /api/sources/:sourceId/custom-orders 的一列（一則回覆一列，同 orderKey 是同一個指令） */
export interface CustomOrderRow {
  no: number;
  orderKey: string;
  cusOrder: string;
  touchType: string;
  messageType: string;
  reply: string;
  senderName: string | null;
  senderIcon: string | null;
  touchDTM: string | null;
  status: number;
}

/** GET /api/topic/me、/api/topic/group/:groupId */
export interface TopicWord {
  keyword: string;
  count: number;
  /** 只有群組話題有：講過這個詞的人數 */
  userCount?: number;
}

/** GET /api/guilds/:groupId/battle-signs/months/:month 的一列 */
export interface BattleSignRow {
  userId: string;
  displayName: string;
  pictureUrl?: string;
  /** 這個月回報出完刀的日子（遊戲日，凌晨 5 點換日） */
  signDates: number[];
}

// 世界王（/api/world-boss/*，全部要登入）。BIGINT 一律是十進位字串。
export interface WorldBossRound {
  id: string | number;
  cycle_no: number;
  position: number;
  name: string;
  image: string | null;
  description: string | null;
  max_hp: string;
  current_hp: string;
  cleared_at: string | null;
  pending_effects: { banner: number; seal: number };
}

/** GET /api/world-boss/status — 沒有進行中的賽季時是 null */
export type WorldBossStatus = {
  season: { id: string | number; name: string; announcement: string | null; end_time: string };
  cycleNo: number;
  rounds: WorldBossRound[];
  /** 已過結束時間、還沒結算 */
  ended: boolean;
} | null;

export interface WorldBossReward {
  seasonId: string;
  seasonName: string;
  ranking: number;
  totalScore: string | null;
  stoneAmount: number;
  titleName: string | null;
  settledAt: string | null;
}

export interface WorldBossEffectLeft {
  effectId: string;
  type: "banner" | "seal";
  value: string;
  createdAt: string | null;
  consumedAt: string | null;
  consumedBy: { userId: string; displayName: string | null } | null;
  expired: boolean;
}

export interface WorldBossEffectTaken {
  effectId: string;
  type: "banner" | "seal";
  value: string;
  takenAt: string | null;
  source: { userId: string; displayName: string | null };
}

/** GET /api/world-boss/me */
export interface WorldBossMe {
  /** 沒開季時是 null */
  current: {
    seasonId: string;
    totalScore: string;
    score: { direct: string; assist: string; relay: string };
    daily: { limit: number; used: number; remaining: number };
    jobKey: string;
    level: number;
    /** 還沒出手是 null */
    ranking: number | null;
    costs: { standardCost: number; skillCost: number; skillName: string; skillDescription: string };
    cooldownSeconds: number;
    effects: { left: WorldBossEffectLeft[]; taken: WorldBossEffectTaken[] };
  } | null;
  latestReward: WorldBossReward | null;
}

/** GET /api/world-boss/leaderboard */
export interface WorldBossLeaderboard {
  seasonId: string | null;
  rows: { user_id: string; display_name: string | null; total_score: string; ranking: number }[];
  tiers: { minRank: number; maxRank: number; stone: number; titleName: string | null }[];
}

/** POST /api/world-boss/attack */
export interface WorldBossAttackResult {
  attack: {
    roundId: string;
    attackType: "standard" | "skill";
    rawDamage: string;
    effectDamage: string;
    effectiveDamage: string;
    overkillDamage: string;
    scoreGained: { direct: string; assist: string; relay: string };
    consumedEffect: {
      type: "banner" | "seal";
      value: string;
      sourceUserId: string;
      sourceDisplayName: string | null;
    } | null;
    createdEffect: { type: "banner" | "seal"; value: string } | null;
    cleared: boolean;
    cycleAdvanced: boolean;
    attackedCycleNo: number;
    boss: { position: number; name: string };
    levelResult: { levelUp: boolean; newLevel: number } | null;
    seasonTotalScore: string;
    daily: { limit: number; used: number; remaining: number };
  };
  announcementQueued: boolean;
  status: WorldBossStatus;
}

export interface Announcement {
  title: string;
  content?: string;
}

/** GET /api/me/today — 首頁「今日點單」聚合；任一區塊失敗時該區塊為 null（清單欄位為空陣列） */
export interface TodayPayload {
  /** YYYY-MM-DD (Asia/Taipei) */
  date: string;
  /** ISO, server clock */
  now: string;
  me: {
    level: number;
    exp: number;
    levelExpStart: number;
    /** null at max level */
    levelExpEnd: number | null;
    maxLevel: number;
    prestigeCount: number;
    awakened: boolean;
    trial: { star: number; name: string; progress: number; endsAt: string } | null;
    godStones: number;
  } | null;
  signin: SigninMonth | null;
  xp: {
    rawExp: number;
    tier: number;
    tier1Upper: number;
    tier2Upper: number;
    msgCount: number;
  } | null;
  /** null when daily weather is disabled */
  weather: {
    name: string;
    category: "buff" | "debuff" | "neutral" | string;
    summary: string | null;
    protection: { available: boolean; price: number | null; purchased: boolean };
    purchaseEnabled: boolean;
    suggestProtection: boolean;
  } | null;
  worldBoss: {
    seasonActive: boolean;
    /** counted in standard attacks (daily cost budget / per-user standard cost) */
    remainingAttacks: number;
    maxAttacks: number;
    /** 0–100, current target boss of the cycle */
    hpPercent: number | null;
    /** cycle number */
    round: number | null;
    bossName: string | null;
  } | null;
  /** null when no active race */
  race: {
    id: number;
    status: string;
    bettingEndsAt: string | null;
    startsAt: string | null;
    hasBet: boolean;
  } | null;
  janken: {
    status: "completed" | "bye" | "failed" | "not_executed";
    reason: string | null;
    won: boolean | null;
    stonesDelta: number | null;
  } | null;
  earned: { total: number; bySource: { source: string; label: string; amount: number }[] };
  market: {
    trades: {
      listingId: number;
      orderType: "sell" | "buy";
      itemName: string;
      price: number;
      at: string;
    }[];
  };
  nearAchievements: {
    key: string;
    name: string;
    icon: string | null;
    current: number;
    target: number;
  }[];
  tomorrow: string[];
}

// 排行榜（/rankings）：跨遊戲累積榜。公開榜單不含 LINE userId。
export interface LevelRankRow {
  rank: number;
  level: number;
  experience: number;
  prestigeCount: number;
  awakened: boolean;
  blessingIds: number[];
  buildTag: string | null;
  displayName: string;
  pictureUrl: string | null;
}
export interface CountRankRow {
  displayName: string;
  cnt: number;
  pictureUrl: string | null;
}
export interface GodStoneRankRow {
  displayName: string;
  amount: number | string;
  pictureUrl: string | null;
}
export interface SupportRankRow {
  rank: number;
  display_name: string;
  picture_url: string | null;
  months: number;
}
export interface SupportMe {
  has_support: boolean;
  hidden: boolean;
  months: number;
  rank: number | null;
}
export interface MyRank {
  rank: number;
  value: number;
}
export interface MyRanks {
  level: { rank: number; level: number; experience: number; prestigeCount: number } | null;
  gacha: MyRank | null;
  godStone: MyRank | null;
  achievement: MyRank | null;
}

// ── 賽馬（蘭德索爾盃）/api/race ──

export type RaceStatus = "betting" | "running" | "finished";

export interface RaceInfo {
  id: number;
  status: RaceStatus;
  round: number;
  winner_runner_id: number | null;
  betting_end_at: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface RaceRunner {
  id: number;
  lane: number;
  position: number;
  stamina: number;
  /** stunned：被絆腳索絆住，下一回合原地不動 */
  status: "normal" | "stunned" | "slowed";
  character_name: string;
  avatar_url: string | null;
}

export interface RaceEventRow {
  id: number;
  round: number;
  event_type: string;
  description: string;
}

export interface RaceOdds {
  runnerId: number;
  /** MySQL SUM，可能是字串 */
  pool: number | string;
}

export interface RaceSettlement {
  totalPool: number;
  prizePool: number;
  winnerPool: number;
  feeRate: number;
  /** 押中冠軍的人每 1 顆拿回幾顆；沒人押中是 null（全數退回） */
  multiplier: string | null;
}

/** GET /api/race/:raceId；GET /api/race/current 沒有比賽時只回 { race: null } */
export interface RaceDetail {
  race: RaceInfo;
  trackLength: number;
  runners: RaceRunner[];
  events: RaceEventRow[];
  odds: RaceOdds[];
  /** 只有 /current 有 */
  betRules?: { minAmount: number; maxAmount: number; feeRate: number };
  /** 已結束才有 */
  settlement?: RaceSettlement;
  betStats?: { totalBets: number; totalBettors: number; winnerBets: number };
}

/** GET /api/race/history */
export interface RaceHistoryItem {
  id: number;
  round: number;
  finished_at: string;
  winner_name: string;
  winner_avatar: string | null;
}

/** GET /api/race/current/my-bets（登入） */
export interface RaceMyBet {
  id: number;
  race_id: number;
  runner_id: number;
  amount: number;
  /** null = 還沒結算；0 = 沒押中 */
  payout: number | null;
}

/** GET /api/race/my-history（登入） */
export interface RaceBetHistoryItem extends RaceMyBet {
  character_name: string;
  race_status: RaceStatus;
  winner_runner_id: number | null;
  finished_at: string | null;
}

// ---- 贊助帳本（/api/owner/sponsorships*，僅擁有者）----

export interface SponsorPlayer {
  /** user 表的數字 id（不是 LINE userId） */
  id: number;
  displayName: string | null;
  pictureUrl: string | null;
}

/** GET /api/owner/sponsorships/players?q= */
export interface SponsorPlayerHit extends SponsorPlayer {
  userId: string;
}

export interface Sponsorship {
  id: number;
  type: "new" | "history";
  userId: number | null;
  /** 兩位小數的字串，不經浮點 */
  amount: string;
  receivedAt: string;
  paymentMethod: string | null;
  externalRef: string | null;
  note: string | null;
  cardKey: string | null;
  cardCount: number;
  boundAt: string | null;
  createdAt: string;
  player?: SponsorPlayer | null;
}

export interface SponsorCoupon {
  serialNumber: string;
  /** 0 未使用、1 已使用 */
  status: number;
  usedAt: string | null;
}

export interface SponsorshipDetail extends Sponsorship {
  coupons: SponsorCoupon[];
}

export interface SponsorshipPage {
  items: Sponsorship[];
  page: number;
  perPage: number;
  total: number;
}

/** GET /api/owner/sponsorships/overview */
export interface SponsorshipOverview {
  totalAmount: string;
  monthAmount: string;
  count: number;
  unboundCount: number;
}

/** GET /api/owner/sponsorships/players/:id/summary */
export interface SponsorPlayerSummary {
  userId: number;
  player: SponsorPlayer | null;
  totalAmount: string;
  sponsorships: SponsorshipDetail[];
}

export interface SubscribeCardOption {
  key: string;
  name: string;
  price: number;
  duration: number;
}

/** POST /api/owner/sponsorships */
export interface SponsorshipCreated {
  created: boolean;
  sponsorship: Sponsorship;
  serialNumbers: string[];
}

export type OrderType = "sell" | "buy";

/** GET /api/public-market/summary */
export interface MarketSummary {
  balance: number;
  myOpenCount: number;
  maxOpen: number;
  totalOpenCount: number;
  feePercent: number;
}

/** GET /api/public-market/characters?orderType= */
export interface MarketCharacter {
  itemId: number;
  orderType: OrderType;
  name: string;
  star: number;
  headImage: string;
  listingCount: number;
  /** 賣單：最低售價；收購單：最高收購價 */
  bestPrice: number;
}

export type ListingStatus = "open" | "sold" | "cancelled" | "invalid";

/** 掛單（各端點欄位略有不同：開放中的單沒有對手方） */
export interface MarketListing {
  id: number;
  itemId: number;
  orderType: OrderType;
  name: string;
  star: number;
  headImage: string | null;
  price: number;
  fee: number;
  netProceeds: number;
  status?: ListingStatus;
  sellerId?: string | null;
  sellerName?: string | null;
  buyerId?: string | null;
  buyerName?: string | null;
  /** 這張單是不是我發的 */
  mine?: boolean;
  createdAt: string;
  soldAt?: string | null;
  closedAt?: string | null;
  refundedAmount?: number;
}

/** GET /api/public-market/my-listings 的 closed */
export interface ClosedListing extends MarketListing {
  role: "seller" | "buyer";
  counterpartyId: string | null;
  counterpartyName: string | null;
}

/** GET /api/public-market/listings/:id */
export interface ListingDetail extends MarketListing {
  status: ListingStatus;
  viewer: {
    balance: number;
    ownsCharacter: boolean;
    isSeller: boolean;
    isRequester: boolean;
    canBuy: boolean;
    canFulfill: boolean;
    blockReason: string | null;
  };
}

export type RecapHighlightKey = "chat" | "gacha" | "janken" | "signin" | "achievements" | "race";

/** GET /api/me/recap：bin/YearRecapBuild.js 預先算好的年度回顧，沒有資料的段落不會出現 */
export interface Recap {
  year: number;
  chat?: {
    messages: number;
    activeDays: number;
    longestStreak: number;
    /** YYYY-MM-DD */
    peakDate: string;
    peakMessages: number;
    percentile: number;
    /** 凌晨 2–5 點有發言的天數；來源從 2026 年 11 月下旬起才完整保留 */
    lateNights?: number;
  };
  keywords?: { keyword: string; count: number }[];
  gacha?: {
    pulls: number;
    rainbow: number;
    rainbowRate: number;
    percentile: number;
    /** 抽滿 100 抽才有 */
    luckPercentile?: number;
    favorite?: { name: string; image: string; count: number };
  };
  janken?: {
    matches: number;
    wins: number;
    loses: number;
    draws: number;
    maxStreak: number;
    favoriteChoice?: "rock" | "paper" | "scissors";
    nemesis?: { name: string | null; matches: number };
    percentile: number;
  };
  signin?: { days: number; makeup: number; percentile: number };
  achievements?: {
    unlocked: number;
    rarest?: { name: string; icon: string; owners: number };
    percentile: number;
  };
  prestige?: { count: number };
  race?: { bets: number; hits: number; maxPayout: number; net: number; percentile: number };
  highlight: { key: RecapHighlightKey; percentile: number };
}

/** GET /api/public-market/recent-trades */
export interface RecentTrade {
  id: number;
  itemId: number;
  orderType: OrderType;
  name: string;
  star: number;
  headImage: string | null;
  price: number;
  soldAt: string;
}
