import packageJson from "../../../package.json";
import { avatarUrl, flexAsset } from "../flexAsset";

const VERSION = `?v=${packageJson.version}`;
const original = process.env["APP_DOMAIN"];

afterEach(() => {
  if (original === undefined) delete process.env["APP_DOMAIN"];
  else process.env["APP_DOMAIN"] = original;
});

// LINE rejects the whole message when one picture has a malformed URL.
it.each([
  ["bot.example.com", "bot.example.com"],
  ["https://bot.example.com/", "bot.example.com"],
  ["", "pudding.hanshino.dev"],
])("builds an https url from APP_DOMAIN=%j", (domain, host) => {
  process.env["APP_DOMAIN"] = domain;
  expect(flexAsset("avatar.png")).toBe(`https://${host}/bot-assets/flex/avatar.png${VERSION}`);
});

it.each([undefined, null, ""])("falls back to the shopkeeper for %j", url => {
  expect(avatarUrl(url)).toBe(flexAsset("avatar.png"));
});

it("keeps a real picture", () => {
  expect(avatarUrl("https://example.com/a.png")).toBe("https://example.com/a.png");
});
