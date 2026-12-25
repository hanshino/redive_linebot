import type { Request, Response } from "express";
import * as GuildBattleService from "../../service/guildbattle/GuildBattleService";
import { requiredText } from "../../util/optionalText";
import { bodyFields } from "../../util/requestBody";

/**
 * 月份參數：YYYYMM 指定年月；1-12 是今年的那個月；其他一律當本月。
 */
function parseSignMonth(raw: string): { year: number; month: number } {
  const now = new Date();
  const ym = /^(\d{4})(\d{2})$/.exec(raw);
  const [year, month] = ym
    ? [Number(ym[1]), Number(ym[2])]
    : [now.getFullYear(), parseInt(raw, 10)];
  if (month >= 1 && month <= 12) return { year, month };
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

/** 取得群組三刀簽到表 */
export async function showSigninList(req: Request, res: Response): Promise<void> {
  const { year, month } = parseSignMonth(String(req.params["month"]));
  res.json(await GuildBattleService.getMonthSigninList(String(req.params["guildId"]), month, year));
}

/** 取得戰隊系統設定資訊 */
export async function getGuildBattleConfig(req: Request, res: Response): Promise<void> {
  const { signMessage } = await GuildBattleService.getConfig(String(req.params["guildId"]));
  res.json({ signMessage });
}

const isBlank = (value: unknown): boolean =>
  value === undefined || value === null || value === "" || value === 0 || value === false;

function refuse(res: Response, code: number, message: string): void {
  res.status(code).json({ message, name: "GuildBattle", code });
}

/** 修改戰隊系統設定檔 */
export async function updateGuildBattleConfig(req: Request, res: Response): Promise<void> {
  const { signMessage, notifyToken } = bodyFields(req.body);
  if (isBlank(signMessage) && isBlank(notifyToken)) {
    refuse(res, 400, "Bad Request");
    return;
  }

  const updated = await GuildBattleService.writeConfig(String(req.params["guildId"]), {
    ...(signMessage === undefined ? {} : { signMessage: requiredText(signMessage) }),
    ...(notifyToken === undefined ? {} : { notifyToken: requiredText(notifyToken) }),
  });
  if (!updated) {
    refuse(res, 403, "Update Failed");
    return;
  }
  res.status(200).json({});
}
