// What the prestige announcements (Lv50CTA / Lv100CTA / Lv100NoTrialCTA / TrialEnter) share.
//
// These builders sit beside the services because a service queues their output for a group from
// cron or HTTP, where no controller is there to render a template. They stay pure: data in,
// message out. A card a LINE command replies with belongs in src/templates.

import {
  card,
  heading,
  note,
  openUri,
  panel,
  playerAwning,
  primaryButton,
  row,
  withIcon,
} from "../../../util/flexKit";
import type { IconName } from "../../../util/flexIcon";
import type { FlexBubble, FlexNode } from "../../../util/flexNode";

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

export const PRESTIGE_CAP = 5;

export function playerName(displayName: string | null | undefined): string {
  return displayName === undefined || displayName === null || displayName === ""
    ? "玩家"
    : displayName;
}

export interface Milestone {
  displayName: string;
  pictureUrl: string | null | undefined;
  level: number;
  icon: IconName;
  headline: string;
  subtitle: string;
  body: readonly FlexNode[];
  button: { text: string; uri: string };
}

/** The card about one player reaching a level: who, what opened up and where to go. */
export function milestoneCard({
  displayName,
  pictureUrl,
  level,
  icon,
  headline,
  subtitle,
  body,
  button,
}: Milestone): FlexBubble {
  return card({
    title: playerAwning({
      displayName,
      pictureUrl,
      badge: `Lv.${String(level)}`,
      detail: `達成 Lv.${String(level)}`,
    }),
    body: [
      withIcon(icon, heading(headline, { size: "xl", wrap: true }), { spacing: "sm" }, "xl"),
      note(subtitle, { margin: "xs" }),
      ...body,
    ],
    actions: [primaryButton(button.text, openUri(button.text, button.uri))],
  });
}

/** A trial or a blessing: its mark, its name and what it does. */
export function featureRow(mark: FlexNode, name: string, desc: string): FlexNode {
  return panel(
    [
      row(
        [
          mark,
          heading(name, { flex: 0 }),
          note(desc, { flex: 1, align: "end", gravity: "center" }),
        ],
        { spacing: "sm" }
      ),
    ],
    { paddingAll: "10px" }
  );
}
