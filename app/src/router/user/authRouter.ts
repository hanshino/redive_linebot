import { Router } from "express";
import * as AuthSessionHandler from "../../handler/user/AuthSessionHandler";
import { requireSameOrigin } from "../../middleware/validation";

export const router = Router();

router.post("/auth/session", requireSameOrigin, AuthSessionHandler.login);
router.post("/auth/logout", requireSameOrigin, AuthSessionHandler.logout);
