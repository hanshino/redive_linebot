import { Router } from "express";
import * as admin from "../../handler/worldboss/WorldBossAdminHandler";
import { toApiError } from "../../handler/worldboss/worldBossApi";
import * as publicHandler from "../../handler/worldboss/WorldBossPublicHandler";
import { translateErrors } from "../../middleware/apiError";

const AdminRouter = Router();
const PublicRouter = Router();

AdminRouter.get("/world-bosses", admin.listBosses);
AdminRouter.post("/world-bosses", admin.createBoss);
AdminRouter.put("/world-bosses/:id", admin.updateBoss);
AdminRouter.delete("/world-bosses/:id", admin.deleteBoss);
AdminRouter.get("/world-boss-seasons", admin.listSeasons);
AdminRouter.post("/world-boss-seasons", admin.createSeason);
AdminRouter.put("/world-boss-seasons/:id", admin.updateSeason);
AdminRouter.delete("/world-boss-seasons/:id", admin.deleteSeason);
AdminRouter.post("/world-boss-seasons/:id/open", admin.openSeason);

PublicRouter.get("/status", publicHandler.status);
PublicRouter.get("/leaderboard", publicHandler.leaderboard);
PublicRouter.get("/me", publicHandler.me);
PublicRouter.post("/attack", publicHandler.attack);

AdminRouter.use(translateErrors(toApiError));
PublicRouter.use(translateErrors(toApiError));

// Not `public`: esbuild (tsx, the dev runner) emits the export names as shorthand properties, and a
// reserved word there is a syntax error in strict mode.
export { AdminRouter as adminRouter, PublicRouter as publicRouter };
