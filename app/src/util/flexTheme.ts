/**
 * Colour tokens for LINE Flex messages: the pudding parlour palette of the LIFF pages
 * (frontend/src/index.css, DESIGN.md), light mode only because a Flex message cannot know the
 * reader's theme. A hex value belongs here and nowhere else; src/util/flexKit.ts turns these into
 * the parts every card is built from.
 *
 * - AWNING: the header of every card. Always cocoa text on it.
 * - PAPER: information cards. STAGE: matches (janken, race, world boss) and prestige.
 * - ACTION: the one primary button of a card.
 * - REWARD: stones, EXP, prizes. CHERRY: urgent, missed, lost. SUCCESS: done, won.
 */

export const AWNING = { bg: "#A8DDE5", stripe: "#FFFAF2", text: "#493329" };

export const PAPER = {
  bg: "#FFFAF2",
  card: "#FFFFFF",
  inset: "#F6EDE2",
  /** "next" and hints */
  slot: "#E5F5F7",
  line: "#E8DCCF",
  frame: "#493329",
  text: "#493329",
  textMuted: "#76594B",
};

export const STAGE = {
  bg: "#27283E",
  raised: "#383A58",
  inset: "#1A1B2E",
  line: "#6F7196",
  text: "#FFF4E2",
  textMuted: "#C9C1B9",
  accent: "#F4C542",
};

export const ACTION = { bg: "#B84A18", text: "#FFFFFF" };

export const REWARD = {
  main: "#F4C542",
  onMain: "#493329",
  /** reward figures on paper */
  ink: "#7A3E12",
  bg: "#FFF1C9",
};

export const CHERRY = { main: "#C81E3A", onStage: "#FF94A3" };
export const SUCCESS = { main: "#2E7D32", onStage: "#7BD88F" };

/** 普通 / 稀有 / 史詩 / 傳說, readable as text on paper. */
export const RARITY = {
  common: "#6B5B4E",
  rare: "#5B4BC4",
  epic: "#8A6100",
  legendary: "#C2185B",
};

/** Rank 1 / 2 / 3. */
export const MEDAL = { gold: "#E3A400", silver: "#A7A9AC", bronze: "#B8733A" };

/** The stage colour, mostly opaque, to dim a picture. */
export const STAGE_VEIL = "#27283ED9";
