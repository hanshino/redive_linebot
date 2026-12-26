import { getClient } from "../../lib/bot";
import { errorInfo } from "../../util/errorInfo";
import * as i18n from "../../util/i18n";
import { DefaultLogger } from "../../util/Logger";
import * as pictshare from "../../util/pictshare";
import { command } from "../command/tracked";

/** What this command uses of the bot context. */
interface BotContext {
  event: { message: { quotedMessageId?: string } };
  replyText: (message: string) => unknown;
}

interface ContentClient {
  getMessageContent: (messageId: string) => Promise<unknown>;
}

const lineClient: unknown = getClient("line");

function hasContent(client: unknown): client is ContentClient {
  return (
    typeof client === "object" &&
    client !== null &&
    "getMessageContent" in client &&
    typeof client.getMessageContent === "function"
  );
}

export const router = [command("image_upload", /^[./#]圖片上傳$/, handleUpload)];

/** 處理圖片上傳 */
async function handleUpload(context: BotContext): Promise<void> {
  const { quotedMessageId: id = "" } = context.event.message;

  if (id === "") {
    await context.replyText(i18n.__("message.image.upload_without_quote"));
    return;
  }

  await context.replyText(await uploadQuotedImage(id));
}

/** @returns the reply: where the image went, or that the upload failed */
async function uploadQuotedImage(messageId: string): Promise<string> {
  try {
    if (!hasContent(lineClient)) throw new Error("The LINE client cannot read message content");
    const image = await lineClient.getMessageContent(messageId);
    if (!Buffer.isBuffer(image)) throw new Error("The LINE client returned no image");
    const { hash = "", url = "" } = await pictshare.uploadBuffer(image);
    return i18n.__("message.image.upload_success", { id: hash, url });
  } catch (e) {
    DefaultLogger.error("[ImageUpload] error:", errorInfo(e).message);
    return i18n.__("message.image.upload_failed");
  }
}
