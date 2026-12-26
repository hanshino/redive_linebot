import log4js from "log4js";
import { envText } from "./env";

const isProduction = process.env["NODE_ENV"] === "production";
const defaultLevel = isProduction ? "info" : "debug";
const level = envText("LOG_LEVEL", defaultLevel);

const layout = isProduction
  ? { type: "pattern", pattern: "[%d{ISO8601}] [%p] %c - %m" }
  : { type: "basic" };

log4js.configure({
  appenders: {
    std: { type: "stdout", layout },
  },
  categories: {
    default: { appenders: ["std"], level },
    custom: { appenders: ["std"], level },
  },
});

export const CustomLogger = log4js.getLogger("custom");
export const DefaultLogger = log4js.getLogger("default");
