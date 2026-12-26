import moment from "moment";
import * as PlayerStatusService from "../../service/user/PlayerStatusService";
import * as PrestigeService from "../../service/chatlevel/PrestigeService";
import * as XpHistoryService from "../../service/chatlevel/XpHistoryService";
import * as MeTemplate from "../../templates/user/me";
import * as PrestigeStatusTemplate from "../../templates/chatlevel/PrestigeStatus";
import * as XpHistoryBubble from "../../templates/chatlevel/XpHistoryBubble";
import { getLiffUri } from "../../templates/common";
import { avatarUrl } from "../../util/flexAsset";
import { DefaultLogger } from "../../util/logger";
import { time } from "../../util/timing";
import { groupNameOrNull, memberProfile, memberProfileOrNull } from "../common/lineProfiles";

/** What these commands use of the bot context. */
interface BotContext {
  event: {
    source: {
      type: string;
      userId?: string;
      groupId?: string;
      /** The speaker's cached profile, which may hold null, is merged into the source. */
      displayName?: string | null;
      pictureUrl?: string | null;
    };
  };
  replyText: (message: string) => Promise<unknown>;
  replyFlex: (altText: string, contents: object) => Promise<unknown>;
}

/** The commands mounted for a known player only. */
interface PlayerContext extends BotContext {
  event: { source: BotContext["event"]["source"] & { userId: string } };
}

// v2 合併了頁面：經驗歷程併進說話等級，簽到月曆是首頁的抽屜（舊網址仍有轉址，給舊卡片用）
const PRESTIGE_LIFF_PATH = "/prestige";
const SIGNIN_LIFF_PATH = "/?stamps=1";
const STONES_LIFF_PATH = "/stones";

/** `value`, or `fallback` when it is absent or empty. */
function textOr(value: string | null | undefined, fallback: string): string {
  return value === undefined || value === null || value === "" ? fallback : value;
}

/**
 * 顯示個人狀態，現複合了其他布丁系統的資訊
 * @param props.userId 要查詢的玩家，預設為發話者
 */
export async function showStatus(context: BotContext, props?: { userId?: string }): Promise<void> {
  try {
    const { source } = context.event;
    const userId = props?.userId ?? source.userId ?? "";
    const profile =
      source.type === "user"
        ? source
        : await time("me.lineProfile", () => memberProfile(source.groupId, userId));
    const displayName = textOr(profile.displayName, "");

    if (userId === "" || displayName === "") {
      await context.replyText("獲取失敗，無法辨識用戶");
      throw new Error("userId or displayName is empty");
    }

    const status = await PlayerStatusService.getStatus(userId);
    const bubbles = MeTemplate.buildBubbles({
      ...status,
      displayName,
      pictureUrl: avatarUrl(profile.pictureUrl),
      signinUri: getLiffUri("full", SIGNIN_LIFF_PATH),
      xpHistoryUri: getLiffUri("full", PRESTIGE_LIFF_PATH),
      stonesUri: userId === source.userId ? getLiffUri("full", STONES_LIFF_PATH) : null,
    });

    await time("me.reply", () =>
      context.replyFlex(`${displayName} 的狀態`, { type: "carousel", contents: bubbles })
    );
  } catch (e) {
    DefaultLogger.error(e);
  }
}

/** The restriction_meta column is JSON, which the driver may hand over parsed or as text. */
function parseRestrictionMeta(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    const meta: unknown = JSON.parse(raw);
    return meta;
  } catch {
    return null;
  }
}

/** The card's view of the trial under way; the template takes the table's column names. */
function activeTrialFields(
  trial: PrestigeService.PrestigeStatus["activeTrial"]
): Pick<
  PrestigeStatusTemplate.PrestigeStatusCard,
  "activeTrial" | "activeTrialProgress" | "activeTrialRemainingDays" | "activeTrialDeadlineLabel"
> {
  if (!trial) {
    return {
      activeTrial: null,
      activeTrialProgress: 0,
      activeTrialRemainingDays: null,
      activeTrialDeadlineLabel: null,
    };
  }
  const expiresAt = moment(trial.expiresAt);
  return {
    activeTrial: {
      id: trial.id,
      star: trial.star,
      display_name: trial.displayName,
      required_exp: trial.requiredExp,
      restriction_meta: parseRestrictionMeta(trial.restrictionMeta),
    },
    activeTrialProgress: trial.progress,
    activeTrialRemainingDays: Math.max(0, expiresAt.diff(moment(), "days")),
    activeTrialDeadlineLabel: expiresAt.format("MM/DD"),
  };
}

/**
 * `!轉生狀態` — Flex bubble of prestige progress (4 scenarios: honeymoon /
 * in-trial / ready-to-prestige / awakened).
 */
export async function showPrestigeStatus(context: PlayerContext): Promise<void> {
  try {
    const { source } = context.event;
    const { userId } = source;

    const profile =
      source.type === "user" ? source : await memberProfileOrNull(source.groupId, userId);
    const status = await PrestigeService.getPrestigeStatus(userId);
    const { awakened, levelProgress, readyTrial } = status;

    const flex = PrestigeStatusTemplate.build({
      displayName: textOr(profile?.displayName, "你"),
      pictureUrl: profile?.pictureUrl,
      prestigeCount: status.prestigeCount,
      awakened,
      level: status.currentLevel,
      expCurrent: levelProgress.current,
      expNext: levelProgress.needed,
      expRate: levelProgress.percent,
      ...activeTrialFields(status.activeTrial),
      readyTrial:
        !awakened && readyTrial
          ? { star: readyTrial.star, display_name: readyTrial.displayName }
          : null,
      ownedBlessings: status.ownedBlessingDetails.map(blessing => ({
        slug: blessing.slug,
        display_name: blessing.displayName,
      })),
      liffUri: getLiffUri("full", PRESTIGE_LIFF_PATH),
    });

    await context.replyFlex(flex.altText, flex.contents);
  } catch (e) {
    DefaultLogger.error(e);
  }
}

/** `#經驗歷程` — Flex bubble of today's XP summary + last event breakdown. */
export async function showXpHistory(context: PlayerContext): Promise<void> {
  try {
    const { type, userId } = context.event.source;

    const summary = await XpHistoryService.buildSummary(userId);
    const lastGroupId = summary.last_event?.group_id ?? "";
    const groupName =
      lastGroupId === "" || type === "user" ? null : await groupNameOrNull(lastGroupId);

    const liffUri = getLiffUri("full", PRESTIGE_LIFF_PATH);
    const flex = XpHistoryBubble.build({ summary, groupName, liffUri });
    await context.replyFlex(flex.altText, flex.contents);
  } catch (e) {
    DefaultLogger.error(e);
  }
}
