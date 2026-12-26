import { flexAsset } from "./flexAsset";

/** The pictures in app/assets/flex/icon, each in cocoa and in white (`<name>-white.png`). */
export const ICON_NAMES = [
  "book-open",
  "clipboard-check",
  "cloud",
  "cloud-fog",
  "flame",
  "gamepad-2",
  "github",
  "heart",
  "house",
  "languages",
  "message-circle",
  "message-circle-heart",
  "newspaper",
  "pause",
  "pencil",
  "settings",
  "shield",
  "signpost",
  "snail",
  "sparkles",
  "sprout",
  "swords",
  "ticket",
  "tornado",
  "triangle-alert",
  "trophy",
  "wand-sparkles",
  "waves",
  "zap",
] as const;

export type IconName = (typeof ICON_NAMES)[number];

const WHITE = "#FFFFFF";

/** The URL of an icon to go with text of `textColor`: white beside white text, else cocoa. */
export function flexIcon(name: IconName, textColor?: unknown): string {
  return flexAsset(`icon/${name}${textColor === WHITE ? "-white" : ""}.png`);
}

/** The blessings' icons, the same as on the prestige page (frontend/src/pages/Level/meta.ts). */
export const BLESSING_ICONS = {
  language_gift: "languages",
  swift_tongue: "zap",
  ember_afterglow: "flame",
  whispering: "message-circle-heart",
  rhythm_spring: "waves",
  star_guard: "shield",
  greenhouse: "sprout",
} as const satisfies Readonly<Record<string, IconName>>;
