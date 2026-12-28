// ATM 轉帳：申請放在 Redis，付款人在時限內確認才真的轉出女神石。
import { randomUUID } from "node:crypto";
import config from "config";
import { DefaultLogger } from "../../util/logger";
import { redis } from "../../util/redis";
import { redisKeys } from "../../util/redisKeys";
import * as AchievementEngineService from "../achievement/AchievementEngineService";
import type { EvaluationResult } from "../achievement/AchievementEngineService";
import * as StoneLedgerService from "./StoneLedgerService";

export interface TransferRequest {
  sourceId: string;
  targetId: string;
  amount: number;
  targetName: string;
}

export type ConfirmResult =
  | { status: "transferred"; request: TransferRequest; unlocked: EvaluationResult["unlocked"] }
  /** Expired, already confirmed, or someone else's: nothing to tell the player. */
  | { status: "ignored" }
  | { status: "samePlayer" | "notEnoughMoney" | "failed" };

/** 申請的有效秒數 */
export function countdownSeconds(): number {
  const seconds = config.get<unknown>("trade.transfer_countdown");
  if (typeof seconds !== "number") throw new TypeError("trade.transfer_countdown is not a number");
  return seconds;
}

function isTransferRequest(value: unknown): value is TransferRequest {
  return (
    typeof value === "object" &&
    value !== null &&
    "sourceId" in value &&
    typeof value.sourceId === "string" &&
    "targetId" in value &&
    typeof value.targetId === "string" &&
    "amount" in value &&
    typeof value.amount === "number" &&
    "targetName" in value &&
    typeof value.targetName === "string"
  );
}

async function findRequest(transferId: string): Promise<TransferRequest | null> {
  const stored = await redis.get(redisKeys.stoneTransfer(transferId));
  if (stored === null) return null;
  const request: unknown = JSON.parse(stored);
  return isTransferRequest(request) ? request : null;
}

/** 建立轉帳申請 @returns the id that confirms it */
export async function requestTransfer(request: TransferRequest): Promise<string> {
  const { sourceId, targetId, amount, targetName } = request;
  const transferId = randomUUID();
  await redis.set(
    redisKeys.stoneTransfer(transferId),
    JSON.stringify({ sourceId, targetId, amount, targetName }),
    { expiration: { type: "EX", value: countdownSeconds() } }
  );
  return transferId;
}

/** 確定交易：同一筆申請不論被確認幾次都只轉一次。 */
export async function confirmTransfer(transferId: string, userId: string): Promise<ConfirmResult> {
  const request = await findRequest(transferId);
  if (!request) {
    DefaultLogger.warn(`Transfer ${transferId} not found`);
    return { status: "ignored" };
  }
  const { sourceId, targetId, amount } = request;

  // 非本人進行轉帳確認
  if (userId !== sourceId) return { status: "ignored" };

  // 刪除申請即為「領取」：DEL 是原子的，同一筆申請被重複確認時只有一個會拿到 1，
  // 其餘的在這裡結束，不會重複轉帳。
  const claimed = await redis.del(redisKeys.stoneTransfer(transferId));
  if (claimed === 0) {
    DefaultLogger.warn(`Transfer ${transferId} already confirmed`);
    return { status: "ignored" };
  }

  if (sourceId === targetId) return { status: "samePlayer" };

  try {
    await StoneLedgerService.transfer({ fromUserId: sourceId, toUserId: targetId, amount });
  } catch (error) {
    if (error instanceof StoneLedgerService.InsufficientStoneError)
      return { status: "notEnoughMoney" };
    // 申請已被領取，不放回去：若交易其實已提交、只是回應沒收到，再確認一次會重複轉帳。
    // 使用者需要重新發起轉帳。
    DefaultLogger.error(error);
    return { status: "failed" };
  }
  DefaultLogger.info(
    `Transfer ${transferId} success. Source: ${sourceId}, Target: ${targetId}, Amount: ${String(amount)}`
  );

  const { unlocked } = await AchievementEngineService.evaluate(sourceId, "atm_transfer", {
    amount,
  }).catch(() => ({ unlocked: [] }));
  return { status: "transferred", request, unlocked };
}
