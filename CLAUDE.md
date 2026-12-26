# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Princess Connect Re:Dive LINE chatbot — a production LINE messaging bot using an in-house layer in `app/src/lib/bot` over `@line/bot-sdk`, with a React admin frontend. Provides game features (gacha simulation, character lookup, guild battle coordination, raid boss, janken arena, trade market), group management (levels, rankings, custom commands), and AI conversation via Google Gemini.

## Repository Layout

Two separate Yarn packages, each with its own `package.json` and `yarn.lock`: `app/` (all backend code) and `frontend/` (admin dashboard, embedded as LINE LIFF). They are not Yarn workspaces; the root `package.json` holds glue scripts, and `yarn setup` installs both. Design specs live in `docs/`.

- Cron is the worker process inside `app/` (see below).
- knex (`app/migrations/`) is the single schema source.

## Runtime Architecture

### Local development (the normal workflow)

- `make infra` runs **only** MySQL + Redis + phpMyAdmin in Docker (`docker-compose.yml`).
- `app/` and `frontend/` run on the host via `yarn dev`, **not** in containers.
- The bot listens on `PORT=9527` (fallback default in `app/server.ts`); frontend on `3000`.
- Vite proxies `/api`, `/webhooks`, `/socket.io` from `3000` → `9527` (`frontend/vite.config.ts`), so the frontend talks to the bot directly without nginx.
- For LINE webhook + LIFF testing, use Cloudflare quick tunnel: `make cf-go` (= `cf-up` + `cf-tunnel`) launches `cloudflared --url http://localhost:3000`, then syncs the trycloudflare URL into LINE's webhook, LIFF endpoint, and `.env`'s `APP_DOMAIN` in one shot. Restart the bot afterwards so Flex image URLs pick up the new `APP_DOMAIN`.
- Root `.env` is the single env file — loaded outside production by `app/server.ts`, `app/tasks.ts` and the bin scripts through `app/src/util/loadEnv.ts` (their first import), and by `app/knexfile.js` via `dotenv`.

### Production

- Since 2026-07-29: single AWS EC2 `t4g.medium` (Graviton/arm64, Ubuntu 24.04, `ap-east-2`), one docker compose stack in `~/stack` on the host — **not** in this repo, and **not** Portainer-managed (Portainer is not deployed on this machine).
- Reverse proxy is **Caddy** (not Traefik) fronting `pudding.hanshino.dev`.
- Three services: **bot** (`yarn start`), **frontend** (pre-built static), **worker** (`yarn worker`). Plus a one-shot **redive-migrate** service on the host compose: bot and worker `depends_on` it with `service_completed_successfully`, so every `docker compose up` (webhook- or timer-triggered) runs `knex migrate:latest` with the new image before the new bot/worker start — no manual migrate step on deploy.
- CI (`.github/workflows/main.yml`) only builds `linux/arm64` images and pushes to `ghcr.io/hanshino/redive_backend` / `ghcr.io/hanshino/redive_frontend` (tags `latest` and the commit SHA). The only deploy target is arm64, so there is no amd64 build.
- **Deployment is automatic: CI pokes the host, a timer is the fallback.** After both images are pushed, the `deploy` job in `.github/workflows/main.yml` POSTs a signed request (HMAC-SHA256 with the `DEPLOY_HOOK_SECRET` repo secret) to `https://genbu.hanshino.dev/hooks/deploy`. That is the host's shared deploy webhook (`~/stack/deploy_hook.py`, `deploy-hook.service`, set up from the genbu repo); it only touches `~/stack/.deploy-trigger`, and `stack-deploy.path` then starts `stack-deploy.service`: `db-sync.sh` → `docker compose pull --quiet` → `docker compose up -d --remove-orphans` → `docker image prune -f`. The same service also runs every 5 minutes from `stack-deploy.timer`, so a failed webhook call only delays a deploy. Every deploy converges the whole stack, not just redive. The unit files live on the host in `/etc/systemd/system/`, not in this repo. To check a deploy: `ssh haws 'journalctl -u stack-deploy.service -n 50'` (webhook calls: `journalctl -u deploy-hook.service`), or compare the running image against the registry with `docker compose ps -q <svc>` + `docker inspect -f '{{.Image}}'`.
- `docker-compose.traefik.yml` in this repo is stale (Traefik + Portainer-era, `hanshino/redive_backend` on Docker Hub) and not used by the running stack, but it's kept as the canonical source for the four path prefixes Caddy routes to the bot — `/api`, `/webhooks`, `/bot-assets`, `/socket.io` — do not delete without carrying that list somewhere else first.

### Bot process vs worker process

Both run from `app/`, sharing the same codebase and `.env`:

- **bot** (`yarn dev` locally, `yarn start` in the image, which runs the compiled `server.ts`): native bot layer + Express + Socket.IO on port 9527. Handles LINE webhooks, REST API under `/api`, static assets at `/bot-assets`.
- **worker** (`yarn dev:worker` locally, `yarn worker` in the image, which runs the compiled `tasks.ts`): cron scheduler that reads `app/config/crontab.config.ts` and executes scripts in `app/bin/` (auto-gacha, chat-exp aggregation, daily cleanup, achievement evaluation, race lifecycle, etc.). Never starts the HTTP server.

## Backend (app/) Internals

### Bot middleware chain (`app/src/app.ts#App`)

Order matters — this is the actual chain:

1. `setProfile` → `statistics` → `recordLatestGroupUser` → `lineEvent`
2. `config` (loads per-group `guildConfig` into `context.state`) → `transfer` (Discord mirror) → `HandlePostback`
3. `rateLimit` → `recordSession` (group chat log the AI reads as context; before the commands so it holds them too) → `alias`
4. `GlobalOrderBase` → `OrderBased` (main command router) → `CustomerOrderBased` (user-defined commands)
5. `interactWithBot` (mention-triggered Gemini fallback) → `Nothing` (in a private chat, Gemini answers any text that is no command)

Command routing in `OrderBased` (`app/src/controller/command/CommandController.ts`) composes routers from every domain controller (gacha, battle, worldboss, janken, achievement, market, coupon, race, subscribe, character, job, etc.) plus top-level `text(...)` matchers. Adding a new command almost always means appending to `OrderBased` or exposing a `.router` array from a controller. Define it with `command(name, pattern, action)` (`app/src/controller/common/tracked.ts`), which counts its use in Umami, and add the name to `docs/analytics-events.md`; a postback action is wrapped in `tracked(name, action)`.

### TypeScript

The backend is TypeScript, tests included. What stays `.js`: `migrations/`, `seeds/`, `scripts/`, and the tool configs (`eslint.config.js`, `eslint/`, `jest.config.js`, `knexfile.js`).

- Write new files in `.ts`, with `import` / named `export` (no default export).
- Plain `node` cannot load the source tree any more. Locally, `yarn dev` / `yarn dev:worker` run through `tsx`, and a test that spawns `node` passes `--import tsx`. `yarn start` / `yarn worker` are for the image, where `yarn build` (`tsc -p tsconfig.build.json`) has compiled each `.ts` to a `.js` beside it; existing `.js` ships untouched.
- Jest runs tests through ts-jest (transpile only; `yarn typecheck` checks the types). `jest.mock` is hoisted above the imports, so a module that must load after some setup is loaded with `jest.requireActual<typeof Mod>(path)` and `import type * as Mod`.
- Tests: the global mocks are in `app/__tests__/setup.ts`. A mocked module is used through `jest.mocked(Module)`. A fixture carries its real type; `partial<T>()` and `stub()` from `app/__tests__/helpers/partial.ts` are for a double with only some fields, and for a shape that is wrong on purpose. The `no-unsafe-*` lint rules are off in test files; everything else applies.
- A test that needs MySQL builds its own throwaway database with `createWorldBossTestDatabase(label)` from `app/__tests__/helpers/worldBossFixture.ts` (all migrations, dropped afterwards) and mocks `util/mysql` with it. No test writes to the shared local `Princess` database.

### Architecture rules

`app/eslint/architecture.js` is the definition of the target layering, enforced by `yarn lint`: which layer may import which, that only `src/model` opens the database, that Express `(req, res)` handlers live only in `src/handler`, that the bot `context` stops at `src/controller`, and that everything is TypeScript. Read it before adding a file.

- `app/eslint-suppressions.json` is empty: every violation that predated the rules has been fixed. Never add to it to get a change through.

### Layers

Files are `app/src/<layer>/<domain>/<File>.ts`. The layers are `controller/` (LINE commands), `handler/` + `router/` (HTTP), `service/`, `model/`, `templates/` (LINE Flex builders) and `schema/`; `middleware/`, `lib/` and `util/` have no domains. A domain (`janken`, `worldboss`, `chatlevel`, ...) has the same name in every layer.

- The domain list, the files allowed at a layer's root and the file naming are `DOMAINS` and `LAYOUT` in `app/eslint/architecture.js`, enforced by `arch/folder-layout`. Adding a domain means adding it there.
- Where a new file goes: the first row that fits. PascalCase is a unit of its layer, camelCase is a helper; `yarn lint` checks the names, the domain / `common/` choice is yours.

  | The code                                             | File                                                        |
  | ---------------------------------------------------- | ----------------------------------------------------------- |
  | answers a LINE command                               | `controller/<domain>/XxxController`                         |
  | answers an HTTP request / mounts the routes          | `handler/<domain>/XxxHandler` / `router/<domain>/xxxRouter` |
  | is started by cron                                   | `bin/Xxx`                                                   |
  | reads or writes a table                              | `model/<domain>/Xxx`, after its rows, no `Model` suffix     |
  | builds a Flex message                                | `templates/<domain>/Xxx`                                    |
  | is a game or business rule                           | `service/<domain>/XxxService`                               |
  | helps one domain of a controller, handler or service | beside its user, camelCase                                  |
  | helps several domains of a controller                | `controller/common/`, camelCase                             |
  | knows nothing about the game                         | `util/`, camelCase                                          |

- No `index.ts` re-exports.
- A unit test sits in the `__tests__/` beside its module as `<Module>[.<topic>].test.ts`. The top-level `app/__tests__/` holds only API, migration, seed, lint-rule and entry-point tests, plus setup and helpers.

- **Models (target shape)**: a model is a module of named, typed query functions for one table or one join, each taking an optional `trx` last (or a required one first when it only makes sense inside a transaction). Queries are written with Kysely through `queryBuilder(trx)` from `app/src/model/queryBuilder.ts`, which builds the SQL against `schema.generated.ts` and runs it through the knex connection, so it joins any knex transaction it is handed. A service opens a transaction with `transaction(async trx => ...)` from the same file (knex underneath) and passes `trx` to every model call inside. The World Boss models (`app/src/model/worldboss/WorldBoss*.ts`) are the reference.
- **`schema.generated.ts`** is produced by `cd app && yarn db:types` from a throwaway database built by the migrations; run it after adding a migration (CI runs `--verify`). A BIGINT reads as `number | string` (mysql2 `supportBigNumbers`), which is why ids and sums go through `util/decimalInteger`.
- **Kysely is pinned to 0.28**: 0.29 is ESM-only and jest cannot `require` it without `--experimental-vm-modules`. Move up when the backend is ESM.
- **Shared clients**: `app/src/util/mysql.ts` exports `mysql` (the knex pool), which only `queryBuilder.ts` imports, and `app/src/util/redis.ts` exports `redis`. A `jest.mock` factory for either returns `{ mysql }` / `{ redis }`.
- **Middleware** holds both bot-chain middleware and the Express `/api` token auth (`validation.ts`).

### Data layer

- **MySQL** via Knex (`app/knexfile.js`) — database is hardcoded `Princess`. Host-run migrations read the root `.env` (`DB_HOST=mysql` maps to the docker-exposed port 3306 on localhost).
- **Redis** — per-source bot state + general cache (`app/src/util/redis.ts`). Every key is built in `app/src/util/redisKeys.ts`, named `<domain>:<use>[:<id>...]` (rule, full list and how to rename one: `docs/plans/redis-keys.md`). State TTL is 3600 seconds, refreshed on write (`app/src/lib/bot/native/stateStore.ts`); defaults live in `app/bot.config.ts`. There is no separate 15-minute state TTL.
- **SQLite** — read-only game data (`app/assets/redive_tw.db`) and a local task log (`app/assets/task.db`); accessed via `better-sqlite3`: the game data through `app/src/model/character/UnitProfile.ts`, with `app/src/util/sqlite.ts` as the connection factory, and the task log through `app/src/model/system/Task.ts`.
- **Served pictures** — `app/bot-assets/`, public at `/bot-assets`. Never put them in `app/assets/`: production mounts the host's `~/data/redive-assets` over that directory, so files added there in the image are hidden. Bump `version` in `app/package.json` when a picture changes, or LINE keeps its cached copy.
- **Migrations** — `app/migrations/`. Create new ones with `cd app && yarn knex migrate:make <name>` — never hand-write. knex is the single schema source (the old docker `Princess.sql` init was folded into the `20210101000000_baseline_initial_schema` migration). **Fresh DB bootstrap**: `cd app && yarn migrate && yarn knex seed:run` (migrate builds all tables, seeders fill `chat_exp_unit` / `GachaPool` / etc.) — there is no more SQL injected at container first-boot. **Do not specify a collation when creating the database** (or specify `utf8mb4_0900_ai_ci` explicitly) — MySQL 8's default must match what `20260327_unify_all_collation_to_0900.js` assumes, or later migrations fail with `Illegal mix of collations`; see the comment in `20210101000000_baseline_initial_schema.js` for the full story.

### Socket.IO

`app/src/util/connection.ts` constructs the shared Express `server`, wraps it in `http`, and attaches `io` to the same port. Frontend connects through the Vite proxy in dev, through Caddy in prod.

## Frontend (frontend/) Internals

- Bundler: **Vite 8** (not CRA). No test runner is configured — Jest tests exist only in `app/` (`__tests__/` dirs alongside services/controllers/bin).
- Stack: TypeScript + Tailwind v4 + shadcn/ui (Radix) + motion + React Router 8. Entry `frontend/src/main.tsx` → `App.tsx`; pages under `src/pages/`. `yarn build` runs `tsc --noEmit` first. Plan and route checklist: `docs/plans/frontend-v2.md`.
- Auth uses LINE LIFF (`@line/liff`) — pages assume a LIFF context, and LIFF endpoint URLs are kept in sync by `make cf-tunnel` in dev.
- Design system: `DESIGN.md` (布丁屋集點卡). Illustration slots and AI art prompts: `frontend/src/art.ts`, `docs/art-direction.md`.
- UI copy: avoid unnecessary secondary labels and descriptions. Let the layout do the explaining.

## Common Commands

`yarn dev` at the root runs app + frontend concurrently; each workspace's own scripts are in its `package.json`, and `make help` lists every Makefile target. The non-obvious ones:

```bash
make infra                                    # MySQL + Redis + phpMyAdmin only — bot/frontend run on the host
make cf-go                                    # tunnel + sync URL into LINE webhook, LIFF, .env APP_DOMAIN
cd app && yarn dev:worker                     # cron scheduler (tasks.ts + app/bin/*) — no HTTP server
cd app && yarn db:types                       # regenerate src/model/schema.generated.ts after a migration
cd app && yarn typecheck                      # tsc --noEmit; jest and the build do not type-check
cd app && yarn test -- path/to/file.test.ts   # single test file
cd app && yarn knex migrate:make <name>       # never hand-write a migration
cd app && yarn migrate && yarn knex seed:run  # fresh-DB bootstrap
cd app && SEED_TESTER_ID=U... node scripts/seed-local.js  # rich local demo data (--remove to undo); local DB only
```

## LINE Webhook Flow

`POST /webhooks/line` is mounted by `app/src/lib/bot/native/server.ts`, with its Express side in `app/src/middleware/lineWebhook.ts`; `app/bot.config.ts` contains only initial state. `BOT_ENGINE` accepts unset or `native`; rollback requires a git revert. To rotate the public URL during development, run `make cf-go` (or just `make cf-tunnel` if cloudflared is already up) and restart the bot.

### Group message design

- Treat messages sent into LINE groups as shared public UI. Keep them objective and never include the triggering user's private state merely because that data is available.
- Public group cards may show shared game state and clearly attributed public events. Personal quotas, progress, EXP, rewards, ledgers, and history belong in LIFF or an explicitly private context.
- Avoid one reply per action for frequently used group features. Prefer silent handling, throttling, aggregation, or milestone-only announcements.
- Delayed group announcements must use the existing reply-token queue (`replyTokenQueue` + `broadcastQueue`); do not introduce LINE Push for them.
- Build every Flex card from `app/src/util/flexKit.ts` (rules: "LINE Flex cards" in `DESIGN.md`); a template holds no hex colours and no buttons of its own.
- Before designing any LINE message, classify every field as public state or personal state. Do not mix both in one group Flex Message.

## Code Style

- ESLint 10 + Prettier 3: double quotes, trailing commas (`es5`), 100-char print width (`app/eslint.config.js`, root `.prettierrc`). `.ts` files are linted with typescript-eslint's `strictTypeChecked` + `stylisticTypeChecked` plus the extra rules in `app/eslint.config.js`, with no suppressions. Husky + lint-staged format on commit via `app/node_modules/.bin/prettier` (monorepo-wide).
- Backend `.js` is CommonJS (`require` / `module.exports`); backend `.ts` uses `import` / `export` and compiles to CommonJS. Frontend is ESM (`"type": "module"`).

## Environment

Copy `.env.example` to root `.env`. Required: `LINE_ACCESS_TOKEN`, `LINE_CHANNEL_SECRET`, `DB_PASSWORD`, `DB_USER`, `DB_USER_PASSWORD`, `REDIS_PASSWORD`. Optional but commonly used: `LINE_LIFF_ID` + variants, `LINE_LOGIN_CHANNEL_ID/SECRET` (for `make cf-tunnel`'s LIFF update), `GEMINI_API_KEY`, `PICTSHARE_URL` + `PICTSHARE_UPLOAD_CODE`, `UMAMI_URL` + `UMAMI_WEBSITE_ID`. `APP_DOMAIN` is rewritten in-place by `make cf-tunnel` so Flex image URLs always point at the active tunnel host.

## Key Config Files

- `app/config/default.json` — game logic constants, external link URLs, color palette; read via `require("config").get(...)`.
- `app/config/crontab.config.ts` — cron schedule → `app/bin/<Script>` mapping (edit here when adding background jobs).
- `docker-compose.yml` — infra only. No longer mounts any SQL init; schema is bootstrapped purely by knex.
- `docker-compose.traefik.yml` — stale Traefik + Portainer-era compose; not used by production (which runs Caddy from `~/stack` on the host) or locally. Kept only as the canonical list of bot path prefixes — see Production above.
