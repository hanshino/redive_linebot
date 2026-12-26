import { mentionText } from "../mentionText";

test("gives the text around the mention of the bot", () => {
  const mention = { mentionees: [{ isSelf: true, index: 2, length: 3 }] };

  expect(mentionText({ text: "欸，@布丁 在嗎", mention })).toBe("欸， 在嗎");
});

test("gives null when the bot is not mentioned", () => {
  expect(mentionText({ text: "@阿明 在嗎" })).toBeNull();
  expect(
    mentionText({ text: "@阿明 在嗎", mention: { mentionees: [{ index: 0, length: 3 }] } })
  ).toBeNull();
});
