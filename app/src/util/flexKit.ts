/**
 * The parts every Flex card is built from, so all of them share one look: an awning header, a
 * paper or a stage ground, framed panels and pill buttons. See the "LINE Flex cards" section of
 * DESIGN.md. It lives in util because the queued prestige announcements are built in a service.
 */
import { avatarUrl } from "./flexAsset";
import type { FlexBubble, FlexNode } from "./flexNode";
import { ACTION, AWNING, PAPER, REWARD, STAGE } from "./flexTheme";

type Ground = "paper" | "stage";
type Extra = Readonly<Record<string, unknown>>;

interface GroundStyle {
  bg: string;
  panel: string;
  track: string;
  line: string;
  frame: string;
  text: string;
  textMuted: string;
}

const GROUNDS: Readonly<Record<Ground, GroundStyle>> = {
  paper: {
    bg: PAPER.bg,
    panel: PAPER.card,
    track: PAPER.inset,
    line: PAPER.line,
    frame: PAPER.frame,
    text: PAPER.text,
    textMuted: PAPER.textMuted,
  },
  stage: {
    bg: STAGE.bg,
    panel: STAGE.raised,
    track: STAGE.inset,
    line: STAGE.raised,
    frame: STAGE.line,
    text: STAGE.text,
    textMuted: STAGE.textMuted,
  },
};

const GUTTER = "16px";
const STRIPES = 9;

export function row(contents: readonly FlexNode[], extra: Extra = {}): FlexNode {
  return { type: "box", layout: "horizontal", contents, ...extra };
}

export function column(contents: readonly FlexNode[], extra: Extra = {}): FlexNode {
  return { type: "box", layout: "vertical", contents, ...extra };
}

/** Body text: sm, in the ground's ink. */
export function label(text: string, ground: Ground = "paper", extra: Extra = {}): FlexNode {
  return { type: "text", text, size: "sm", color: GROUNDS[ground].text, ...extra };
}

/** Secondary text: xs, muted, wrapping. */
export function note(text: string, ground: Ground = "paper", extra: Extra = {}): FlexNode {
  return {
    type: "text",
    text,
    size: "xs",
    color: GROUNDS[ground].textMuted,
    wrap: true,
    ...extra,
  };
}

export function span(text: string, extra: Extra = {}): FlexNode {
  return { type: "span", text, ...extra };
}

/** One line of text in several styles; a span without a colour gets the ground's muted one. */
export function rich(
  spans: readonly FlexNode[],
  ground: Ground = "paper",
  extra: Extra = {}
): FlexNode {
  const { textMuted } = GROUNDS[ground];
  return {
    type: "text",
    size: "xs",
    contents: spans.map(part => ({ color: textMuted, ...part })),
    ...extra,
  };
}

/** The heading of a part of a card. */
export function heading(text: string, ground: Ground = "paper", extra: Extra = {}): FlexNode {
  const color = ground === "stage" ? STAGE.accent : PAPER.text;
  return { type: "text", text, size: "sm", weight: "bold", color, ...extra };
}

export function divider(ground: Ground = "paper", extra: Extra = {}): FlexNode {
  return { type: "separator", color: GROUNDS[ground].line, ...extra };
}

/** A name on the left and its value on the right. */
export function keyValue(
  name: string,
  value: string,
  ground: Ground = "paper",
  valueExtra: Extra = {}
): FlexNode {
  return row(
    [
      note(name, ground, { flex: 0, wrap: false, gravity: "center" }),
      label(value, ground, { align: "end", weight: "bold", flex: 1, ...valueExtra }),
    ],
    { spacing: "md" }
  );
}

/** A bar filled to `percent` (clamped to 0–100), pudding yellow unless told otherwise. */
export function progressBar(
  percent: number,
  ground: Ground = "paper",
  color: string = REWARD.main,
  extra: Extra = {}
): FlexNode {
  const width = Math.max(0, Math.min(100, Number.isNaN(percent) ? 0 : percent));
  const shape = { height: "8px", cornerRadius: "4px" };
  return column([column([], { ...shape, width: `${String(width)}%`, backgroundColor: color })], {
    ...shape,
    backgroundColor: GROUNDS[ground].track,
    ...extra,
  });
}

/** A small pill hugging its text. */
export function chip(text: string, bg: string, color: string, extra: Extra = {}): FlexNode {
  return column([{ type: "text", text, size: "xs", weight: "bold", color, align: "center" }], {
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

/** A cocoa-framed panel on paper, a raised one on the stage. */
export function panel(
  contents: readonly FlexNode[],
  ground: Ground = "paper",
  extra: Extra = {}
): FlexNode {
  const style = GROUNDS[ground];
  return column(contents, {
    backgroundColor: style.panel,
    cornerRadius: "14px",
    paddingAll: "12px",
    spacing: "sm",
    ...(ground === "paper" ? { borderWidth: "2px", borderColor: style.frame } : {}),
    ...extra,
  });
}

/** A quiet block for a hint or a warning. */
export function hint(text: string, ground: Ground = "paper", extra: Extra = {}): FlexNode {
  return column([note(text, ground, { color: GROUNDS[ground].text })], {
    backgroundColor: ground === "paper" ? PAPER.slot : STAGE.raised,
    cornerRadius: "12px",
    paddingAll: "10px",
    ...extra,
  });
}

/** One figure over its name; put two or three in a row. */
export function statCell(
  value: string,
  name: string,
  ground: Ground = "paper",
  color: string = GROUNDS[ground].text
): FlexNode {
  return column(
    [
      { type: "text", text: value, size: "md", weight: "bold", align: "center", color },
      note(name, ground, { align: "center" }),
    ],
    {
      flex: 1,
      backgroundColor: ground === "paper" ? PAPER.inset : STAGE.raised,
      cornerRadius: "12px",
      paddingAll: "8px",
    }
  );
}

/** Numbered lines. */
export function steps(lines: readonly string[], ground: Ground = "paper"): FlexNode {
  return column(
    lines.map((line, index) =>
      row(
        [
          heading(String(index + 1), ground, { flex: 0, size: "xs" }),
          note(line, ground, { color: GROUNDS[ground].text, flex: 1 }),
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

function pill(text: string, action: FlexNode, style: Extra): FlexNode {
  const { color, ...box } = style;
  return column([{ type: "text", text, size: "sm", weight: "bold", align: "center", color }], {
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
export function primaryButton(text: string, action: FlexNode): FlexNode {
  return pill(text, action, { color: ACTION.text, backgroundColor: ACTION.bg });
}

export function secondaryButton(
  text: string,
  action: FlexNode,
  ground: Ground = "paper"
): FlexNode {
  const { panel: backgroundColor, frame, text: color } = GROUNDS[ground];
  return pill(text, action, { color, backgroundColor, borderColor: frame, borderWidth: "2px" });
}

/** Where a button would be when there is nothing to press yet. */
export function lockedButton(text: string, ground: Ground = "paper"): FlexNode {
  const { track, textMuted } = GROUNDS[ground];
  return column(
    [{ type: "text", text, size: "sm", weight: "bold", align: "center", color: textMuted }],
    { height: "44px", cornerRadius: "22px", justifyContent: "center", backgroundColor: track }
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
}

/** An awning that names whose card this is. */
export function playerAwning({ displayName, pictureUrl, badge, detail }: PlayerAwning): FlexNode {
  const lines = [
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
    lines.push({ type: "text", text: detail, size: "xs", color: AWNING.text, wrap: true });
  }
  return awning([
    row([avatar(pictureUrl, "48px", AWNING.stripe), column(lines, { flex: 1, spacing: "xs" })], {
      spacing: "md",
      alignItems: "center",
    }),
  ]);
}

export interface Card {
  ground?: Ground;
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

export function card({
  ground = "paper",
  size = "mega",
  title,
  aside,
  hero,
  body,
  actions = [],
}: Card): FlexBubble {
  const backgroundColor = GROUNDS[ground].bg;
  const header = typeof title === "string" ? awning([titleRow(title, aside)]) : title;
  return {
    type: "bubble",
    size,
    header,
    ...(hero ? { hero } : {}),
    body: column(body, { backgroundColor, paddingAll: GUTTER, spacing: "md" }),
    ...(actions.length > 0
      ? {
          footer: column(actions, {
            backgroundColor,
            paddingAll: GUTTER,
            paddingTop: "none",
            spacing: "sm",
          }),
        }
      : {}),
  };
}
