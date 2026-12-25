import type { Request, Response } from "express";
import { errorInfo } from "../../util/errorInfo";
import * as i18n from "../../util/i18n";
import * as pictshare from "../../util/pictshare";
import { bodyFields } from "../../util/requestBody";

// API: POST /api/images — body.image is the image in base64
export async function upload(req: Request, res: Response): Promise<void> {
  try {
    const { image } = bodyFields(req.body);
    if (typeof image !== "string") throw new TypeError("image must be a base64 string");
    const result = await pictshare.uploadBase64(image);
    res.json({
      success: true,
      link: result.url,
    });
  } catch (e) {
    res.status(400).json({
      error: i18n.__("api.error.imgur.uploadBase64"),
      message: errorInfo(e).message,
    });
  }
}
