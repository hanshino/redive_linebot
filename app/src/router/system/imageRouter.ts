import { Router } from "express";
import * as ImageHandler from "../../handler/system/ImageHandler";
import { requireAdmin } from "../../middleware/validation";

export const router = Router();

router.post("/images", requireAdmin(5), ImageHandler.upload);
