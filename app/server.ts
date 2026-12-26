import "./src/util/loadEnv";
import path from "node:path";
import express from "express";
import { rateLimit } from "express-rate-limit";
import * as bot from "./src/lib/bot";
import { createWebhookHandler } from "./src/middleware/lineWebhook";
import { router as apiRouter } from "./src/router/api";
import { checkOriginConfig } from "./src/service/user/AuthSessionService";
import { http, io, server } from "./src/util/connection";
import "./src/router/socket";
// After the routers: loading the app sets the default timeout of axios, which a client created
// earlier does not get.
import { App } from "./src/app";
import { HandleError } from "./errorHandler";
import { initialState } from "./bot.config";
import { envText } from "./src/util/env";
import { errorInfo } from "./src/util/errorInfo";

// Surfaced at boot rather than on the first rejected request — a bad
// APP_DOMAIN fails closed and would otherwise look like a random 403 storm.
checkOriginConfig();

/** The client the reverse proxy names first; empty for a request that did not come through it. */
function forwardedIp(header: string | string[] | undefined): string {
  return String(header ?? "").split(",")[0] ?? "";
}

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 1000, // limit each IP to 1000 requests per windowMs
  // A direct request has never been limited; in production they all come through the proxy.
  skip: req => (req.headers["x-forwarded-for"] ?? "") === "",
  keyGenerator: req => forwardedIp(req.headers["x-forwarded-for"]),
});

const port = Number(process.env["PORT"]) || 9527;

console.log(`> Bot engine: ${bot.engine}`);
const webhook = bot.mountWebhook(server, {
  http: createWebhookHandler,
  app: App,
  errorHandler: HandleError,
  initialState,
  channelSecret: envText("LINE_CHANNEL_SECRET", ""),
});

// No CORS middleware: auth is a same-origin HttpOnly cookie, and the old
// wildcard `cors()` would have handed any origin a credentialed read path.
server.use(express.json({ limit: "3mb" }));
server.use(express.urlencoded({ extended: false }));

// Not `assets/`: production mounts a host directory over that one, and it holds the SQLite files.
server.use("/bot-assets", express.static(path.join(__dirname, "bot-assets")));

// api group router
server.use("/api", limiter, apiRouter);

// Unknown routes are not webhook requests.
server.use((_req, res) => {
  res.sendStatus(404);
});

http.listen(port, () => {
  console.log(`> Ready on http://localhost:${String(port)}`);
});

process.once("SIGTERM", () => {
  const closed = new Promise(resolve => {
    http.close(resolve);
  });
  void io.close();
  Promise.all([closed, webhook.drain()]).then(
    () => process.exit(0),
    (error: unknown) => {
      console.error("Native shutdown failed", {
        name: error instanceof Error ? error.name : undefined,
        code: errorInfo(error).code,
      });
      process.exit(1);
    }
  );
});
