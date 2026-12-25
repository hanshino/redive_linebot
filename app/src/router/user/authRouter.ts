import { Router } from "express";
import * as AuthSessionHandler from "../../handler/user/AuthSessionHandler";

export const router = Router();

router.post("/auth/session", AuthSessionHandler.login);
router.post("/auth/logout", AuthSessionHandler.logout);
