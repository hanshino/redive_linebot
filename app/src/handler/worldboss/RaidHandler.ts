import type { Request, Response } from "express";
import * as RaidEventService from "../../service/worldboss/RaidEventService";
import * as RaidRankingService from "../../service/worldboss/RaidRankingService";
import type { Board } from "../../service/worldboss/RaidRankingService";
import * as RaidSettlementService from "../../service/worldboss/RaidSettlementService";
import * as RaidStrikeService from "../../service/worldboss/RaidStrikeService";
import { taipeiDate } from "../../util/taipeiDate";
import { callerOf } from "../../util/sessionProfile";
import { fail, parseId, toApiDto } from "./worldBossApi";

const RANKING_LIMIT = 100;

function boardOf(value: unknown): Board {
  if (value === "damage" || value === "puzzle") return value;
  throw fail("INVALID_BOARD");
}

/** 今天的題目與王，加上玩家自己的刀、角色與昨天的獎勵；沒有開放時是預告與上一期 */
export async function show(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const [today, me, upcoming, latest, reward] = await Promise.all([
    RaidEventService.getToday(),
    RaidStrikeService.getPlayerDay(userId),
    RaidEventService.getUpcoming(),
    RaidEventService.getLatest(),
    RaidSettlementService.getYesterdayReward(userId),
  ]);
  res.json(toApiDto({ today, me, upcoming, latest, reward }));
}

/** 今日或本期的排名。只標出哪一列是自己，不給別人的 LINE ID。 */
export async function ranking(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const board = boardOf(req.query["board"]);
  const rows =
    req.query["scope"] === "event"
      ? await RaidRankingService.rankLatestEvent(board, RANKING_LIMIT)
      : await RaidRankingService.rankDay(board, taipeiDate(new Date()), RANKING_LIMIT);
  res.json(
    rows.map(({ name, score, ...row }, index) => ({
      rank: index + 1,
      name,
      score,
      me: row.userId === userId,
    }))
  );
}

export async function strike(req: Request, res: Response): Promise<void> {
  const { userId } = callerOf(req);
  const body: unknown = req.body;
  const input: { date?: unknown; unitIds?: unknown } =
    typeof body === "object" && body !== null ? body : {};
  const outcome = await RaidStrikeService.strike({
    userId,
    date: input.date,
    unitIds: input.unitIds,
  });
  res.json(toApiDto(outcome));
}

export async function listEvents(_req: Request, res: Response): Promise<void> {
  res.json(toApiDto(await RaidEventService.listEvents()));
}

export function listCast(_req: Request, res: Response): void {
  res.json(RaidEventService.listCast());
}

export async function createEvent(req: Request, res: Response): Promise<void> {
  const body: unknown = req.body;
  const id = await RaidEventService.createEvent(
    typeof body === "object" && body !== null ? body : {}
  );
  res.status(201).json({ id });
}

export async function cancelEvent(req: Request, res: Response): Promise<void> {
  await RaidEventService.cancelEvent(parseId(req.params["id"]));
  res.json({});
}
