import { createClient } from "redis";
import { envText } from "./env";
import { DefaultLogger } from "./Logger";

export const redis = createClient({
  socket: {
    host: envText("REDIS_HOST", "localhost"),
    port: Number(envText("REDIS_PORT", "6379")),
  },
  password: envText("REDIS_PASSWORD", ""),
});

void redis.connect();

redis.on("error", (error: unknown) => {
  DefaultLogger.error("Redis client error", error);
});
redis.on("connect", () => {
  DefaultLogger.info("Redis connected");
});
