/**
 * U3：每日自動配對的 manifest（KTD1／KTD2）與每場執行交易（KTD3／KTD12）。
 * 誰跟誰配在一起由 JankenAutoMatchPairing 決定。
 */
import { randomUUID } from "node:crypto";
import config from "config";
import moment from "moment";
import * as JankenAutoMatchParticipant from "../../model/janken/JankenAutoMatchParticipant";
import type {
  JankenAutoMatchParticipantRow,
  NewParticipant,
} from "../../model/janken/JankenAutoMatchParticipant";
import * as JankenAutoMatchRun from "../../model/janken/JankenAutoMatchRun";
import * as JankenRecord from "../../model/janken/JankenRecord";
import * as SubscribeUser from "../../model/subscription/SubscribeUser";
import * as UserAutoPreference from "../../model/user/UserAutoPreference";
import type { UserAutoPreferenceRow } from "../../model/user/UserAutoPreference";
import { transaction, type Transaction } from "../../model/queryBuilder";
import { toUtc8Date } from "../../util/date";
import { errorInfo } from "../../util/errorInfo";
import { DefaultLogger } from "../../util/logger";
import { pairForDailyRun, type Rng } from "./jankenAutoMatchPairing";
import * as JankenService from "./JankenService";
import type { Authorization, Choice, SettledMatch, SettleParams } from "./JankenSettlementService";

export { pairForDailyRun } from "./jankenAutoMatchPairing";

const { STATUS, ROLE } = JankenAutoMatchParticipant;

/** 有界重試次數，比照 SubscribeCardExchangeService.REDEEM_MAX_ATTEMPTS 的風格。 */
export const EXECUTE_MAX_ATTEMPTS = 3;

function drawChoice(rng: Rng): Choice {
  const roll = Math.floor(rng() * 3);
  if (roll === 0) return "rock";
  return roll === 1 ? "paper" : "scissors";
}

const yesterdayOf = (runDate: string): string =>
  moment(runDate, "YYYY-MM-DD").subtract(1, "day").format("YYYY-MM-DD");

/**
 * 交易內鎖住該使用者所有 subscribe_user 列，並以固定 `now` 判斷 Plus 資格（R1／R4）。
 * 鎖序 ③ 的前半（subscribe_user）；與 KTD11 的 `start_at <= now < end_at` 邊界一致。
 */
async function lockActiveEligibility(
  trx: Transaction,
  userId: string,
  now: Date
): Promise<boolean> {
  const rows = await SubscribeUser.lockAllByUser(userId, trx);
  return SubscribeUser.hasActiveAutoMatchAt(rows, now);
}

export interface ManifestMatch {
  matchId: string;
  p1UserId: string;
  p2UserId: string;
}

export interface DailyManifest {
  /** false：當天已跑過 */
  claimed: boolean;
  runDate: string;
  matches: ManifestMatch[];
  byeUserIds: string[];
}

/**
 * 每日 manifest：claim（普通 INSERT 撞 PK 即當天已跑）→ 讀合格＋已開啟配對意願者 → R8 配對 →
 * 一次寫入不可變 manifest（對手、角色、預抽出拳、KTD12 快照、bye／not_started）。全部在同一交易內。
 *
 * @param params.runDate "YYYY-MM-DD"（Asia/Taipei 曆日）
 * @param params.now 資格判斷用的固定時鐘（KTD15）
 * @param params.rng 配對與出拳共用的 RNG（KTD15）
 * @param params.newMatchId 測試可注入；預設 uuid
 */
export async function createDailyManifest({
  runDate,
  now = new Date(),
  rng = Math.random,
  newMatchId = randomUUID,
}: {
  runDate: string;
  now?: Date;
  rng?: Rng;
  newMatchId?: () => string;
}): Promise<DailyManifest> {
  return await transaction(async trx => {
    const claimed = await JankenAutoMatchRun.tryClaim(runDate, trx);
    if (!claimed) return { claimed: false, runDate, matches: [], byeUserIds: [] };

    const rows = await UserAutoPreference.listAutoMatchCandidates(
      SubscribeUser.eligibleAutoMatchCardKeys,
      now,
      trx
    );

    const yesterdayByes = new Set(
      await JankenAutoMatchParticipant.findByeUserIds(yesterdayOf(runDate), trx)
    );
    const prefById = new Map(rows.map(row => [row.user_id, row]));
    // 配對用的「下注意願」= 是否開啟下注同意（R8 第二項），只看 enabled，不看 cap：
    // cap 只影響 U3 execution 實際結算金額（含 cap=0 導致免費對戰，R15），不該改變 R8 的分類優先序，
    // 否則 cap=0 但仍想下注的使用者會被錯配到「不下注」池，違反「同下注意願優先」。
    const candidates = rows.map(row => ({
      userId: row.user_id,
      wantsBet: row.auto_match_bet_enabled === 1,
      wasByeYesterday: yesterdayByes.has(row.user_id),
    }));
    const { pairs, byeUserIds } = pairForDailyRun(candidates, { rng });

    const snapshotOf = (
      userId: string
    ): Pick<NewParticipant, "match_generation" | "bet_enabled" | "bet_generation" | "bet_cap"> => {
      const pref = prefById.get(userId);
      if (!pref) throw new Error("[AutoJanken] paired a user who is not a candidate");
      return {
        match_generation: pref.auto_match_generation,
        bet_enabled: pref.auto_match_bet_enabled === 1,
        bet_generation: pref.auto_match_bet_generation,
        bet_cap: pref.auto_match_bet_cap,
      };
    };

    const manifest: NewParticipant[] = [];
    const matches: ManifestMatch[] = [];
    for (const { userAId, userBId } of pairs) {
      const matchId = newMatchId();
      const p1Choice = drawChoice(rng);
      const p2Choice = drawChoice(rng);
      manifest.push({
        run_date: runDate,
        user_id: userAId,
        match_id: matchId,
        role: ROLE.P1,
        opponent_user_id: userBId,
        choice: p1Choice,
        status: STATUS.NOT_STARTED,
        ...snapshotOf(userAId),
      });
      manifest.push({
        run_date: runDate,
        user_id: userBId,
        match_id: matchId,
        role: ROLE.P2,
        opponent_user_id: userAId,
        choice: p2Choice,
        status: STATUS.NOT_STARTED,
        ...snapshotOf(userBId),
      });
      matches.push({ matchId, p1UserId: userAId, p2UserId: userBId });
    }
    for (const userId of byeUserIds) {
      manifest.push({
        run_date: runDate,
        user_id: userId,
        status: STATUS.BYE,
        ...snapshotOf(userId),
      });
    }
    if (manifest.length > 0) await JankenAutoMatchParticipant.insertManifest(manifest, trx);

    return { claimed: true, runDate, matches, byeUserIds };
  });
}

/**
 * KTD12 授權交集（在 core 的 ② 之後、④ 之前被呼叫；負責鎖序 ③）。
 * 參與：訂閱仍有效 且 即時 enabled 且 快照 generation === 即時 generation，任一方不成立 → 不進行（該場 failed）。
 * 下注：雙方都 快照 enabled && 即時 enabled && generation 相同 才算同意；cap 取 min(快照, 即時)；
 *       candidate = min(雙方 cap)，低於手動對戰既有最低下注額則視為不下注。只縮不擴。
 */
async function authorizeParticipants(
  { trx, participants }: { trx: Transaction; participants: JankenAutoMatchParticipantRow[] },
  now: Date
): Promise<Authorization> {
  const ordered = [...participants].sort((a, b) => (a.user_id < b.user_id ? -1 : 1));
  const eligible = new Map<string, boolean>();
  for (const { user_id } of ordered) {
    eligible.set(user_id, await lockActiveEligibility(trx, user_id, now));
  }
  const prefs = new Map<string, UserAutoPreferenceRow | undefined>();
  for (const { user_id } of ordered) {
    prefs.set(user_id, await UserAutoPreference.lockByUserId(user_id, trx));
  }

  const caps: number[] = [];
  for (const p of ordered) {
    const pref = prefs.get(p.user_id);
    if (
      eligible.get(p.user_id) !== true ||
      pref?.auto_match_enabled !== 1 ||
      pref.auto_match_generation !== p.match_generation
    ) {
      return { proceed: false, reason: `participation_revoked:${String(p.role)}` };
    }

    const betConsent =
      p.bet_enabled === 1 &&
      pref.auto_match_bet_enabled === 1 &&
      pref.auto_match_bet_generation === p.bet_generation;
    caps.push(betConsent ? Math.min(p.bet_cap, pref.auto_match_bet_cap) : 0);
  }

  const minBet = config.get<number>("minigame.janken.bet.minAmount");
  const lowestCap = Math.min(...caps);
  const betCandidate = Number.isSafeInteger(lowestCap) && lowestCap >= minBet ? lowestCap : 0;
  return { proceed: true, betCandidate };
}

export interface ExecutionResult {
  matchId: string;
  /** 執行後 manifest 上的狀態；missing 表示找不到這場 */
  status: JankenAutoMatchParticipantRow["status"] | "missing";
  /** 這場已被推進過，這次沒有執行結算 */
  skipped?: true;
  result?: SettledMatch;
  error?: unknown;
  attempts: number;
}

async function currentStatus(matchId: string): Promise<ExecutionResult["status"]> {
  const [first] = await JankenAutoMatchParticipant.findByMatchId(matchId);
  return first?.status ?? "missing";
}

/**
 * 執行一場 manifest 中的對戰：manifest 固定的對手／角色／出拳不重抽；整場在一個交易內結算
 * （KTD3 inline funding），失敗 rollback 後用 status-only CAS 標 failed；只對 deadlock／lock-wait 有界重試。
 * 已 completed／failed 的場次直接跳過（AE9／AE13：重啟不重打、不二扣）。
 *
 * `now` 與 `clock` 是兩個分離的時間來源：`now`（事件歸屬時鐘）只用來寫 `occurred_at`（不影響
 * 已固定的 `run_date`），代表這場「事實上發生」的時間點；`clock`（授權檢查時鐘）決定 R4／KTD12
 * 資格重讀當下要用哪個時間點判斷 `subscribe_user` 是否仍有效——manifest 建立後到實際執行可能
 * 隔了一段時間（甚至整批延後執行），若沿用建立 manifest 當下的 `now` 判資格，訂閱在這段期間內
 * 到期也不會被抓到。`clock` 在每一次 transaction attempt「開始時」呼叫一次並固定傳入該次
 * attempt 的 `authorize`，同一 attempt 內不重讀；跨 attempt（例如 deadlock 重試）則重新呼叫，
 * 讓重試中途才過期的訂閱也能在下一次 attempt 被抓到。
 *
 * @param params.now 事件歸屬（`occurred_at`）時鐘；不影響授權檢查。
 * @param params.clock 授權檢查（R4／KTD12）時鐘。未提供時退回 `() => now`，
 *   維持既有「只傳 now」呼叫方式的相容行為；生產進入點（`runDailyAutoMatch`）會明確傳入
 *   獨立於 `now` 的即時 `clock`，不應由本函式的預設值決定生產行為。
 */
export async function executeMatch({
  matchId,
  now = new Date(),
  clock = () => now,
  maxAttempts = EXECUTE_MAX_ATTEMPTS,
}: {
  matchId: string;
  now?: Date;
  clock?: () => Date;
  maxAttempts?: number;
}): Promise<ExecutionResult> {
  const participants = await JankenAutoMatchParticipant.findByMatchId(matchId);
  const [first] = participants;
  if (!first || participants.length !== 2) return { matchId, status: "missing", attempts: 0 };
  if (participants.some(p => p.status !== STATUS.NOT_STARTED)) {
    return { matchId, status: first.status, skipped: true, attempts: 0 };
  }
  const p1 = participants.find(p => p.role === ROLE.P1);
  const p2 = participants.find(p => p.role === ROLE.P2);
  if (!p1 || !p2) throw new Error(`[AutoJanken] manifest roles missing match_id=${matchId}`);
  // DATE 欄位經 +08 連線回來是 Date 物件；用 UTC+8 折回曆日，避免行程 TZ 不同時少一天。
  const runDate = toUtc8Date(p1.run_date);

  // manifest 已固定（對手／角色／出拳），跨 attempt 只重跑交易、不重抽；授權檢查時鐘則每次重取。
  const baseParams = {
    matchId,
    groupId: null,
    p1UserId: p1.user_id,
    p2UserId: p2.user_id,
    // 沒有出拳的列不是合法的對戰：結算會拒絕空字串，這場就標成 failed。
    p1Choice: p1.choice ?? "",
    p2Choice: p2.choice ?? "",
    funding: "inline",
    source: JankenRecord.SOURCE.AUTO,
  } as const;

  let lastError: unknown;
  let attempts = 0;
  while (attempts < maxAttempts) {
    attempts += 1;
    // 每次 attempt 開始才取一次時間，同一 attempt 內固定（傳給 authorize 的是這個值，不是 clock 本身）。
    const eligibilityNow = clock();
    const params: SettleParams = {
      ...baseParams,
      auto: {
        runDate,
        occurredAt: now,
        authorize: ({ trx, participants: locked }) =>
          authorizeParticipants({ trx, participants: locked }, eligibilityNow),
      },
    };
    try {
      const result = await transaction(trx => JankenService.settleMatchInTransaction(trx, params));
      return { matchId, status: STATUS.COMPLETED, result, attempts };
    } catch (error) {
      lastError = error;
      if (!JankenService.isRetryableLockError(error)) break;
    }
  }

  const { code } = errorInfo(lastError);
  if (code === "MATCH_NOT_PENDING") {
    // 別的 worker 已把這場推進，不是失敗；回報當下狀態。
    return { matchId, status: await currentStatus(matchId), skipped: true, attempts };
  }

  DefaultLogger.error(
    `[AutoJanken] match failed match_id=${matchId} code=${String(code)} attempts=${String(attempts)}`
  );
  // rollback 之後的極短 status-only CAS；不含任何金流。
  await JankenAutoMatchParticipant.markFailed(matchId);
  return { matchId, status: await currentStatus(matchId), error: lastError, attempts };
}

export interface DailyRunResult extends DailyManifest {
  results: ExecutionResult[];
}

/**
 * 一天一次的完整流程：claim＋manifest → 逐場獨立交易。claim 失敗（當天已跑）直接結束、不重打。
 *
 * `now`／`clock` 語意同 `executeMatch`：`now` 只決定 manifest 建立當下的資格快照與每場的
 * `occurred_at` 事件歸屬時間；`clock` 是每場執行、每次 attempt 各自重新取值的授權檢查時鐘，
 * 預設 `() => new Date()`——若把整批 `now` 原樣塞進 `clock`，晚執行（甚至隔一段時間才跑）的
 * 場次就會用 manifest 建立當下的舊時間判斷訂閱是否仍有效，這正是本次要修的錯誤，不能重犯。
 */
export async function runDailyAutoMatch({
  runDate,
  now = new Date(),
  clock = () => new Date(),
  rng = Math.random,
}: {
  runDate: string;
  now?: Date;
  clock?: () => Date;
  rng?: Rng;
}): Promise<DailyRunResult> {
  const manifest = await createDailyManifest({ runDate, now, rng });
  if (!manifest.claimed) return { ...manifest, results: [] };
  const results: ExecutionResult[] = [];
  for (const { matchId } of manifest.matches) {
    results.push(await executeMatch({ matchId, now, clock }));
  }
  return { ...manifest, results };
}
