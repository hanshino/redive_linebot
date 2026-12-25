import { randomBetween, randomItem } from "../../util/random";
import { fieldsOf } from "../../util/requestBody";
import { assemble } from "../common";

/** One stored reply of a custom or global command. */
export interface OrderReply {
  no: number;
  /** text, image, sticker, flex; anything else is sent as text */
  messageType: string;
  reply: string;
  /** What LINE puts in the {user0} placeholders of the reply. */
  substitution?: unknown;
}

export interface Sender {
  name?: string | null;
  iconUrl?: string | null;
}

interface Character {
  Name: string;
  Star: number;
}

export interface ReplyValues {
  sender: Sender;
  /** What {user} stands for. */
  userName: string;
  /** What {princess} and {urprincess} are drawn from. */
  characters: readonly Character[];
}

const UR_STAR = 3;

/** The LINE messages of a command's replies, in their order. A malformed one is left out. */
export function buildMessages(replies: readonly OrderReply[], values: ReplyValues): object[] {
  return replies
    .toSorted((a, b) => a.no - b.no)
    .map(reply => buildMessage(reply, values))
    .filter(message => message !== null);
}

function buildMessage(
  { messageType, reply, substitution }: OrderReply,
  values: ReplyValues
): object | null {
  const { sender } = values;
  switch (messageType) {
    case "image": {
      const url = fillText(reply, values);
      return { type: "image", originalContentUrl: url, previewImageUrl: url, sender };
    }
    case "sticker": {
      const { packageId, stickerId } = parseFields(reply);
      if (!isFilled(packageId) || !isFilled(stickerId)) return null;
      return { type: "sticker", packageId, stickerId, sender };
    }
    case "flex": {
      const { altText, contents } = parseFields(reply);
      if (!isFilled(altText) || !isFilled(contents)) return null;
      return { type: "flex", altText, contents, sender };
    }
    default: {
      const text = fillText(reply, values);
      return substitution === null || substitution === undefined
        ? { type: "text", text, sender }
        : { type: "textV2", text, sender, substitution };
    }
  }
}

const isFilled = (value: unknown): boolean => Boolean(value);

/** The fields of a reply stored as JSON; none when it is not an object. */
function parseFields(reply: string): Readonly<Record<string, unknown>> {
  try {
    return fieldsOf(JSON.parse(reply));
  } catch {
    return {};
  }
}

/** 處理字串中特殊關鍵字：{princess} {urprincess} [a,b,c] {1,100} {user} {time} {fulltime} */
function fillText(text: string, { characters, userName }: ReplyValues): string {
  const randomName = (from: readonly Character[]): string => randomItem(from)?.Name ?? "";
  const filled = text
    .replace(/\{princess\}/gi, () => randomName(characters))
    .replace(/\{urprincess\}/gi, () => randomName(characters.filter(c => c.Star === UR_STAR)))
    .replace(/\[.*?\]/g, matched => randomItem(matched.replace(/[[\]]/g, "").split(",")) ?? matched)
    .replace(/\{\s?(\d{1,5})\s?,\s?(\d{1,5})\s?\}/g, (_matched, from: string, to: string) =>
      String(randomBetween(parseInt(from), parseInt(to)))
    );

  const now = new Date();
  return assemble({ user: userName, time: getTime(now), fulltime: getFullTime(now) }, filled);
}

const twoDigits = (value: number): string => String(value).padStart(2, "0");

function getTime(date: Date): string {
  return [date.getHours(), date.getMinutes(), date.getSeconds()].map(twoDigits).join(":");
}

function getFullTime(date: Date): string {
  const day = [
    String(date.getFullYear()),
    twoDigits(date.getMonth() + 1),
    twoDigits(date.getDate()),
  ].join("/");
  return `${day} ${getTime(date)}`;
}
