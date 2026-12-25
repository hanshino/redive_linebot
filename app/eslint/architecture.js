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
// Violations that already existed are recorded in eslint-suppressions.json, so `yarn lint` is green
// and only new violations fail. `yarn lint:debt` prints what is left; `yarn lint:prune` drops the
// entries a change has paid off. Never add to that file to get a change through.

const boundaries = require("eslint-plugin-boundaries");
const arch = require("./arch-plugin");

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
    "The LINE SDK is wrapped by src/lib/bot and src/util/line; import those."
  ),
];
// server.js is the one root that builds the Express app itself.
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
      // A file under src/ or bin/ that belongs to no layer above (src/repositories, a new
      // top-level folder) is a layer nobody agreed on.
      "boundaries/no-unknown-files": "error",
    },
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
      // src/util/Logger is the log; console output has no level and no category.
      "no-console": "error",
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
