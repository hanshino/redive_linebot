import axios from "axios";
import FormData from "form-data";
import { envText } from "./env";

const PICTSHARE_URL = envText("PICTSHARE_URL", "https://img.hanshino.dev");
const PICTSHARE_UPLOAD_CODE = envText("PICTSHARE_UPLOAD_CODE", "");

export interface UploadedImage {
  url: string | undefined;
  hash: string | undefined;
  deleteUrl: string | undefined;
}

/** A text field of PictShare's answer; undefined when it is missing. */
function textField(data: unknown, key: string): string | undefined {
  if (typeof data !== "object" || data === null) return undefined;
  const value: unknown = Reflect.get(data, key);
  return typeof value === "string" && value !== "" ? value : undefined;
}

/** 上傳 buffer 圖片到 PictShare */
export async function uploadBuffer(imageBuffer: Buffer): Promise<UploadedImage> {
  const form = new FormData();
  form.append("file", imageBuffer, { filename: "image.png", contentType: "image/png" });
  if (PICTSHARE_UPLOAD_CODE !== "") {
    form.append("uploadcode", PICTSHARE_UPLOAD_CODE);
  }

  const { data } = await axios.post<unknown>(`${PICTSHARE_URL}/api/upload`, form, {
    headers: form.getHeaders(),
  });

  if (textField(data, "status") !== "ok") {
    throw new Error(textField(data, "reason") ?? "PictShare upload failed");
  }

  return {
    url: textField(data, "url"),
    hash: textField(data, "hash"),
    deleteUrl: textField(data, "delete_url"),
  };
}

/** 上傳 base64 圖片到 PictShare */
export async function uploadBase64(base64Image: string): Promise<UploadedImage> {
  return await uploadBuffer(Buffer.from(base64Image, "base64"));
}
