# v1 page inventory: pages NOT covered by the other specs

Source: `git show d7a60a52:frontend/src/App.jsx` (v1) plus backend `app/src/router/*`. Paths below are relative to `frontend/src/` at d7a60a52 unless noted. Backend deep links were found by grep in `app/src` (file:line, paths relative to `app/src/`).

Conventions
- Audience: **anyone** = no login needed in page and API; **login** = page shows AlertLogin or API uses verifyToken; **admin** = RequireAdmin guard (`/api/me` returns `privilege`) and backend `/api/admin/*` = verifyAdmin + verifyPrivilege(5), writes on gacha-pool/banner/global-order = privilege 9; **owner** = RequireSponsorshipOwner (`canManageSponsorship`, userId equals env owner id).
- Nav = v1 `components/NavDrawer.jsx` (hamburger/desktop drawer); BottomNav (mobile, `components/BottomNav.jsx`) only has Home / signin / trade market / rankings.
- All bot deep links use `getLiffUri(size, path)` (`templates/common/index.js:111`) = `https://liff.line.me/<id><path>`; LIFF lands on `/liff/:size/*`, which strips LIFF OAuth params and `navigate`s to `/<path>` (`layouts/LiffLayout.jsx`). Query params survive (e.g. `?exchangeId=`).

## Index (every v1 route exactly once)

| path | audience | entry points | one-line purpose |
|---|---|---|---|
| `/liff/:size/*` | anyone | every LIFF link (LIFF endpoint) | redirect shim: strips LIFF params, remembers size, forwards to sub-path |
| `/` | anyone (TodayCard needs login) | nav, BottomNav, bot `/link` (`app.js:240`), welcome (`templates/common/welcome.js:81`) | landing: today card, feature grid, announcements, site stats |
| `/rankings` | anyone (support-hide toggle needs login) | nav, BottomNav, Home grid, bot `/link` (`app.js:245`) | 5-tab leaderboard: level, gacha, god stone, achievements, support |
| `/janken` | anyone | nav, Flex (`templates/application/Janken.js:659,978`) | polled battle feed + season ELO ranking |
| `/worldboss` | login (API verifyToken; page has no login gate) | nav, bot `.世界王` Flex (`controller/application/WorldBossController.js:22`) | season boss status, attack buttons, leaderboard, own rewards |
| `/race` | anyone | nav, Flex (`templates/application/Race.js:644`, non-betting state) | live race track, event log, recent history |
| `/race/bet` | login | Race page button, Flex (`Race.js:644`, betting state, size tall) | place bets on runners, see own bets and settlement history |
| `/race/:raceId` | anyone | in-page only (Race history rows) | finished race result and pool summary |
| `/gacha/exchange` | login for balance/purchase (shop list is public) | nav, Home grid/TodayCard, Flex (`templates/princess/GodStoneShop.js:127`) | spend god stones on characters |
| `/bag` | see achievements-bag-equipment.md | | |
| `/equipment` | see achievements-bag-equipment.md | | |
| `/trade/market` | login | nav, BottomNav, TodayCard, Flex (`templates/application/PublicMarket.js:211`) | browse sell-book / buy-book per character, buy or fulfil |
| `/trade/sell` | login | Market, MyListings, MarketListing buttons, Flex (`PublicMarket.js:221`) | create a sell listing |
| `/trade/buy` | login | Market, MyListings buttons, Flex (`PublicMarket.js:231`) | create a buy (bounty) order, money pre-reserved |
| `/trade/my-listings` | login | nav, redirect from `/trade/manage`, post-create redirect | my open/closed listings + legacy 1:1 trade log |
| `/trade/listings/:id` | login | row links in Market and MyListings | listing detail: purchase / fulfil / cancel |
| `/trade/manage` | anyone (redirect) | old shared links | Navigate to `/trade/my-listings` |
| `/trade/*` | anyone (redirect) | old shared links | Navigate to `/trade/market` |
| `/groups` | login | nav only (no bot link) | list of my LINE groups, each card links to the 4 group pages |
| `/group/:groupId/record` | login | GroupCard, Flex (`templates/application/Group/line.js:142`) | per-group speak-count ranking |
| `/group/:groupId/config` | login | GroupCard, Flex (`Group/line.js:216`) | per-group feature toggles, sender, Discord relay, welcome text |
| `/group/:groupId/battle` | login | GroupCard, Flex (`Group/line.js:169`) | monthly 3-hit sign-in table for the clan-battle feature |
| `/panel/manual` | anyone (send button needs LIFF chat context) | nav, Home grid, bot `/link` (`app.js:252`), welcome (`welcome.js:82`, size tall) | command manual with one-tap "send to chat" |
| `/panel/group/battle/control` | LIFF chat context | none found | clan-battle control panel that sends `.gbs`/`.nextweek`... to chat |
| `/panel/group/battle/:week?/:boss?` | LIFF chat context | none found | custom clan-battle sign-up form, sends `.gbs` then closes LIFF |
| `/source/:sourceId/customer/orders` | login to edit (list GET is public) | GroupCard, Flex (`Group/line.js:189`, `templates/application/CustomerOrder/line.js:330`) | CRUD of user-defined bot commands for a group/room |
| `/achievements` | see achievements-bag-equipment.md | | |
| `/prestige` | see signin-prestige-xp.md | | |
| `/xp-history` | see signin-prestige-xp.md | | |
| `/xp-history/about` | see signin-prestige-xp.md | | |
| `/auto/settings` | see auto.md | | |
| `/auto/history` | see auto.md | | |
| `/auto/match` | see auto.md | | |
| `/topics` | login | nav, Flex (`templates/application/TopicCloud.js:121`) | word cloud of my / a group's chat keywords |
| `/signin` | see signin-prestige-xp.md | | |
| `/admin/gacha-pool` | admin | nav, bot `.後台管理` (`templates/application/Admin.js:52`, trigger `app.js:282`) | list and delete gacha characters, show per-star probability sums |
| `/admin/gacha-pool/new` | admin | pool list button | add a pool character |
| `/admin/gacha-pool/:id/edit` | admin | pool list row | edit a pool character |
| `/admin/gacha-banner` | admin | nav | list/delete gacha banners (limited-time up-pools) |
| `/admin/gacha-banner/new` | admin | banner list button | create a banner (default disabled) |
| `/admin/gacha-banner/:id/edit` | admin | banner list row | edit a banner |
| `/admin/gacha-shop` | admin | nav | CRUD of god-stone shop items |
| `/admin/global-order` | admin | nav, bot `.後台管理` (`Admin.js:43`) | CRUD of global (all-group) custom commands |
| `/admin/messages` | admin | nav | live feed of incoming LINE events over socket.io |
| `/admin/coupons` | admin | nav | CRUD of coupon codes + claim stats drawer |
| `/admin/worldboss` | admin | nav | CRUD of world bosses and seasons, open a draft season |
| `/owner/sponsorships` | owner | nav ("站務") | list sponsorship records, search a player |
| `/owner/sponsorships/new` | owner | list button | register a sponsorship (confirm step, idempotency key) |
| `/owner/sponsorships/players/:id` | owner | list search, detail rows | one player's cumulative sponsorship total + records |
| `/owner/sponsorships/:id` | owner | list rows | one sponsorship record; bind it to a player |

---

## Details

### `/liff/:size/*` (`layouts/LiffLayout.jsx`)
- Audience: anyone; reached by every LIFF link. Not a page: forwards to `/<rest>`, writes `localStorage.liff_size` (used later by `buildLiffRedirectUri` in `utils/liffAuth.js`).
- API: none.
- Overlap/dead: `size` is only honoured by LIFF-side config, the web app ignores it apart from login redirect. BottomNav hides itself when `liffContext.viewType` is not "full" (so tall/compact pops have no nav).

### `/` Home (`pages/Home/*`)
- Audience: anyone; logged-in users also get TodayCard (sign-in state, god stones, shortcuts to /signin, /gacha/exchange, /trade/market).
- Does: greeting, FeatureGrid (6 fixed tiles: rankings [labelled 幹話等級], gacha exchange, equipment, auto settings, auto match, manual), AnnouncementBoard accordion, StatsGrid (bot-wide usage numbers).
- API: GET `/api/me/signins`, GET `/api/announcements/1`, GET `/api/statistics`.
- Overlap: TodayCard reuses the Signin page API; FeatureGrid duplicates nav entries and omits janken/worldboss/race/trade/groups. Backend `/api/users/me/statistics` has no v1 caller.

### `/rankings` (`pages/Rankings/*`)
- Audience: anyone; 支持榜 shows "me" panel + hide toggle only when logged in.
- Does: 4 overview cards + tabs: 等級排行 (with prestige stars, awakened chip, build tag, expandable blessings), 轉蛋蒐集, 女神石, 成就蒐集, 支持榜 (sponsor months, self opt-out).
- API: GET `/api/chat-levels/rankings`, GET `/api/gacha/rankings/0`, GET `/api/god-stone/rankings`, GET `/api/achievements/rankings`, GET `/api/support-rankings`, GET `/api/support-rankings/me`, PUT `/api/support-rankings/me`.
- Overlap: one of 5 "ranking" surfaces (also janken ranking, worldboss leaderboard, group speak-rank, achievement page progress). Level tab data overlaps `/prestige` and `/xp-history` (same chat-level source). 支持榜 is fed by Owner sponsorships (`/owner/sponsorships*`).

### `/janken` (`pages/Janken/*`)
- Audience: anyone (no login gate; endpoints are public).
- Does: polls recent matches every 30 s and ELO ranking every 60 s; shows season chip and rank labels; stale-data banner on failure.
- API: GET `/api/janken/rankings`, GET `/api/janken/recent-matches`.
- Overlap: `/auto/match` (specced) is the personal janken view of the same games. Backend `/api/janken/seasons`, `/seasons/:id/top`, `/me/today-reward` have no v1 caller (memory notes a desktop redesign was planned, not built).

### `/worldboss` (`pages/Worldboss/index.jsx`, 2280 lines)
- Audience: login required by API (`router.use("/world-boss", verifyToken, ...)`, `router/api.js`); page has no AlertLogin so logged-out users just see error alerts.
- Does: current season/round HP board, attack buttons (types incl. relay effects "鼓舞/封印"), cooldown 5 s, daily action cap, result card + level-up, own latest reward, top-50 leaderboard, effect history. If opened from a LINE group LIFF context it forwards `groupId` so the clear gets announced.
- API: GET `/api/world-boss/status`, GET `/api/world-boss/leaderboard?limit=50`, GET `/api/world-boss/me`, POST `/api/world-boss/attack`.
- Overlap: auto attack lives in `/auto/settings` (`bin/AutoWorldBossAttack.js`); content is configured by `/admin/worldboss`. Leaderboard is a 2nd ranking not on `/rankings`.

### `/race`, `/race/bet`, `/race/:raceId` (`pages/Race/{index,Bet,Detail}.jsx`, `api/race.js`)
- `/race` (anyone): polls current race (betting / running / finished), track + positions, event log, last 5 finished races (rows link to `/race/:raceId`); button to `/race/bet`.
- `/race/bet` (login): countdown to `betting_end_at`, pick runners with amount presets, multi-bet confirm, god-stone balance, tab with last 20 bets and settlement.
- `/race/:raceId` (anyone): finished-race result (winner, ranking, pool/bet stats), 404 state. No bot link; reachable only from the history list.
- API: GET `/api/race/current`, GET `/api/race/history?limit=`, GET `/api/race/:raceId`, GET `/api/race/current/my-bets`, GET `/api/race/my-history?limit=`, POST `/api/race/bet`, GET `/api/inventory/total-god-stone`.
- Overlap: auto betting is configured in `/auto/settings` / `/auto/match` (`/api/auto-preference/match-bet`). Balance chip appears on 5 pages (race bet, exchange, market, bag, Home). Backend `/api/race/recent-finished` has no v1 caller (`/race` uses `/current` fallback instead).

### `/gacha/exchange` (`pages/Gacha/Exchange.jsx`)
- Audience: login for history/purchase; `GET /api/god-stone-shop` is public but page needs both calls and shows AlertLogin.
- Does: character shop sorted unowned-first, balance, confirm dialog (destructive, irreversible), "owned" detection, deep link `?exchangeId=` highlights an item and opens the confirm (from the Flex card).
- API: GET `/api/god-stone-shop`, GET `/api/god-stone-shop/history`, POST `/api/god-stone-shop/purchase`.
- Overlap: owned characters also appear in `/bag` (specced); items managed by `/admin/gacha-shop`; characters are the same entities as the trade market. Name says "gacha" but it is a currency shop, not a gacha draw (draw is chat-only).

### Trade: `/trade/market`, `/trade/sell`, `/trade/buy`, `/trade/my-listings`, `/trade/listings/:id` (+ redirects `/trade/manage`, `/trade/*`) (`pages/Trade/*`)
- Audience: login (all pages AlertLogin; every `/api/public-market/*` is verifyToken).
- `market`: two order books toggled by `?orderType=sell|buy` (+ `?characterId=`); character picker with wallet chip; per-row "buy now" / "sell to him" with blocked reasons (owned, insufficient funds).
- `sell`: price form for a character you own (fee breakdown, per-user open-listing cap). `buy`: bounty for a character you do NOT own, funds reserved up front.
- `my-listings`: my open/closed listings, locked-funds banner, plus a "legacy" block listing old 1:1 trades.
- `listings/:id`: states open / fulfilled / cancelled / invalidated; actions purchase (sell order), fulfil (buy order), cancel (owner, refunds buy orders).
- Redirects: `/trade/manage` -> my-listings, `/trade/*` -> market (old 1:1 trade links).
- API: GET `/api/public-market/summary`, GET `/api/public-market/characters?orderType=`, GET `/api/public-market/listings?itemId=&orderType=`, GET `/api/public-market/my-listings`, GET `/api/public-market/listings/:id`, POST `/api/public-market/listings`, DELETE `/api/public-market/listings/:id`, POST `/api/public-market/listings/:id/purchase`, POST `/api/public-market/listings/:id/fulfill`, GET `/api/inventory`, GET `/api/inventory/pool`, GET `/api/trades?page=&per_page=`.
- Overlap: sell and buy are the same form with opposite money flow; market, sell, buy, my-listings all re-fetch `/summary` + `/inventory`. `/bag` links to sell/market. Dead: backend `/api/market/:id` (+ `/transactions`) and `POST /api/trades` (old 1:1 trade) have no v1 caller; only `GET /api/trades` survives for the legacy block. Bot has deep links to market/sell/buy only; `/trade/my-listings` and `/trade/listings/:id` have none.

### `/groups` (`pages/Group/index.jsx`, `components/GroupCard.jsx`)
- Audience: login; nav item "我的群組" (`also: /group/`); no bot deep link.
- Does: cards (avatar, name, member count) with four buttons: 聊天數據 -> record, 群組設定 -> config, 戰隊管理 -> battle, 自訂指令 -> `/source/:id/customer/orders`.
- API: GET `/api/guilds`.
- Overlap: this is the hub for 5 group-scoped pages, but the Flex card from bot commands `/group` / `群組設定` (`app.js:294-295`) bypasses it and deep-links straight to each page. `/topics` group tab re-fetches the same `/api/guilds` list.

### `/group/:groupId/record` (`pages/Group/Record.jsx`)
- Audience: login (no membership check visible: `GET /api/groups/:id/speak-rank` has no verifyToken at all).
- Does: group banner, top contributors, "my stats" (matches `profile.userId`), member list with bars; handles left members.
- API: GET `/api/groups/:groupId/speak-rank`, GET `/api/guilds/:groupId`.
- Overlap: group-scoped sibling of the global chat-level ranking in `/rankings`; counts messages, not XP.

### `/group/:groupId/config` (`pages/Group/Config.jsx`, `components/GroupConfig/*`)
- Audience: login (intended for group admins, but see below).
- Does: feature on/off switches (list comes from `app/doc/GroupConfig.json`), custom bot sender name/icon, Discord webhook link/unlink with test, welcome message editor with variable insertion.
- API: GET `/api/group-config`, GET `/api/groups/:groupId/config`, GET `/api/guilds/:groupId`, PUT `/api/groups/:groupId/features/:name/:status`, PUT `/api/groups/:groupId/sender`, POST `/api/groups/:groupId/discord-webhook`, DELETE `/api/groups/:groupId/discord-webhook`, POST `/api/discord/webhook-test`, POST `/api/groups/:groupId/welcome-message`.
- Overlap / risk: same settings are also editable by chat commands (`#自訂頭像`, `GroupConfig.js`). Security note for the redesign: `GET /groups/:id/config` is unauthenticated and returns the stored Discord webhook URL; the PUT/POST routes use verifyToken but no group-membership or admin check is visible in router or controller. Worth confirming before exposing more.

### `/group/:groupId/battle` (`pages/Group/Battle.jsx`)
- Audience: login; month selector (default current month).
- Does: summary banner + per-member list of clan-battle 3-hit sign-in dates for the month.
- API: GET `/api/guilds/:groupId/battle-signs/months/:month`.
- Overlap/dead: backend has `GET/PUT /api/guilds/:id/battle-config` with no v1 caller. Bot only still handles `.done`, `.reset`, `.gblist` (`app.js:319-321`, `controller/princess/battle.js`); the sign-up commands the panel pages send no longer exist (see below), so this table may be stale/empty.

### `/panel/manual` (`pages/Panel/Manual.jsx`)
- Audience: anyone; "send command to chat" works only inside a LIFF chat context (`liff.sendMessages` via `useSendMessage`), otherwise copies to clipboard. Categories are filtered by `liffContext.type`.
- Does: static accordion of 4 categories (bot debug, chat level, group management, custom commands) with about 12 commands.
- API: none (static data in file).
- Overlap/dead: list is partial and stale (no gacha, janken, worldboss, market, race commands). Overlaps with the bot's `/link` menu (`app.js:236-254`) which is the other "help" entry. Moves to avatar menu in v2 plan.

### `/panel/group/battle/control` and `/panel/group/battle/:week?/:boss?` (`pages/Panel/BattleControl.jsx`, `BattleSign.jsx`)
- Audience: users inside a LIFF chat; nothing in nav and **no bot deep link** (grep for `panel/group` in app/src at HEAD and at d7a60a52 finds none; only `docs/plans/frontend-v2.md` and the v2 router placeholders mention them).
- Does: control = buttons sending `.gbs .gbc .nextweek .lastweek .setweek .showlastweek .nowweek .shownextweek .gb .done .reset .gblist .signtest` to the chat (confirm dialog for cancel/reset). sign = form (week, boss, 正式/補償/凱留 type, damage, comment, one-hit hotkeys via `?damage=`) that sends `.gbs <week> <boss> --type= --damage= --comment=` then `liff.closeWindow()`.
- API: none (LIFF `sendMessages` only).
- Overlap/dead: strong candidates to drop. Of those commands the backend only matches `.done`, `.reset`, `.gblist` (grep for `gbs`, `nextweek`, `showlastweek` in app/src returns nothing). Sign-in data it would feed is shown by `/group/:id/battle`.

### `/source/:sourceId/customer/orders` (`pages/CustomerOrder/index.jsx`, `components/OrderDialog.jsx`)
- Audience: login to edit; list is readable without login (`GET` has no verifyToken). `sourceId` is a group or room id.
- Does: list user-defined commands (keyword, replies, last trigger), add/edit via OrderDialog, enable/disable, soft delete (bot stops answering at once).
- API: GET `/api/sources/:sourceId/custom-orders`, POST `/api/sources/:sourceId/custom-orders`, PUT `/api/sources/:sourceId/custom-orders`, PUT `/api/sources/:sourceId/custom-orders/:orderKey/status`.
- Overlap: same OrderDialog and data shape as `/admin/global-order` (global scope vs per-source scope); same functionality as chat commands `#新增指令`, `.orderlist` listed in the manual. Reached from group cards or its own Flex button (`CustomerOrder/line.js:330`); not in nav.

### `/topics` (`pages/Topics/*`)
- Audience: login; nav "聊天文字雲"; Flex footer (`TopicCloud.js:121`), the cloud Flex is sent by `controller/application/topic.js`.
- Does: canvas word cloud, tabs "我的文字雲" / "群組文字雲" (group picked from my groups), period 7 or 30 days.
- API: GET `/api/topic/me?days=&groupId=`, GET `/api/topic/group/:groupId?days=`, GET `/api/guilds`.
- Overlap: group tab needs the group list from `/groups` data; `/api/topic/group/:id` is verifyToken only (no membership check visible). Conceptually a stats view like `/group/:id/record`.

### Admin (RequireAdmin; backend `/api/admin/*` needs privilege >= 5, writes on pool/banner/global-order >= 9)
- `/admin/gacha-pool`, `/new`, `/:id/edit` (`pages/Admin/GachaPool/*`): DataGrid of all gacha characters (star, rate, isPrincess flag), search/filter, per-star rate sums, delete; form shows live total-rate preview. API: GET/POST/PUT `/api/admin/gacha-pool`, DELETE `/api/admin/gacha-pool/:id`. Bot entry: `Admin.js:52` via `.後台管理`.
- `/admin/gacha-banner`, `/new`, `/:id/edit` (`pages/Admin/GachaBanner/*`): limited-time up banners (featured characters, rate boost %, custom cost, default disabled). API: GET/POST `/api/admin/gacha-banners`, GET/PUT/DELETE `/api/admin/gacha-banners/:id`, plus GET `/api/admin/gacha-pool` for the picker.
- `/admin/gacha-shop` (`Admin/GachaShop.jsx`): CRUD of god-stone shop items (price positive int, large image from pool). API: GET `/api/god-stone-shop`, POST `/api/admin/god-stone-shop/items`, PUT/DELETE `/api/admin/god-stone-shop/items/:id`, GET `/api/admin/gacha-pool`, GET `/api/characters/images`.
- `/admin/global-order` (`Admin/GlobalOrder.jsx`): CRUD of global custom commands. API: GET/POST/PUT `/api/admin/global-orders`, DELETE `/api/admin/global-orders/:orderKey`. Bot entry `Admin.js:43`.
- `/admin/messages` (`Admin/Messages.jsx`): live LINE event feed (last 200), filter by source (group/room/user), connection status. Not REST: socket.io namespace `/admin/messages`, event `newEvent` (server emits from `middleware/statistics.js:7`, auth `socketVerifyAdmin`).
- `/admin/coupons` (`Admin/Coupon/*`): coupon list with status, create/edit dialog, delete, stats drawer (claim list via the detail endpoint). API: GET/POST `/api/admin/coupons`, GET/PUT/DELETE `/api/admin/coupons/:id`.
- `/admin/worldboss` (`Admin/Worldboss.jsx`): boss definitions + seasons (draft/active), "open now". API: GET/POST `/api/admin/world-bosses`, PUT/DELETE `/api/admin/world-bosses/:id`, GET/POST `/api/admin/world-boss-seasons`, PUT/DELETE `/api/admin/world-boss-seasons/:id`, POST `/api/admin/world-boss-seasons/:id/open`.
- Entry for all: nav section "管理員" only, except the two bot links above. No admin UI exists for admin equipment (`/api/admin/*` equipment router has no v1 page) or user privilege.
- Overlap: pool, banner and shop all read `/api/admin/gacha-pool` (same character table); gacha-banner and gacha-shop are alternate ways to feature characters; global-order vs customer orders (above); `/admin/worldboss` vs `/worldboss`.

### Owner (RequireSponsorshipOwner; backend `router/Sponsorship.js` owner-only)
- `/owner/sponsorships` (`Owner/Sponsorship/index.jsx`): paged list of registered sponsorships, player search, button to new. `/new` (`New.jsx`, 700 lines): multi-step form (pick player or leave unbound, pick card, amount, confirm), idempotency-keyed submit that never regenerates the key after an unknown-outcome failure. `/:id` (`Detail.jsx`): record + bind to a player later (409 on already bound). `/players/:id` (`Player.jsx`): player's cumulative TWD and records.
- API: GET `/api/owner/sponsorships`, POST `/api/owner/sponsorships` (Idempotency-Key header), GET `/api/owner/sponsorships/:id`, POST `/api/owner/sponsorships/:id/bind`, GET `/api/owner/sponsorships/players?q=`, GET `/api/owner/sponsorships/players/:id/summary`, GET `/api/owner/sponsorships/cards`.
- Entry: nav section "站務" only; single person (owner env id), not an admin tier.
- Overlap: output feeds the 支持榜 tab on `/rankings` and its hide toggle (`/api/support-rankings/me`).

---

## Backend endpoints with no v1 page caller (candidates for cleanup, found while grepping)
`/api/market/:id*` and `POST /api/trades` (old 1:1 trade), `/api/guilds/:id/battle-config` (GET/PUT), `/api/janken/seasons`, `/janken/seasons/:id/top`, `/janken/me/today-reward`, `/api/race/recent-finished`, `/api/users/me/statistics`, `/api/titles/user/:userId` (titles system retired), `/api/achievements` list (page uses `/achievements/user/:id` + `/stats`).
