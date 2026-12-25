import express, { type Express } from "express";
import type * as Api from "../../src/router/api";

/** An Express app with the /api router, as the bot mounts it. */
export function createApp(): Express {
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  // Loaded here, not at the top: a test may still be registering its mocks when it imports this
  // file, and the router loads every handler. The modules the router requires are still the mocked
  // ones; only the router itself is the real module.
  app.use("/api", jest.requireActual<typeof Api>("../../src/router/api").router);
  return app;
}
