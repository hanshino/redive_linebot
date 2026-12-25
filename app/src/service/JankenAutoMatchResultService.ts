/**
 * 自動配對的個人結果讀取面：某位玩家某一天的配對結果（今日 / 歷史）。
 * 由 HTTP handler 與 TodayService 共用。
 */
import moment from "moment";
import * as JankenAutoMatchParticipant from "../model/application/JankenAutoMatchParticipant";
import type { JankenAutoMatchParticipantRow } from "../model/application/JankenAutoMatchParticipant";
import * as JankenAutoMatchRun from "../model/application/JankenAutoMatchRun";
import * as JankenRecords from "../model/application/JankenRecords";
import * as JankenResult from "../model/application/JankenResult";
import * as SubscribeUser from "../model/application/SubscribeUser";
import * as UserAutoPreference from "../model/application/UserAutoPreference";
import * as UserModel from "../model/application/UserModel";
import { toUtc8Date } from "../util/date";
import type { Outcome } from "./JankenSettlementService";

const TPE_OFFSET_MINUTES = 8 * 60;
const SCHEDULE_HOUR = 21;
const RESULT: Readonly<Record<number, Outcome>> = Object.freeze({ 0: "draw", 1: "win", 2: "lose" });

export interface AutoMatchDetail {
  result: Outcome;
  choice: string | null;
  opponentChoice: string | null;
  occurredAt: Date;
  settlement: {
    betAmount: number;
    fee: number;
    eloChange: number | null;
    streakBroken: number | null;
    bountyWon: number;
  };
  opponent: { displayName: string; pictureUrl: string | null };
}

export interface AutoMatchResult {
  /** "YYYY-MM-DD"（Asia/Taipei 曆日） */
  run_date: string;
  status: "completed" | "bye" | "failed" | "not_executed";
  reason: string | null;
  match: AutoMatchDetail | null;
}

function response(
  runDate: string,
  status: AutoMatchResult["status"],
  reason: string | null,
  match: AutoMatchDetail | null = null
): AutoMatchResult {
  return { run_date: runDate, status, reason, match };
}

async function isCurrentlyParticipating(userId: string, now: Date): Promise<boolean> {
  const [preference, subscriptions] = await Promise.all([
    UserAutoPreference.findByUserId(userId),
    SubscribeUser.findAllByUser(userId),
  ]);
  return (
    preference?.auto_match_enabled === 1 && SubscribeUser.hasActiveAutoMatchAt(subscriptions, now)
  );
}

function textOr<T>(value: string | null | undefined, fallback: T): string | T {
  return value === null || value === undefined || value === "" ? fallback : value;
}

async function completedResult(
  participant: JankenAutoMatchParticipantRow,
  runDate: string
): Promise<AutoMatchResult> {
  const { match_id: matchId, user_id: userId, opponent_user_id: opponentId } = participant;
  const unavailable = response(runDate, "failed", "result_unavailable");
  if (matchId === null) return unavailable;

  const record = await JankenRecords.findAutoMatch(matchId);
  const ownResult = await JankenResult.findResult(matchId, userId);
  const result = ownResult === undefined ? undefined : RESULT[ownResult];
  if (!record || result === undefined) return unavailable;

  const profile = opponentId === null ? undefined : await UserModel.findByPlatformId(opponentId);
  const isP1 = participant.role === JankenAutoMatchParticipant.ROLE.P1;
  return response(runDate, "completed", null, {
    result,
    choice: isP1 ? record.p1_choice : record.p2_choice,
    opponentChoice: isP1 ? record.p2_choice : record.p1_choice,
    occurredAt: record.created_at,
    settlement: {
      betAmount: record.bet_amount,
      fee: record.bet_fee,
      // The durable record stores only the winner's ELO delta. Never infer a loser's delta by
      // negation: lossFactor means it is not necessarily symmetric.
      eloChange: result === "win" ? record.elo_change : null,
      streakBroken: record.streak_broken,
      bountyWon: result === "win" ? (record.bounty_won ?? 0) : 0,
    },
    opponent: {
      displayName: textOr(profile?.display_name, "unknown"),
      pictureUrl: textOr(profile?.picture_url, null),
    },
  });
}

export async function resultForParticipant(
  participant: JankenAutoMatchParticipantRow,
  runDate: string
): Promise<AutoMatchResult> {
  switch (participant.status) {
    case JankenAutoMatchParticipant.STATUS.COMPLETED:
      return await completedResult(participant, runDate);
    case JankenAutoMatchParticipant.STATUS.BYE:
      return response(runDate, "bye", "no_opponent");
    case JankenAutoMatchParticipant.STATUS.FAILED:
      return response(runDate, "failed", "match_failed");
    case JankenAutoMatchParticipant.STATUS.NOT_STARTED:
      return response(runDate, "failed", "not_started");
    default:
      return response(runDate, "failed", "invalid_manifest_status");
  }
}

export async function getTodayResult(userId: string, now = new Date()): Promise<AutoMatchResult> {
  const runDate = toUtc8Date(now);
  const participant = await JankenAutoMatchParticipant.findByUserAndDate(userId, runDate);
  if (participant) return await resultForParticipant(participant, runDate);

  const run = await JankenAutoMatchRun.findByDate(runDate);
  if (run) return response(runDate, "not_executed", "not_in_run");

  const participating = await isCurrentlyParticipating(userId, now);
  if (!participating) return response(runDate, "not_executed", "not_participating");

  const taipeiNow = moment(now).utcOffset(TPE_OFFSET_MINUTES);
  return taipeiNow.hour() < SCHEDULE_HOUR
    ? response(runDate, "not_executed", "waiting_for_schedule")
    : response(runDate, "not_executed", "run_not_executed");
}

/** 最近有參加的日子，新到舊，最多 `limit` 天。 */
export async function getRecentResults(userId: string, limit: number): Promise<AutoMatchResult[]> {
  const participants = await JankenAutoMatchParticipant.findRecentByUser(userId, limit);
  // ponytail: at most 60 rows, ~3 queries per completed result; batch if this ceiling grows.
  return await Promise.all(
    participants.map(participant =>
      // mysql2 parses DATE at +08:00 midnight, independent of the Node process timezone.
      resultForParticipant(participant, toUtc8Date(participant.run_date))
    )
  );
}
