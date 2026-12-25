// Shared palette + flex primitives for the prestige announcements
// (Lv50CTA / Lv100CTA / Lv100NoTrialCTA / TrialEnter).
//
// These builders sit beside the services because a service queues their output for a group from
// cron or HTTP, where no controller is there to render a template. They stay pure: data in,
// message out. A card a LINE command replies with belongs in src/templates.

import type { FlexNode } from "../../../util/flexNode";
import { FALLBACK_AVATAR, PRESTIGE, SURFACE } from "../../../util/flexTheme";

/** What broadcastQueue.pushEvent takes as `flex`. */
export interface FlexAnnouncement {
  altText: string;
  contents: FlexNode;
}

/** The player an announcement is about, as the LINE profile gave them. */
export interface AnnouncedPlayer {
  displayName?: string | null | undefined;
  /** Falls back to a default picture. */
  pictureUrl?: string | null | undefined;
}

export const PRESTIGE_PURPLE = PRESTIGE.purple;
export const PRESTIGE_GOLD = PRESTIGE.gold;
export const PRESTIGE_LILAC = PRESTIGE.lilac;
export const PRESTIGE_CAP = 5;
const PRESTIGE_PURPLE_DEEP = PRESTIGE.deep;

/** `value`, or `fallback` when it is absent or empty. */
function textOr(value: string | null | undefined, fallback: string): string {
  return value === undefined || value === null || value === "" ? fallback : value;
}

export function playerName(displayName: string | null | undefined): string {
  return textOr(displayName, "玩家");
}

export function avatarBubble(pictureUrl: string | null | undefined): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    width: "36px",
    height: "36px",
    cornerRadius: "18px",
    backgroundColor: PRESTIGE_PURPLE_DEEP,
    borderColor: PRESTIGE_GOLD,
    borderWidth: "1.5px",
    flex: 0,
    contents: [
      {
        type: "image",
        url: textOr(pictureUrl, FALLBACK_AVATAR),
        size: "full",
        aspectMode: "cover",
        aspectRatio: "1:1",
      },
    ],
  };
}

export function levelBadge(text = "Lv.100"): FlexNode {
  return {
    type: "box",
    layout: "vertical",
    backgroundColor: PRESTIGE_PURPLE_DEEP,
    cornerRadius: "10px",
    paddingTop: "3px",
    paddingBottom: "3px",
    paddingStart: "10px",
    paddingEnd: "10px",
    borderColor: PRESTIGE_GOLD,
    borderWidth: "1px",
    flex: 0,
    contents: [
      {
        type: "text",
        text,
        color: PRESTIGE_GOLD,
        size: "xs",
        weight: "bold",
        align: "center",
      },
    ],
  };
}

export function bulletRow(num: string, text: string): FlexNode {
  return {
    type: "box",
    layout: "baseline",
    spacing: "sm",
    contents: [
      { type: "text", text: num, color: PRESTIGE_GOLD, size: "sm", weight: "bold", flex: 0 },
      { type: "text", text, color: SURFACE.textMuted, size: "sm", wrap: true },
    ],
  };
}
