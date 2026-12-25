import type { Request, Response } from "express";
import configCatalog from "../../../doc/GroupConfig.json";
import * as GroupConfigService from "../../service/group/GroupConfigService";
import { webhook as discordWebhook } from "../../util/discord";
import { DefaultLogger } from "../../util/Logger";
import { optionalText } from "../../util/optionalText";
import { bodyFields } from "../../util/requestBody";
import { Line } from "../../util/validation";

// The server POSTs to the webhook it is given, so only a real Discord webhook URL may be saved or
// tested: anything else would make it an open relay. The masked value fetchConfig hands to
// non-admins ("…/****") fails discordWebhook.isValid too.
const INVALID_WEBHOOK = { code: "invalid_webhook", message: "invalid webhook" };

/**
 * A Discord webhook URL is a bearer credential (anyone holding it can post to
 * the channel). Keep the webhook id so the UI can tell it is set, drop the token.
 */
function maskWebhook(url: string | null): string | null {
  if (url === null || url === "") return url;
  const base = /^(https:\/\/[^/]+\/api\/webhooks\/\d+\/)/.exec(url)?.[1];
  return base === undefined ? "****" : `${base}****`;
}

function refuse(res: Response, code: number, errMsg: string): void {
  res.status(403).json({ status: "fail", code, errMsg });
}

/** The group of the request; null once it has been refused for a malformed id. */
function groupIdOf(req: Request, res: Response): string | null {
  const { groupId } = req.params;
  if (typeof groupId === "string" && Line.verifyGroupId(groupId)) return groupId;
  refuse(res, 1, "Invalid groupId");
  return null;
}

/** The switches a group can turn on and off, with their titles and descriptions. */
export function listConfigs(_req: Request, res: Response): void {
  res.json(configCatalog);
}

/** 群組功能開關切換 */
export async function switchConfig(req: Request, res: Response): Promise<void> {
  const groupId = groupIdOf(req, res);
  if (groupId === null) return;
  const { name, status } = req.params;
  await GroupConfigService.writeConfig(groupId, String(name), Number(status) === 1 ? "Y" : "N");
  res.json({});
}

export async function fetchConfig(req: Request, res: Response): Promise<void> {
  const groupId = groupIdOf(req, res);
  if (groupId === null) return;

  const [GroupConfig, DiscordWebhook, WelcomeMessage, Sender] = await Promise.all([
    GroupConfigService.fetchConfig(groupId),
    GroupConfigService.getDiscordWebhook(groupId),
    GroupConfigService.getWelcomeMessage(groupId),
    GroupConfigService.getSender(groupId, { cache: false }),
  ]);
  res.json({
    GroupConfig,
    // Only people who can manage the group see the real URL.
    DiscordWebhook: req.groupAccess?.admin === true ? DiscordWebhook : maskWebhook(DiscordWebhook),
    WelcomeMessage,
    Sender,
  });
}

export async function setDiscordWebhook(req: Request, res: Response): Promise<void> {
  const { webhook } = bodyFields(req.body);
  const groupId = groupIdOf(req, res);
  if (groupId === null) return;
  if (!discordWebhook.isValid(webhook)) {
    res.status(400).json(INVALID_WEBHOOK);
    return;
  }

  await GroupConfigService.setDiscordWebhook(groupId, webhook);
  void discordWebhook.send(webhook, {
    content: "與LINE機器人綁定成功！",
    username: "Re:Dive Bot",
  });
  res.json({});
}

export async function removeDiscordWebhook(req: Request, res: Response): Promise<void> {
  const groupId = groupIdOf(req, res);
  if (groupId === null) return;
  await GroupConfigService.removeDicordWebhook(groupId);
  res.json({});
}

/** Posts a test message to the webhook of the request: 200 when Discord took it, else 403. */
export async function testDiscordWebhook(req: Request, res: Response): Promise<void> {
  const { webhook } = bodyFields(req.body);
  if (!discordWebhook.isValid(webhook)) {
    res.status(400).json(INVALID_WEBHOOK);
    return;
  }

  let isSuccess = false;
  try {
    isSuccess = await discordWebhook.test(webhook);
  } catch (error) {
    DefaultLogger.error("[group-config] webhook test failed", error);
  }
  res.status(isSuccess ? 200 : 403).send("");
}

/** 群組加入新成員歡迎語句設定 */
export async function setWelcomeMessage(req: Request, res: Response): Promise<void> {
  const { message } = bodyFields(req.body);
  const groupId = groupIdOf(req, res);
  if (groupId === null) return;
  if (message === undefined) throw new TypeError("The request carries no message");
  await GroupConfigService.setWelcomeMessage(groupId, optionalText(message));
  res.json({});
}

/** 設定群組發送人；空字串代表清除 */
export async function setSender(req: Request, res: Response): Promise<void> {
  const { name, iconUrl } = bodyFields(req.body);
  const isIcon = iconUrl === "" || /^https:.*?(jpg|jpeg|tiff|png)$/i.test(String(iconUrl));
  if (!/^.{0,20}$/.test(String(name)) || !isIcon) {
    refuse(res, 400, "Bad Request.");
    return;
  }

  await GroupConfigService.setSender(String(req.params["groupId"]), {
    name: name === "" ? null : optionalText(name),
    icon: iconUrl === "" ? null : optionalText(iconUrl),
  });
  res.json({});
}
