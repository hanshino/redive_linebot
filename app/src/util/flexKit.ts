/**
 * The parts every Flex card is built from, so all of them share one look: an awning header, a
 * paper ground, framed panels and pill buttons. See the "LINE Flex cards" section of
 * DESIGN.md. It lives in util because the queued prestige announcements are built in a service.
 */
import { avatarUrl, flexAsset } from "./flexAsset";
import { flexIcon, type IconName } from "./flexIcon";
import type { FlexBubble, FlexNode } from "./flexNode";
import { ACTION, AWNING, PAPER, REWARD } from "./flexTheme";

type Extra = Readonly<Record<string, unknown>>;

const GUTTER = "16px";
const STRIPES = 9;

export function row(contents: readonly FlexNode[], extra: Extra = {}): FlexNode {
  return { type: "box", layout: "horizontal", contents, ...extra };
}

export function column(contents: readonly FlexNode[], extra: Extra = {}): FlexNode {
  return { type: "box", layout: "vertical", contents, ...extra };
}

/** Body text: sm, in cocoa. */
export function label(text: string, extra: Extra = {}): FlexNode {
  return { type: "text", text, size: "sm", color: PAPER.text, ...extra };
}

/** Secondary text: xs, muted, wrapping. */
export function note(text: string, extra: Extra = {}): FlexNode {
  return {
    type: "text",
    text,
    size: "xs",
    color: PAPER.textMuted,
    wrap: true,
    ...extra,
  };
}

export function span(text: string, extra: Extra = {}): FlexNode {
  return { type: "span", text, ...extra };
}

/** One line of text in several styles; a span without a colour is muted. */
export function rich(spans: readonly FlexNode[], extra: Extra = {}): FlexNode {
  return {
    type: "text",
    size: "xs",
    contents: spans.map(part => ({ color: PAPER.textMuted, ...part })),
    ...extra,
  };
}

/** The heading of a part of a card. */
export function heading(text: string, extra: Extra = {}): FlexNode {
  return { type: "text", text, size: "sm", weight: "bold", color: PAPER.text, ...extra };
}

export function divider(extra: Extra = {}): FlexNode {
  return { type: "separator", color: PAPER.line, ...extra };
}

/** A name on the left and its value on the right. */
export function keyValue(name: string, value: string, valueExtra: Extra = {}): FlexNode {
  return row(
    [
      note(name, { flex: 0, wrap: false, gravity: "center" }),
      label(value, { align: "end", weight: "bold", flex: 1, ...valueExtra }),
    ],
    { spacing: "md" }
  );
}

/** A bar filled to `percent` (clamped to 0–100), pudding yellow unless told otherwise.
 * The frame shows how far it can go: no fill stands out enough from a pale track by itself. */
export function progressBar(
  percent: number,
  color: string = REWARD.main,
  extra: Extra = {}
): FlexNode {
  const width = Math.max(0, Math.min(100, Number.isNaN(percent) ? 0 : percent));
  const shape = { cornerRadius: "5px" };
  return column(
    [column([], { ...shape, height: "8px", width: `${String(width)}%`, backgroundColor: color })],
    {
      ...shape,
      height: "10px",
      backgroundColor: PAPER.card,
      borderWidth: "1px",
      borderColor: PAPER.frame,
      ...extra,
    }
  );
}

function chipBox(content: FlexNode, bg: string, extra: Extra): FlexNode {
  return column([content], {
    flex: 0,
    backgroundColor: bg,
    cornerRadius: "10px",
    paddingStart: "8px",
    paddingEnd: "8px",
    paddingTop: "2px",
    paddingBottom: "2px",
    ...extra,
  });
}

/** A small pill hugging its text. */
export function chip(text: string, bg: string, color: string, extra: Extra = {}): FlexNode {
  return chipBox(
    { type: "text", text, size: "xs", weight: "bold", color, align: "center" },
    bg,
    extra
  );
}

/**
 * LINE rests an icon on the text baseline, but a Chinese glyph reaches about an eighth of its size
 * below it, so the icon looks raised. This moves it down to the middle of the glyphs.
 */
function iconDrop(size: string): string {
  return ["xl", "xxl"].includes(size) ? "3px" : "2px";
}

function beforeText(url: string, text: FlexNode, extra: Extra, size: string): FlexNode {
  return {
    type: "box",
    layout: "baseline",
    contents: [{ type: "icon", url, size, offsetTop: iconDrop(size) }, text],
    spacing: "xs",
    ...extra,
  };
}

/** An icon in front of a text node, level with its glyphs. Cards use these instead of emoji. */
export function withIcon(icon: IconName, text: FlexNode, extra: Extra = {}, size = "sm"): FlexNode {
  return beforeText(flexIcon(icon, text["color"]), text, extra, size);
}

/** An icon by itself. */
export function iconImage(icon: IconName, size: string): FlexNode {
  return {
    type: "image",
    url: flexIcon(icon),
    size,
    aspectRatio: "1:1",
    flex: 0,
    gravity: "center",
  };
}

/** A chip that starts with an icon. */
export function iconChip(icon: IconName, text: string, bg: string, color: string): FlexNode {
  return chipBox(
    withIcon(icon, { type: "text", text, size: "xs", weight: "bold", color, flex: 0 }, {}, "xs"),
    bg,
    {}
  );
}

/** The goddess stone in front of a text node, level with its glyphs. */
export function withStone(text: FlexNode, extra: Extra = {}, size = "sm"): FlexNode {
  return beforeText(flexAsset("stone.png"), text, extra, size);
}

/** `keyValue` for an amount of goddess stones. */
export function stoneKeyValue(name: string, value: string, valueExtra: Extra = {}): FlexNode {
  return row(
    [
      note(name, { flex: 0, wrap: false, gravity: "center" }),
      withStone(label(value, { weight: "bold", flex: 0, ...valueExtra }), {
        flex: 1,
        justifyContent: "flex-end",
      }),
    ],
    { spacing: "md" }
  );
}

/** A chip about goddess stones. */
export function stoneChip(
  text: string,
  bg: string = REWARD.bg,
  color: string = REWARD.ink
): FlexNode {
  return chipBox(
    withStone({ type: "text", text, size: "xs", weight: "bold", color, flex: 0 }),
    bg,
    {}
  );
}

/** A cocoa-framed panel. */
export function panel(contents: readonly FlexNode[], extra: Extra = {}): FlexNode {
  return column(contents, {
    backgroundColor: PAPER.card,
    cornerRadius: "14px",
    paddingAll: "12px",
    spacing: "sm",
    borderWidth: "2px",
    borderColor: PAPER.frame,
    ...extra,
  });
}

/** A quiet block for a hint or a warning. */
export function hint(text: string, icon?: IconName): FlexNode {
  const line = note(text, { color: PAPER.text });
  return column([icon === undefined ? line : withIcon(icon, line, { spacing: "sm" })], {
    backgroundColor: PAPER.slot,
    cornerRadius: "12px",
    paddingAll: "10px",
  });
}

/** One figure over its name; put two or three in a row. */
export function statCell(
  value: string,
  name: string | FlexNode,
  color: string = PAPER.text
): FlexNode {
  return column(
    [
      { type: "text", text: value, size: "md", weight: "bold", align: "center", color },
      typeof name === "string" ? note(name, { align: "center" }) : name,
    ],
    {
      flex: 1,
      backgroundColor: PAPER.inset,
      cornerRadius: "12px",
      paddingAll: "8px",
    }
  );
}

/** Numbered lines. */
export function steps(lines: readonly string[]): FlexNode {
  return column(
    lines.map((line, index) =>
      row(
        [
          heading(String(index + 1), { flex: 0, size: "xs" }),
          note(line, { color: PAPER.text, flex: 1 }),
        ],
        { spacing: "md" }
      )
    ),
    { spacing: "sm" }
  );
}

export function avatar(
  url: string | null | undefined,
  size: string,
  borderColor: string
): FlexNode {
  return column(
    [
      {
        type: "image",
        url: avatarUrl(url),
        size: "full",
        aspectMode: "cover",
        aspectRatio: "1:1",
      },
    ],
    {
      width: size,
      height: size,
      cornerRadius: "100px",
      backgroundColor: PAPER.slot,
      borderWidth: "2px",
      borderColor,
      flex: 0,
    }
  );
}

function pill(text: string, action: FlexNode, style: Extra, icon?: IconName): FlexNode {
  const { color, ...box } = style;
  const words = { type: "text", text, size: "sm", weight: "bold", color };
  const content =
    icon === undefined
      ? { ...words, align: "center" }
      : withIcon(icon, { ...words, flex: 0 }, { justifyContent: "center", spacing: "sm" });
  return column([content], {
    height: "44px",
    cornerRadius: "22px",
    justifyContent: "center",
    paddingStart: "8px",
    paddingEnd: "8px",
    ...box,
    action,
  });
}

/** The one main action of a card. */
export function primaryButton(text: string, action: FlexNode, icon?: IconName): FlexNode {
  return pill(text, action, { color: ACTION.text, backgroundColor: ACTION.bg }, icon);
}

export function secondaryButton(text: string, action: FlexNode, icon?: IconName): FlexNode {
  const style = {
    color: PAPER.text,
    backgroundColor: PAPER.card,
    borderColor: PAPER.frame,
    borderWidth: "2px",
  };
  return pill(text, action, style, icon);
}

/** Where a button would be when there is nothing to press yet. */
export function lockedButton(text: string): FlexNode {
  return column(
    [{ type: "text", text, size: "sm", weight: "bold", align: "center", color: PAPER.textMuted }],
    { height: "44px", cornerRadius: "22px", justifyContent: "center", backgroundColor: PAPER.inset }
  );
}

/** Opens `uri`; LINE limits an action label to 20 characters. */
export function openUri(actionLabel: string, uri: string): FlexNode {
  return { type: "uri", label: actionLabel.slice(0, 20), uri };
}

/** The shop awning: whatever it holds, over a row of cream stripes. */
export function awning(contents: readonly FlexNode[]): FlexNode {
  const stripes = Array.from({ length: STRIPES }, (_, index) =>
    column([], index % 2 === 0 ? { flex: 1 } : { flex: 1, backgroundColor: AWNING.stripe })
  );
  return column(
    [
      column(contents, { paddingAll: "12px", paddingStart: GUTTER, paddingEnd: GUTTER }),
      row(stripes, { height: "6px" }),
    ],
    { backgroundColor: AWNING.bg, paddingAll: "none" }
  );
}

function titleRow(title: string, aside: string | undefined): FlexNode {
  const contents: FlexNode[] = [
    {
      type: "text",
      text: title,
      size: "lg",
      weight: "bold",
      color: AWNING.text,
      flex: 1,
      wrap: true,
    },
  ];
  if (aside !== undefined && aside !== "") {
    contents.push({
      type: "text",
      text: aside,
      size: "xs",
      color: AWNING.text,
      align: "end",
      gravity: "center",
      flex: 0,
    });
  }
  return row(contents, { spacing: "md", alignItems: "center" });
}

interface PlayerAwning {
  displayName: string;
  pictureUrl: string | null | undefined;
  /** The pill beside the name. */
  badge: string;
  /** A line under the name. */
  detail?: string | null;
  detailIcon?: IconName | undefined;
}

/** An awning that names whose card this is. */
export function playerAwning({
  displayName,
  pictureUrl,
  badge,
  detail,
  detailIcon,
}: PlayerAwning): FlexNode {
  const lines: FlexNode[] = [
    row(
      [
        {
          type: "text",
          text: displayName,
          size: "md",
          weight: "bold",
          color: AWNING.text,
          flex: 1,
          gravity: "center",
        },
        chip(badge, AWNING.text, REWARD.main),
      ],
      { spacing: "sm", alignItems: "center" }
    ),
  ];
  if (detail !== undefined && detail !== null && detail !== "") {
    const line = note(detail, { color: AWNING.text });
    lines.push(detailIcon === undefined ? line : withIcon(detailIcon, line));
  }
  return awning([
    row([avatar(pictureUrl, "48px", AWNING.stripe), column(lines, { flex: 1, spacing: "xs" })], {
      spacing: "md",
      alignItems: "center",
    }),
  ]);
}

export interface Card {
  size?: "deca" | "kilo" | "mega" | "giga";
  /** The title on the awning, or a whole awning. */
  title: string | FlexNode;
  /** Small text at the right end of the awning. */
  aside?: string;
  hero?: FlexNode;
  body: readonly FlexNode[];
  /** Buttons, the main one first. */
  actions?: readonly FlexNode[];
}

export function card({ size = "mega", title, aside, hero, body, actions = [] }: Card): FlexBubble {
  const header = typeof title === "string" ? awning([titleRow(title, aside)]) : title;
  return {
    type: "bubble",
    size,
    header,
    ...(hero ? { hero } : {}),
    body: column(body, { backgroundColor: PAPER.bg, paddingAll: GUTTER, spacing: "md" }),
    ...(actions.length > 0
      ? {
          footer: column(actions, {
            backgroundColor: PAPER.bg,
            paddingAll: GUTTER,
            paddingTop: "none",
            spacing: "sm",
          }),
        }
      : {}),
  };
}
