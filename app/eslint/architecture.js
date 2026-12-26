// The backend's target architecture, as lint rules. This file is the definition: when the rules
// and a document disagree, the rules win.
//
//   server / tasks / src/app      composition roots: wire things together, hold no logic
//        │
//   ┌────┴─────────────┬───────────────┐
//   router → handler   controller      bin            one entry layer per transport:
//   (HTTP)             (LINE command)  (cron)         HTTP, LINE, cron
//        └─────────────┼───────────────┘
//                   service                           every business rule
//                      │
//                    model                            the only layer that talks to MySQL / SQLite
//
//   templates   pure LINE Flex builders: data in, message out
//   middleware  bot-chain and Express middleware
//   lib, util   no knowledge of any layer above
//
// eslint-suppressions.json held the violations that predated these rules; it is empty now. Never
// add to it to get a change through.

const boundaries = require("eslint-plugin-boundaries");
const arch = require("./arch-plugin");

// The second level of every layer below: src/<layer>/<domain>/<File>.ts. A domain has the same
// name in each layer. Adding one is a decision about the whole backend, so it is made here.
const DOMAINS = [
  "achievement", // achievements, titles
  "ai", // Gemini conversation
  "character", // Princess Connect characters, rank up
  "chatlevel", // chat EXP, prestige, trials, weather, EXP history
  "command", // command routing, custom and global commands, alias, help
  "gacha", // gacha, pools, banners, auto gacha
  "group", // LINE groups, their config and speaking stats
  "guildbattle", // guild battle
  "inventory", // items, equipment
  "janken", // janken matches, auto match, seasons
  "job", // minigame level and jobs
  "market", // ATM entry, public market, private trades
  "quest", // daily quests and rations
  "race", // race
  "stone", // 女神石 ledger, transfers, god stone shop
  "subscription", // subscriptions, coupons, sponsorship
  "system", // admin, announcements, images, LIFF, LINE events, cleanup
  "topic", // word cloud
  "user", // profile, session, sign-in, rankings, preferences
  "worldboss", // world boss
  "yearrecap", // year recap
];

// `root`: files that serve every domain. `shared`: a folder beside the domains, for the helpers
// that several of them use. `except`: names that break the rule on purpose. `flat`: no domains.
// PascalCase is a unit of its layer, named after its role; camelCase is a helper of functions or
// constants, in every layer.
const LAYOUT = {
  domains: DOMAINS,
  topLevelTests: ["api", "migration", "seeds", "eslint", "helpers"],
  apiTest: /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/,
  helper: /^[a-z][A-Za-z0-9]*$/,
  layers: {
    controller: {
      shared: ["common"],
      name: /^([A-Z][A-Za-z0-9]*Controller|(?!index$)[a-z][A-Za-z0-9]*)$/,
      expected: "XxxController, or camelCase for a helper",
    },
    handler: {
      name: /^([A-Z][A-Za-z0-9]*Handler|(?!index$)[a-z][A-Za-z0-9]*)$/,
      expected: "XxxHandler, or camelCase for a helper",
    },
    router: {
      root: ["api.ts", "admin.ts", "socket.ts"],
      name: /^[a-z]\w*Router$/,
      expected: "xxxRouter",
    },
    service: {
      name: /^([A-Z][A-Za-z0-9]*Service|(?!index$)[a-z][A-Za-z0-9]*)$/,
      expected: "XxxService, or camelCase for a helper; no index",
    },
    model: {
      root: ["queryBuilder.ts", "schema.generated.ts"],
      name: /^[A-Z]\w*(?<!Model)$/,
      expected: "what the rows are, in PascalCase, without a Model suffix",
    },
    templates: {
      shared: ["common"],
      except: ["user/me/index.ts", "user/me/shared.ts"],
      name: /^[A-Z]\w*$/,
      expected: "PascalCase",
    },
    schema: {
      root: ["index.ts"],
      shared: ["common"],
      name: /^[A-Z]\w*$/,
      expected: "PascalCase",
    },
    middleware: {
      flat: true,
      name: /^[a-z][A-Za-z0-9]*$/,
      expected: "camelCase",
    },
    lib: {
      flat: true,
      name: /^[a-z][A-Za-z0-9]*$/,
      expected: "camelCase",
    },
    util: {
      flat: true,
      except: ["ApiError.ts"], // a class
      name: /^[a-z][A-Za-z0-9]*$/,
      expected: "camelCase",
    },
    bin: {
      flat: true,
      name: /^[A-Z][A-Za-z0-9]*$/,
      expected: "PascalCase, what the job does",
    },
  },
};

const EXT = "{js,ts}";
const layer = (type, dir) => ({ type, pattern: dir, partialMatch: false });
const el = (...types) => types.map(type => ({ element: { type } }));
const category = name => ({ file: { categories: name } });
const external = (...source) => ({ module: { origin: "external", source } });

const ALL_LAYERS = [
  "lib",
  "util",
  "model",
  "service",
  "templates",
  "middleware",
  "controller",
  "handler",
  "schema",
  "router",
  "bin",
  "config",
];

// from → the layers it may import. A layer may always import itself.
const ALLOWED = {
  lib: ["util"],
  util: [],
  model: ["util"],
  service: ["model", "util", "lib"],
  templates: ["util"],
  middleware: ["service", "util", "lib"],
  controller: ["service", "templates", "util", "lib"],
  schema: ["util"],
  handler: ["service", "schema", "util"],
  router: ["handler", "middleware", "util"],
  bin: ["service", "util"],
  config: [],
};

const only = (allowed, to, message) => ({
  to,
  disallow: { from: el(...ALL_LAYERS.filter(l => !allowed.includes(l))).concat(category("root")) },
  message,
});

const policies = [
  // Packages and Node built-ins are open unless a policy below closes one.
  { allow: { to: { module: { origin: ["external", "core"] } } } },

  ...Object.entries(ALLOWED).map(([from, to]) => ({
    from: { element: { type: from } },
    allow: { to: el(from, ...to) },
  })),

  // Composition roots wire the entry layers together. They reach a service only to start or
  // check one at boot, never a model or a template.
  {
    from: category("root"),
    allow: {
      to: el("router", "controller", "middleware", "service", "lib", "util", "config").concat(
        category("root")
      ),
    },
  },

  // --- Closed doors: these override the table above. ---
  only(
    ["model", "util"],
    category("db"),
    "Only src/model may open the database (util/mysql, util/sqlite): move this query into a model."
  ),
  only(
    ["model", "service", "middleware", "lib", "util"],
    category("redis"),
    "Redis is reached through a model or a service, not from an entry layer or a template."
  ),
  only(
    ["util"],
    external("knex", "mysql2", "mysql2/*", "better-sqlite3", "redis"),
    "Database and cache drivers are wrapped in src/util; import the wrapper."
  ),
  // Queries are written with the typed builder in src/model/queryBuilder, which runs them through
  // knex. A model may name knex's types (a transaction it is handed); it never calls knex itself.
  only(["model"], external("kysely"), "Queries live in src/model: call a model function instead."),
  {
    from: { element: { type: "model" } },
    allow: { to: external("knex"), dependency: { kind: "type" } },
  },
  only(
    ["router", "handler", "middleware", "lib", "util"],
    external("express", "express-rate-limit", "cors", "socket.io"),
    "HTTP belongs to src/router, src/handler and the Express middleware."
  ),
  only(
    ["lib", "util"],
    external("@line/bot-sdk"),
    "The LINE SDK is wrapped by src/lib/bot; import that."
  ),
];
// server.ts is the one root that builds the Express app itself.
policies.push({
  from: { file: { path: "server.{js,ts}" } },
  allow: { to: external("express", "express-rate-limit") },
});

const SOURCE = [`src/**/*.${EXT}`, `bin/**/*.${EXT}`, `config/**/*.${EXT}`, `*.${EXT}`];
const TESTS = ["**/__tests__/**", "**/*.test.*", "**/*.spec.*"];
const TOOLING = ["eslint.config.js", "jest.config.js", "knexfile.js", "eslint/**"];

module.exports = [
  {
    files: SOURCE,
    ignores: [...TESTS, ...TOOLING],
    plugins: { boundaries },
    settings: {
      "boundaries/elements": [
        layer("lib", "src/lib"),
        layer("util", "src/util"),
        layer("model", "src/model"),
        layer("service", "src/service"),
        layer("templates", "src/templates"),
        layer("middleware", "src/middleware"),
        layer("controller", "src/controller"),
        layer("handler", "src/handler"),
        layer("schema", "src/schema"),
        layer("router", "src/router"),
        layer("bin", "bin"),
        layer("config", "config"),
      ],
      "boundaries/files": [
        { pattern: [`*.${EXT}`, `src/*.${EXT}`], category: "root" },
        { pattern: `src/util/{mysql,sqlite}.${EXT}`, category: "db" },
        { pattern: `src/util/redis.${EXT}`, category: "redis" },
      ],
      "boundaries/include": SOURCE,
      "boundaries/ignore": [...TESTS, ...TOOLING],
      "import/resolver": { node: { extensions: [".ts", ".js", ".json"] } },
    },
    rules: {
      "boundaries/dependencies": [
        "error",
        { default: "disallow", checkAllOrigins: true, policies },
      ],
      // A file under src/ or bin/ that belongs to no layer above (a new top-level folder) is a
      // layer nobody agreed on.
      "boundaries/no-unknown-files": "error",
    },
  },

  {
    files: [`src/**/*.${EXT}`, `bin/**/*.${EXT}`, `__tests__/**/*.${EXT}`],
    plugins: { arch },
    rules: { "arch/folder-layout": ["error", LAYOUT] },
  },

  // Everything that ships is TypeScript, tests included.
  {
    files: [...SOURCE, "__tests__/**/*.js"],
    ignores: TOOLING,
    plugins: { arch },
    rules: { "arch/no-javascript": "error" },
  },

  {
    files: [`src/**/*.${EXT}`, `bin/**/*.${EXT}`],
    ignores: TESTS,
    plugins: { arch },
    rules: {
      // src/util/logger is the log; console output has no level and no category.
      "no-console": "error",
      "arch/no-inline-redis-key": "error",
      eqeqeq: ["error", "always"],
      "no-var": "error",
      "prefer-const": "error",
    },
  },

  // HTTP handlers: src/handler only. A route file mounts handlers, it does not define them.
  {
    files: [
      "src/controller",
      "src/router",
      "src/service",
      "src/model",
      "src/templates",
      "src/util",
      "src/lib",
      "bin",
    ].map(dir => `${dir}/**/*.${EXT}`),
    ignores: TESTS,
    plugins: { arch },
    rules: { "arch/no-http-handler": "error" },
  },

  // Bot context: src/controller and the bot middleware only.
  {
    files: ["src/handler", "src/router", "src/service", "src/model", "src/templates", "bin"].map(
      dir => `${dir}/**/*.${EXT}`
    ),
    ignores: TESTS,
    plugins: { arch },
    rules: { "arch/no-bot-handler": "error" },
  },
];
