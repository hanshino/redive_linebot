# v1 LIFF functional spec: Achievements, Bag, Equipment

Sources: v1 frontend read via `git show d7a60a52:frontend/src/...`. Backend paths are relative to /home/hanshino/workspace/redive_linebot/app (cited as file:line). Current branch is feat/pudding-parlor. "UNVERIFIED" = not confirmed in code or runtime.

## 0. Cross-cutting facts (apply to all three pages)

- API base: every route is mounted at `/api` (server.js:54) behind a rate limiter: 1000 req / 15 min per IP, keyed on x-forwarded-for (server.js:20-30). Unknown API paths return 404 `{message:"invalid api url."}` (router/api.js:503).
- Auth is an HttpOnly same-origin cookie `redive_session` (middleware/validation.js:53-76). v1 axios instance: `withCredentials: true`, 10 s timeout (v1 services/api.js).
  - `verifyToken` failure responses: 401 `{message:"invalid token."}` (validation.js:193-195, no cookie or unknown session), 503 (Redis down, session may still be valid; keep cookie, allow retry), 403 `{message:"forbidden"}` for non-GET requests whose Origin is not allowed (CSRF check, validation.js:55-57).
  - v1 interceptor: 401 dispatches window event `auth:unauthorized` (LiffProvider then flips to logged-out); 403 dispatches `auth:forbidden` and does `window.location.href = "/"` unless the request sets `skipForbiddenRedirect`. So a POST with a bad Origin kicks the user to home in v1.
  - "logged in" in v1 = `GET /api/me` succeeded (router/api.js:61-70, returns `{userId, displayName, pictureUrl, ...adminData, canManageSponsorship}`). `useLiff()` exposes `{loggedIn, profile, login}`.
- Shared v1 gate pattern: not logged in shows an "請先登入再使用這個功能" alert with a 登入 button (AlertLogin); load failure shows an error alert with a 重試 button (LoadError) and must look different from an empty state; initial load shows skeletons.
- Rarity (achievements): numeric 0-3 with labels 0 普通, 1 稀有, 2 史詩, 3 傳說 (v1 theme/index.js:16-21 and 28-33). Unknown value falls back to 0.
- Express is v5 (package.json:28), so async handler rejections go to the default error handler (500 with an HTML body, not JSON) where the handler has no try/catch (see Bag).
- DB driver quirk: knex mysql2 without `decimalNumbers` (util/mysql.js:29 only sets supportBigNumbers), so `SUM()` results come back as **strings** ("123"). Always coerce with Number().

---

## 1. Achievements (成就)

### 1.1 Route and files
- Route: `/achievements` (v1 App.jsx:104, under MainLayout; LINE flex button links to LIFF `getLiffUri("full", "/achievements")`, templates/application/Achievement.js:71). Optional query `?userId=<LINE userId>`; if absent, uses `profile.userId` from `/api/me`. Document title "成就".
- v1 files: pages/Achievement/index.jsx, pages/Achievement/AchievementDetailSheet.jsx, pages/Achievement/constants.js (rarity lookup + CATEGORY_ICONS, also reused by Signin page's unlock toast), services/achievement.js. Nav label "成就系統" (NavDrawer.jsx:64).

### 1.2 What the user sees / can do
1. Header: avatar + displayName (only when `summary.profile` is non-null; null when the user has no row in table `user`), big "${unlocked} / ${total}", progress bar of `percentage`, "${percentage}% 完成".
2. Category tabs (scrollable): "全部" plus one tab per `summary.categories[]` (label = `name`, icon from v1 CATEGORY_ICONS by category `key`: chat, gacha, janken, world_boss, social, subscribe, signin, race, market). Selecting a tab filters the grid to that category. A category with zero eligible achievements still gets a tab and shows an empty grid (backend returns every category, see 1.3).
3. Grid of achievement cards (2/3/4 columns by breakpoint), flattened across categories in category order then `order`. Each card:
   - Icon: a per-achievement-key icon map in v1 (25 keys) falling back to category icon, then a lock. Hidden+locked shows a "?" icon. (Backend also sends a DB `icon` emoji field that v1 ignored.)
   - Name ("???" when hidden and locked), max 2 lines.
   - Status: unlocked -> "已解鎖" chip in rarity color; hidden+locked -> "隱藏成就" text; otherwise a progress bar and "${currentValue}/${target_value}" (progress clamped to 100, 0 if target <= 0).
   - Footer "${unlock_rate.toFixed(1)}% 已解鎖" if a stats row exists for the achievement and it is not hidden-locked.
   - Small note marker corner icon when `description` is present (only unlocked rows carry it).
   - Rarity colors the border/glow/status when unlocked.
4. Tap card opens a bottom-sheet detail (swipeable drawer, close button):
   - Rarity chip, "已解鎖" / "隱藏成就" / "未解鎖", name ("???" when hidden-locked).
   - Unlock-condition block ("解鎖條件" + `description`) when not hidden and description exists. Otherwise a sealed placeholder: hidden -> "這個成就尚未公開，解鎖後會顯示名稱與條件。"; locked non-hidden -> "達成後才會公開解鎖條件。".
   - If locked, not hidden, target > 0: "目前進度 current / target" + bar.
   - Meta rows (each only if present): 解鎖時間 (`unlockedAt` formatted zh-TW date + time), 獎勵 ("${reward_stones} 女神石" if > 0), 全服解鎖率 ("${rate}% 的人已解鎖", hidden-locked excluded).
5. States: loading skeleton; no userId and not logged in -> login alert; fetch error -> "無法載入成就資料，請檢查網路後再試一次。" with retry (re-runs both calls); `summary` null -> renders nothing.
6. There is NO claim/redeem action: rewards are granted automatically at unlock (1.5).

### 1.3 API calls (both fired in parallel via Promise.all; any failure fails the whole page)

**A. `GET /api/achievements/user/:userId`**
- Route: router/api.js:430 -> controller/application/AchievementController.js:61-69 -> service/AchievementEngine.js:504-570 (`getUserSummary`).
- **Auth: NONE.** The achievement routes (api.js:428-432) have no `verifyToken`. Any caller can read any userId's summary. 401/403 are never returned here. Unknown userId returns 200 with zeroed progress and `profile: null`.
- Params: path `userId` (no format validation).
- Errors: 500 `{message: err.message}` (controller:66-67).
- Response (AchievementEngine.js:559-569):
  - `total` = count of *eligible* achievements (isEligible, AchievementEngine.js:33-50: hides rows whose `condition.availableFrom` is in the future, and applies include/exclude user lists).
  - `unlocked` = `unlocked.length` of ALL the user's unlock rows, NOT filtered by eligibility, so `unlocked` can theoretically exceed `total`/ `percentage` >100 (edge case, not guarded in v1; v1 passes percentage straight to the bar).
  - `percentage` = round(unlocked/total*100), 0 when total = 0.
  - `categories` = **every** category from `achievement_categories` ordered by `order` (AchievementCategory.js:17-19, AchievementEngine.js:533-552), each: category row spread (`id, key, name, icon, order, created_at, updated_at`) + `total`, `unlocked`, `achievements[]`.
  - Each achievement is passed through `toPublic` (service/achievementPublicView.js:57-65) allowlist: `id, key, name, icon, type, rarity, target_value, reward_stones, order, category_key, category_name, category_icon` + derived `isUnlocked, currentValue, unlockedAt` (+ `description` ONLY when unlocked, AchievementEngine.js:548). `condition`, `notify_*`, `category_id`, timestamps never leave the server.
  - `recentUnlocks` (up to 3, with description) and `nearCompletion` (up to 2): exist in the payload, **unused by v1 page** (they feed the LINE flex card).
  - `profile` = `{displayName, pictureUrl}` from table `user` by platform_id, or null (AchievementEngine.js:565-568).
  - Hidden-locked rows still carry real `name`, `target_value`, `reward_stones`, `rarity`, `currentValue`: v1 masks them client-side ("???"). The new UI must do the same masking (the backend does not).
  - `unlockedAt` is an ISO timestamp string (from `user_achievements.unlocked_at`) or null. `currentValue` is the progress row value or 0 (for unlocked rows progress is deleted at unlock, AchievementEngine.js:409, so `currentValue` is 0 for unlocked ones; v1 does not read it when unlocked).
  - `type` enum: `milestone | challenge | hidden | social` (migration 20260416072628:11-13). Only `hidden` has client behaviour.

**B. `GET /api/achievements/stats`**
- Route: api.js:431 -> controller:71-78 -> AchievementModel.getStats (model/application/Achievement.js:58-78). **Auth: NONE.** Errors: 500 `{message}`.
- Response: array with one row **only for achievements that have >= 1 unlock** (others absent; treat missing = no rate shown): `{achievement_id, unlock_count, total_users, unlock_rate}`. `unlock_rate` is a float percent 0-100 (v1 does `.toFixed(1)`); `total_users` = distinct users in progress UNION unlocks. Join with achievement by `achievement.id === achievement_id`. Counts come back as numbers (knex count under mysql2); UNVERIFIED for very large values.

### 1.4 TypeScript interfaces

```ts
type AchievementType = "milestone" | "challenge" | "hidden" | "social";
type Rarity = 0 | 1 | 2 | 3; // 普通 稀有 史詩 傳說

interface Achievement {
  id: number;
  key: string;
  name: string;
  icon: string;            // emoji from DB; v1 ignored it
  type: AchievementType;
  rarity: Rarity;
  target_value: number;
  reward_stones: number;
  order: number;
  category_key: string;
  category_name: string;
  category_icon: string;
  isUnlocked: boolean;
  currentValue: number;
  unlockedAt: string | null; // ISO
  description?: string;      // present ONLY when isUnlocked
}

interface AchievementCategory {
  id: number;
  key: string;               // chat|gacha|janken|world_boss|social|subscribe|race|market|signin ... data-driven
  name: string;
  icon: string;              // emoji
  order: number;
  total: number;
  unlocked: number;
  achievements: Achievement[];
}

interface AchievementSummary {
  total: number;
  unlocked: number;
  percentage: number;        // integer
  categories: AchievementCategory[];
  profile: { displayName: string; pictureUrl: string } | null;
  // recentUnlocks / nearCompletion also sent, unused by v1
}

interface AchievementStat {
  achievement_id: number;
  unlock_count: number;
  total_users: number;
  unlock_rate: number;       // 0-100 float
}
```

### 1.5 Mutations / side effects
None from this page. Backend rule for context: on unlock, if `reward_stones > 0`, a row `{itemId: 999, itemAmount: reward_stones, note: "成就獎勵"}` is inserted into `inventory` (AchievementEngine.js:412-419; 999 = 女神石, line 255). Unlocking is driven by game events (evaluate()), never by the LIFF page.

### 1.6 Surprising / dead / rules
- **No auth on /api/achievements/user/:userId and /stats**; the `?userId=` query param in v1 therefore lets anyone view anyone's page. Decide deliberately whether the rebuild keeps "view another user's achievements" (backend would permit it).
- Dead/unused endpoints v1 did not call from this page: `GET /api/achievements` (api.js:428, public list, no auth), `GET /api/achievements/rankings` (api.js:429; used by v1 Rankings page, 60 min Redis cache, top 10 `{user_id, cnt, displayName}`), `GET /api/titles/user/:userId` (api.js:432; the title system was abolished per project memory; v1 does not call it).
- Locked, non-hidden achievements do NOT get `description` from the API (only unlocked do, AchievementEngine.js:548 and achievementPublicView.js:57-65 `includeDescription`). So the UI cannot show unlock conditions for locked ones, except by showing `currentValue/target_value`. The v1 sheet is written so that if the backend later sends description for locked rows it shows automatically.
- v1 icon map keyed by achievement `key` is hard-coded (25 keys, e.g. chat_100, gacha_first, janken_streak_5, subscribe_12, legacy_pioneer); signin/race/market/etc. fall back to category icon on purpose. DB `icon` (emoji) exists on both achievement and category and could replace the whole map. UNVERIFIED that every row has a sensible emoji (seed data shows emoji for categories, migration 20260416074756:5-9).
- Category set is data-driven (rows in `achievement_categories`): seeded chat, gacha, janken, world_boss, social (20260416074756:5-9), subscribe (20260416132316:6), race, market (20260828175811:7-8). A `signin` category is referenced by tests and v1 CATEGORY_ICONS but I did not find its creating migration (UNVERIFIED).
- Ineligible (not-yet-released) achievements are removed from `categories[].achievements` and `total` for that user, so the UI never needs to know about `availableFrom`.

---

## 2. Bag (背包 / 轉蛋包包)

### 2.1 Route and files
- Route: `/bag` (v1 App.jsx:75, "Inventory" group). Title "轉蛋包包". File: pages/Bag/index.jsx (single file; uses axios-hooks directly, no service module).

### 2.2 What the user sees / can do
- Gate: not logged in -> login alert (requests are `manual` until logged in).
- Collection banner: title "轉蛋包包", chip "${obtained} / ${total} 已收集", chip "${total} 女神石" (toLocaleString; hidden if the god-stone call failed or is non-numeric; a failure must NOT show 0 and must not block the list), progress bar with percent (round(obtained/total*100), 0 if total = 0).
  - obtained = owned characters (inventory minus itemId 999); total = owned + unowned characters (computed client-side: owned + pool characters not owned).
- Section "角色列表" with a segmented toggle: "已取得 (n)" / "未取得 (n)" (default "已取得"; exclusive, cannot deselect).
- Under "已取得" and only when the owned list is non-empty: two links, "掛賣角色" -> `/trade/sell` and "前往交易所" -> `/trade/market` (sell page does not preselect a character).
- Grid (3/4/6 columns): per character, square head image (`headImage`), name (single line, ellipsis). Owned: full image + check mark. Unowned: dimmed image (50%) + lock overlay; name keeps full contrast.
- Empty states: owned tab empty -> "尚未取得任何角色"; unowned tab empty -> "已收集全部角色！".
- Loading: skeleton (banner + toggle + 6 tiles). Error: if (inventory failed and no data) or (pool failed and no data) -> "背包載入失敗，請檢查網路後再試一次。" with retry that refetches both items and pool. Failure must look different from "0 owned".
- No per-character amount/duplicate count is shown (v1 ignores `amount`); no sorting/search; no rarity.

### 2.3 API calls

**A. `GET /api/inventory`**
- router/Inventory/index.js:7 -> handler/Inventory/index.js:9-14 -> model/application/Inventory.js:18-29 (`getAllUserOwn`). **Auth: verifyToken** (401 / 403 / 503 as in section 0). Uses `req.profile.userId`; no params.
- Handler has **no try/catch**: DB failure -> Express 5 default 500 (HTML body, not JSON).
- Response: array of `{itemId, amount, name, headImage}`, grouped by itemId over `inventory` INNER JOIN `gacha_pool`. `amount` is `SUM(itemAmount)` -> **string**. The array **includes itemId 999 (女神石)** with `amount` = stone balance (v1 filters it out with `itemId !== 999`). Owned character rows exist as long as an inventory row exists; characters are removed by deleting rows (Inventory.js:90, used by market sell), so presence = owned. A character whose summed amount is 0 is not filtered by the query (UNVERIFIED whether that occurs in practice).
- Note: 999 only shows up in the join if it has a `gacha_pool` row; v1's explicit filter is the safe approach. UNVERIFIED that a gacha_pool row with ID 999 exists in prod.

**B. `GET /api/inventory/pool`**
- router/Inventory/index.js:10 -> handler/Inventory/index.js:16-25 -> model/princess/gacha/index.js:79-84 (`getPrincessCharacter`: `WHERE Is_Princess = 1`). **Auth: NONE** (public). No params.
- Response: array `{itemId: number, headImage: string, name: string}` (mapped from `ID, HeadImage_Url, Name`). This is the full set of collectable princess characters; 999 is not expected in it (v1 still filters it defensively).

**C. `GET /api/inventory/total-god-stone`**
- router/Inventory/index.js:12 -> handler/Inventory/index.js:27-32 -> Inventory.js:68-70 (`getUserMoney` = SUM for itemId 999; null normalized to 0 at Inventory.js:60-65). **Auth: verifyToken.**
- Response: `{ total }` where `total` can be a **string** ("1234") or number 0. Coerce with Number() and treat non-finite as unknown (v1 does this). No try/catch -> 500 HTML on DB failure. Also used by Race Bet page (v1).

### 2.4 TypeScript interfaces
```ts
interface InventoryRow {
  itemId: number;
  amount: string;        // SUM() -> string; includes itemId 999 = 女神石 row
  name: string;
  headImage: string;
}
interface PoolCharacter {
  itemId: number;
  headImage: string;
  name: string;
}
interface GodStoneTotal { total: number | string }
```
Derived (client): `owned = inventory.filter(i => i.itemId !== 999)`; `unowned = pool.filter(p => p.itemId !== 999 && !ownedIds.has(p.itemId))`.

### 2.5 Mutations
None. The page is read-only; the two buttons are navigation only. No spending of stones, no confirmations.

### 2.6 Surprising / rules
- The same `/api/inventory` also feeds Trade pages (Sell, Market, Buy) and `/api/inventory/pool` feeds Trade Buy; the Bag-specific parts are only the banner and the toggle.
- 999 in the inventory is the currency item, shared with the achievement reward and gacha spend flows (inventory is a signed ledger for 999: negative `itemAmount` rows are spends, e.g. GachaService.js:240, RaceService.js:105, SigninService.js:152). The balance is only ever read here.
- Bag/page title is "轉蛋包包" (gacha bag), not a generic item bag: only gacha characters + stone exist in it.
- Collection ratio is computed on the client from two separate calls; `GachaModel.getPrincessCharacterCount` (cached 60 s) is a different server-side path used by LINE/chat-level flows, not by this page.

---

## 3. Equipment (裝備 / 裝備管理)

### 3.1 Route and files
- Route: `/equipment` (v1 App.jsx:76). Title "裝備管理". File: pages/Equipment/index.jsx (axios-hooks, no service module). Reached from Home FeatureGrid "裝備管理" and NavDrawer (NavDrawer.jsx:76).

### 3.2 What the user sees / can do
- Gate: login alert if not logged in. Requests fire once after login: `/me` and `/available` in parallel.
- Loading: full-page spinner until `/me` data arrives (later refreshes after equip/unequip do not re-show it). `/me` error with no data -> "裝備資料載入失敗，請檢查網路後再試一次。" with retry (refetches both). Must not render as "all slots empty".
- Three fixed slot cards: 武器 weapon, 防具 armor, 飾品 accessory. Empty slot: "點擊選擇裝備". Filled slot: image, name, rarity chip (common 普通 / rare 稀有 / epic 史詩 / legendary 傳說, mapped onto the same 0-3 theme palette), and attribute summary "攻擊力 +x% / 暴擊率 ..." (zero-valued attributes hidden). Tap a slot to open the equip dialog.
- "裝備加成總覽" card below the slots: only shown if any bonus is non-zero; lists each non-zero total bonus (label + formatted value).
- Equip dialog (for the tapped slot):
  - Title: slot icon + slot label; subtitle "目前裝備：<name>" if any.
  - If something is equipped: "卸下目前裝備" button (unequip).
  - List of owned, currently-unequipped items for that slot (client filter of `/available` by `item.slot`): image, name, rarity chip, attribute summary; row action "裝備"; the currently equipped item (matched by id) cannot occur in this list in practice (available contains only unequipped rows) but v1 renders a "裝備中" selected state if ids match.
  - Empty list -> "沒有可用的裝備". If `/available` failed (and no data) -> inline "裝備清單載入失敗，請檢查網路後再試一次。" with retry.
  - Buttons disabled while an equip/unequip request is in flight. "關閉" closes.
- Feedback via snackbar: success "裝備成功！" / "已卸下裝備"; failure shows `response.data.message` (Chinese backend text) or fallback "裝備失敗，請稍後再試一次。" / "卸下失敗，請稍後再試一次。". After success: close dialog, refetch `/me` and `/available`.
- Attribute labels/format in v1: atk_percent 攻擊力 "+v%", crit_rate 暴擊率 "+v%", cost_reduction 體力消耗 "-v", exp_bonus 經驗值 "+v", gold_bonus 金幣 "+v". **See 3.6: the "%" formatting for atk_percent is wrong.**

### 3.3 API calls (all under `router.use("/game", verifyToken, PlayerEquipmentRouter)`, router/api.js:59, so the full paths are `/api/game/equipment/...`; routes at router/Equipment/index.js:12-15; handlers at handler/Equipment/player.js)

All four require **verifyToken** (401 `{message:"invalid token."}`, 503, and for POSTs 403 on bad Origin).

**A. `GET /api/game/equipment/me`** (player.js:13-22)
- Response `{ equipped, bonuses }`:
  - `equipped`: `{ weapon, armor, accessory }`, each `null` or `{ id, name, rarity, image_url, attributes }` (EquipmentService.js:30-51). `id` is the **equipment definition id** (`row.equipment_id`), not the player_equipment row id. `rarity` is the English enum `common|rare|epic|legendary` (migration 20260227090000:12). `image_url` may be null. `attributes` is an object with any subset of `atk_percent, crit_rate, cost_reduction, exp_bonus, gold_bonus` (JSON column; handler also JSON.parses if a string).
  - `bonuses`: summed over the 3 equipped items, always all 5 keys, defaulting to 0 (EquipmentService.js:107-131).
  - Result is cached in Redis key `playerEquipment:<userId>` for 1 h (EquipmentService.js:30-33, 49); the cache is deleted on equip/unequip (lines 67, 79).
- Errors: 500 `{message: e.message}`.

**B. `GET /api/game/equipment/available`** (player.js:3-11, EquipmentService.js:85-87, model/application/PlayerEquipment.js:42-47)
- Response: array of the player's **unequipped** owned items across all slots (client filters by slot). Row = `player_equipment.*` columns (`id` = player_equipment row id, `user_id`, `equipment_id`, `slot`, `is_equipped`, `created_at`, `updated_at`) + `name, rarity, attributes, image_url, job_id, description` + `slot` (aliased from the equipment table, listed last so it should win over player_equipment.slot; runtime override UNVERIFIED but v1 relied on it).
- **ID gotcha**: in this list `id` is the player_equipment row id and `equipment_id` is the definition id; the equip call needs `equipment_id`. v1 used `item.equipment_id || item.id`. The new UI should use `equipment_id` only. In `/me`'s `equipped`, `id` IS the definition id.
- Errors: 500 `{message}`.

**C. `POST /api/game/equipment/equip`** body `{ equipment_id: number }` (player.js:24-34, EquipmentService.js:56-70)
- Success 200: `{ slot, equipment }` where `equipment` is the full equipment definition row (v1 ignores it).
- Errors are all **400** `{message}` (player.js:31-32), including unexpected failures. Known messages: "裝備不存在" (unknown id), "無效的裝備欄位", "背包中找不到該裝備" (PlayerEquipment.js:29-31, the user does not own that item or it is already equipped). Missing/undefined `equipment_id` likely yields a knex "Undefined binding(s)" message (UNVERIFIED).
- Side effects: the slot is derived from the equipment's own `slot` (client does not send it). Any item currently in that slot is unequipped first (EquipmentService.js:64), then the new one is equipped (line 66). **Not atomic**: if step 2 throws ("背包中找不到該裝備"), step 1 has already happened, so the slot is left empty and the old item returns to the bag. The UI should refetch `/me` and `/available` after an equip *error* too (v1 only refetches on success).
- Ownership is enforced by `equipItem` (WHERE user_id, equipment_id, is_equipped = false), so only unequipped owned items can be equipped.

**D. `POST /api/game/equipment/unequip`** body `{ slot: "weapon"|"armor"|"accessory" }` (player.js:36-45, EquipmentService.js:75-80)
- Success 200 `{}`. Unequipping an already-empty slot is also 200 (no-op). Invalid slot -> 400 `{message:"無效的裝備欄位"}`; other failures also 400.

Admin CRUD (`/api/admin/equipment`, router/Equipment/index.js:6-10) exists but v1 has **no admin UI for it** (searched v1 frontend: no references).

### 3.4 TypeScript interfaces
```ts
type Slot = "weapon" | "armor" | "accessory";
type EquipRarity = "common" | "rare" | "epic" | "legendary"; // map to Rarity 0..3

interface EquipAttributes {
  atk_percent?: number;     // FRACTION, 0.25 = +25% (see 3.6)
  crit_rate?: number;       // no backend consumer found
  cost_reduction?: number;  // flat stamina points subtracted from attack cost, min cost 1
  exp_bonus?: number;       // flat EXP added per hit
  gold_bonus?: number;      // no backend consumer found
}

interface EquippedItem {
  id: number;               // equipment definition id
  name: string;
  rarity: EquipRarity;
  image_url: string | null;
  attributes: EquipAttributes;
}

interface EquipmentMe {
  equipped: Record<Slot, EquippedItem | null>;
  bonuses: Required<EquipAttributes>; // all five keys, 0 default
}

interface AvailableEquipment {
  id: number;               // player_equipment row id (do NOT send to equip)
  equipment_id: number;     // send this
  slot: Slot;
  name: string;
  rarity: EquipRarity;
  image_url: string | null;
  attributes: EquipAttributes | string; // string only if driver returns unparsed JSON; parse defensively
  description: string | null;
  job_id: number | null;
}

interface EquipRequest { equipment_id: number }
interface UnequipRequest { slot: Slot }
interface EquipResponse { slot: Slot; equipment: unknown }
interface ApiError { message: string }
```

### 3.5 Mutations and confirmations
- equip / unequip only change which owned item sits in a slot. Reversible, free, no 女神石 or other currency, no cooldown, no limit (none found in code). No confirmation dialog in v1; selecting a row equips immediately. There is no destroy/sell/upgrade action.
- Effects flow into the world boss attack calculation (below), so changing gear alters damage/cost/EXP for subsequent attacks, including the auto-attack cron.

### 3.6 Surprising / dead / rules
- **No way for a player to obtain equipment exists in the code**: `EquipmentService.addToInventory` (EquipmentService.js:92-101) has no callers outside its own file (grep over app/src, bin, seeds), and the admin router only edits equipment *definitions* (no grant endpoint), and I found no LINE command or drop path. So the `player_equipment` table only gets rows via manual DB insertion. Prod data is UNVERIFIED (I did not query it). Expect "all slots empty / 沒有可用的裝備" for almost everyone; confirm with the owner whether this page should be rebuilt at all. Note `addToInventory` also inserts slot "weapon" regardless of the item's real slot (PlayerEquipment.js:49-56), harmless because equip rewrites slot.
- **Unit bug in v1**: backend uses `atk_percent` as a fraction: damage = floor(base * (1 + atkPercent)) (service/WorldBossAttackService.js:51-56; tests use 0.25 / 0.5, service/__tests__/WorldBossAttackService.test.js:211,240). v1 formats it as `+${value}%` which would show 0.25 as "+0.25%". The same applies to `crit_rate` if it were used. Correct display is `value * 100` percent for atk_percent. crit_rate semantic is UNVERIFIED (not consumed anywhere).
- Which attributes actually do something (consumers: WorldBossAttackService.js:46-61 `attackInput`, :71-79 `resolveCosts`; also AutoPreferenceController.js:208, bin/AutoWorldBossAttack.js:137): `atk_percent` (damage multiplier), `cost_reduction` (flat reduction of attack cost, floor 1; base standard cost = 10, STANDARD_ATTACK_BASE_COST line 22), `exp_bonus` (flat EXP added to PER_HIT_EXP). `crit_rate` and `gold_bonus` are stored/summed/displayed but **no code consumes them**. Negative or NaN bonuses are clamped to 0 by `nonNegativeFinite`.
- Equipped state cache: `/me` is Redis-cached for 1 h per user. Admin edits to an equipment definition do `redis.del("equipment:<id>")` (EquipmentService.js:15,20), a different key that is never set, so an already-cached `equipped` payload keeps the old name/attributes for up to 1 h (stale after admin edit). Equip/unequip invalidate correctly.
- Rarity is an English enum here but numeric 0-3 for achievements; v1 maps common/rare/epic/legendary -> 0..3 for color/label and shows only the Chinese label.
- `job_id` exists on equipment but the player endpoints do NOT filter or enforce by job (the job-filter model method `findAvailableForJob` has no player-facing caller).
- Slot/equip uniqueness is (user_id, equipment_id) (migration 20260227103545:15-17); a user holds at most one copy of each equipment definition.
- World Boss is slated for a "v2" rewrite per project memory; whether equipment bonuses survive that is UNVERIFIED (current consumers are in the live WorldBossAttackService at this branch).
