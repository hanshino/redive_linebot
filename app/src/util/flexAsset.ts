import packageJson from "../../package.json";
import { envText } from "./env";

/**
 * The public URL of a picture in app/bot-assets/flex. LINE only shows PNG and JPEG over HTTPS.
 * The version is the package's, so LINE fetches a picture again after a release, not per message.
 */
export function flexAsset(name: string): string {
  const host = envText("APP_DOMAIN", "pudding.hanshino.dev")
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");
  return `https://${host}/bot-assets/flex/${name}?v=${packageJson.version}`;
}

/** The picture of a player, a group or a runner, or the shopkeeper when there is none. */
export function avatarUrl(url: string | null | undefined): string {
  return url === undefined || url === null || url === "" ? flexAsset("avatar.png") : url;
}
