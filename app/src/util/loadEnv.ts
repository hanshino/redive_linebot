// Importing this module loads the root .env into process.env, outside production (where the
// container sets the environment). A script run from the command line imports it first: imports run
// in order, and util/mysql reads process.env when it loads. A variable already set is kept.
import path from "node:path";
import { errorInfo } from "./errorInfo";

if (process.env["NODE_ENV"] !== "production") {
  try {
    process.loadEnvFile(path.resolve(__dirname, "../../../.env"));
  } catch (error) {
    // No .env is fine: CI and a configured shell set the variables themselves.
    if (errorInfo(error).code !== "ENOENT") throw error;
  }
}
