import { Router } from "express";
import * as raid from "../../handler/worldboss/RaidHandler";
import * as admin from "../../handler/worldboss/WorldBossAdminHandler";
import { toApiError } from "../../handler/worldboss/worldBossApi";
import * as publicHandler from "../../handler/worldboss/WorldBossPublicHandler";
import { translateErrors } from "../../middleware/apiError";

const AdminRouter = Router();
const PublicRouter = Router();
/** 世界王 v3 */
const RaidRouter = Router();

AdminRouter.get("/world-bosses", admin.listBosses);
AdminRouter.post("/world-bosses", admin.createBoss);
AdminRouter.put("/world-bosses/:id", admin.updateBoss);
AdminRouter.delete("/world-bosses/:id", admin.deleteBoss);
AdminRouter.get("/world-boss-seasons", admin.listSeasons);
AdminRouter.post("/world-boss-seasons", admin.createSeason);
AdminRouter.put("/world-boss-seasons/:id", admin.updateSeason);
AdminRouter.delete("/world-boss-seasons/:id", admin.deleteSeason);
AdminRouter.post("/world-boss-seasons/:id/open", admin.openSeason);

AdminRouter.get("/raid-events", raid.listEvents);
AdminRouter.get("/raid-cast", raid.listCast);
AdminRouter.post("/raid-events", raid.createEvent);
AdminRouter.delete("/raid-events/:id", raid.cancelEvent);

RaidRouter.get("/", raid.show);
RaidRouter.get("/ranking", raid.ranking);
RaidRouter.post("/strikes", raid.strike);

PublicRouter.get("/status", publicHandler.status);
PublicRouter.get("/leaderboard", publicHandler.leaderboard);
PublicRouter.get("/me", publicHandler.me);
PublicRouter.post("/attack", publicHandler.attack);

AdminRouter.use(translateErrors(toApiError));
PublicRouter.use(translateErrors(toApiError));
RaidRouter.use(translateErrors(toApiError));

// Not `public`: esbuild (tsx, the dev runner) emits the export names as shorthand properties, and a
// reserved word there is a syntax error in strict mode.
export { AdminRouter as adminRouter, PublicRouter as publicRouter, RaidRouter as raidRouter };
