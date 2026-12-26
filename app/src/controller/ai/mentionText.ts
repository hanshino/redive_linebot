interface TextMessage {
  text?: string;
  mention?: { mentionees: { isSelf?: boolean; index: number; length: number }[] };
}

/** What a message says to the bot, without the mention itself; null when it mentions no bot. */
export function mentionText({ text = "", mention }: TextMessage): string | null {
  const self = mention?.mentionees.find(({ isSelf }) => isSelf === true);
  if (!self) return null;
  return `${text.slice(0, self.index)}${text.slice(self.index + self.length)}`.trim();
}
