"use strict";

// Loads the compiled tree the way the image runs it: every module server.js requires, and every
// bin in the cron table. Jest and `yarn dev` run the .ts source through ts-jest and tsx, so a
// require that only resolves there (or needs a devDependency) passes them and breaks the image.
//
// Run it where the Dockerfile's layout exists: `yarn build`, a production install, then dist/
// copied over the app root. CI does that in the lint job. Nothing is started or connected on
// purpose; a client that connects on load is cut off by the exit below.

const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const failures = [];

function load(request) {
  try {
    return require(path.join(root, request));
  } catch (error) {
    failures.push(`${request}: ${String(error && error.message).split("\n")[0]}`);
    return undefined;
  }
}

const serverFile = path.join(root, "server.js");
if (!fs.existsSync(serverFile) || !fs.existsSync(path.join(root, "tasks.js"))) {
  console.error("server.js / tasks.js not found: build and copy dist/ over the app root first");
  process.exit(1);
}

// server.js itself listens on load, so load what it requires instead.
const serverRequires = [
  ...fs.readFileSync(serverFile, "utf8").matchAll(/require\("(\.[^"]+)"\)/g),
].map(match => match[1]);
if (serverRequires.length === 0) failures.push("server.js: no local require found");
for (const request of serverRequires) load(request);

const table = load("./config/crontab.config");
const crontab = table ? table.crontab : [];
if (crontab.length === 0) failures.push("config/crontab.config: empty cron table");
for (const job of crontab) {
  const bin = load(job.require_path);
  if (bin && typeof bin.main !== "function") failures.push(`${job.require_path}: no main export`);
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`loaded ${serverRequires.length} server modules and ${crontab.length} cron bins`);
process.exit(0);
