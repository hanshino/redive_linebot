import { Router } from "express";
import * as ImageHandler from "../../handler/Image";
import { requireAdmin } from "../../middleware/validation";

export const router = Router();

router.post("/images", requireAdmin(5), ImageHandler.upload);
