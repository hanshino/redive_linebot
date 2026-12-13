# v1 LIFF pages functional spec: signin / prestige / xp-history

Scope: v1 frontend read from `git show d7a60a52:frontend/src/...`. Backend root = `/home/hanshino/workspace/redive_linebot/app`; all backend paths below are relative to it. "v1:" paths are relative to `frontend/src` at commit d7a60a52.
Line numbers are from the current working tree (branch feat/pudding-parlor; app/ untouched by the rewrite).

## 0. Cross-cutting facts (apply to all three pages)

### Routing / shell
- All three were children of `<Route element={<MainLayout/>}>` in v1:App.jsx:60-118 (prestige :105, xp-history :106, xp-history/about :107, signin :118). No route guard component; each page itself renders `<AlertLogin/>` when `!loggedIn`.
- Bot deep-links (must keep these paths alive): `getLiffUri("full","/signin")` (src/controller/application/ChatLevelController.js:69,239), `"/xp-history"` (ChatLevelController.js:68,252,520; src/controller/application/WeatherController.js:6), `"/prestige"` (src/app.js:228 "#轉生"; ChatLevelController.js:471,521).
- **Dead query param**: ChatLevelController.js:472 builds `/prestige?view=summary` for the 「#轉生狀態」 card. v1 Prestige/XpHistory/Signin never read any query string (git grep for useSearchParams/location.search/view= in those three dirs = no hits). So `?view=summary` was ignored in v1. Decide whether v2 should honor it (UNVERIFIED what "summary" was intended to show).
- v1 nav: BottomNav 簽到 -> /signin; NavDrawer 簽到月曆 /signin, 轉生之路 /prestige, 經驗歷程 /xp-history (v1:components/NavDrawer.jsx:63-66). Home/TodayCard.jsx:55 also calls GET /api/me/signins (same endpoint as the signin page; reads today/entries/streak/balance). Rankings/PrestigeRankList reuses Prestige/StarGlyphs, blessingIcons, buildIcons, constants (not part of this spec).

### Auth (all endpoints in this spec)
- Every endpoint is `verifyToken` (src/router/api.js:140,141,74,85,113,137,138,357,458-461). Implementation src/middleware/validation.js:53-76: HttpOnly cookie `redive_session` (no Authorization header; AuthSessionService.js:5-6,72-74). Redis-backed session, 30-day absolute TTL (AuthSessionService.js:6).
- Responses: 401 `{message:"invalid token."}` (validation.js:193-195); 403 `{message:"forbidden"}` (validation.js:197-199) which for **non-GET** is also what you get on a bad/missing Origin header (CSRF check, validation.js:54-57; SAFE_METHODS = GET/HEAD/OPTIONS, AuthSessionService.js:12); 503 `{message:"session store unavailable."}` when Redis is down (validation.js:63-70, 201-203). v2 must send cookies (`withCredentials`) and POST from the allowed origin.
- v1 axios wrapper (v1:services/api.js): timeout 10s, withCredentials; 401 => dispatch window event `auth:unauthorized` (LiffProvider clears login state); 403 => dispatch `auth:forbidden` AND `window.location.href="/"` (unless request config `skipForbiddenRedirect`). So a 403 on a mutation (bad Origin) bounced the user home in v1; none of the three pages opted out.
- `loggedIn` = backend session exists (v1:context/LiffProvider.jsx: probe GET /api/me; on 401 does one LIFF idToken exchange POST /api/auth/session). `profile` = `/api/me` payload = `{userId, displayName, pictureUrl, ...adminData, canManageSponsorship}` (src/router/api.js:61-70). Only Prestige uses `profile` (avatar + name).
- Business-error bodies are NOT uniform: signin/prestige/weather return `{code, message}`; xp-* routes return `{error:"..."}`; any unexpected exception returns 500 `{error:"internal_error"}` (signin/xp) or `{code:"UNKNOWN", message:"系統暫時無法處理，請稍後再試"}` (prestige, PrestigeController.js:31-42).

### Time convention
- Backend "day" is Asia/Taipei (UTC+8): `todayUtc8()` src/util/date.js:7. DB connection pinned to +08:00 (src/util/mysql.js:21-37). v1 re-implemented this in Intl.DateTimeFormat("Asia/Taipei") (v1:pages/XpHistory/dateTpe.js). v2 should do the same (never use browser-local date for "today"). Calendar/date fields are plain `YYYY-MM-DD` strings; datetime fields (`ts`, `startedAt`, etc.) are JSON-serialized JS Dates = ISO-8601 UTC strings (inferred from mysql2 + res.json; the `ts` ISO shape is INFERRED, not asserted anywhere in backend code).

---

## 1. Signin  (簽到月曆 + 補簽)

### 1.1 Route / files
- Route: `/signin` (v1:App.jsx:118). File: `v1:pages/Signin/index.jsx` (single file, ~560 lines). Shared dep: `v1:pages/Achievement/constants.js` (`getRarity(theme, rarity)`, `CATEGORY_ICONS`) for the unlock toast; `components/{AlertLogin,LoadError,HintSnackBar}`, `hooks/useHintBar`.
- document.title = "每日簽到".

### 1.2 What the user sees / can do
1. Hero header: "{N} 月簽到" (N = Number(month.slice(5,7))). If **today not signed** (no entry with date == data.today): hint text 「今天還沒簽到，在 LINE 輸入「#抽」即可簽到。」 **There is NO sign-in button on the page**; the only way to sign in is the daily draw command (see 1.6). If `stats.fullMonth`: 「本月全勤」 chip.
2. Four stat tiles: 連續簽到 (stats.streak 天), 累計簽到 (stats.total 天), 本月簽到 (monthCount / daysInMonth), 女神石 (godStoneBalance).
3. Month calendar card for the **current month only** (header = data.month, e.g. "2026-12"; caption 「補簽一次 {makeupCost} 女神石」). 7-column grid, weekday header 日一二三四五六 (Sunday first), leading blanks = weekday index of the 1st computed in Asia/Taipei. One cell per day 1..daysInMonth with status derived client-side:
   - entry exists with source=="makeup" -> `makeup` (補簽)
   - entry exists, other source (i.e. "normal") -> `signed`
   - no entry & date == today -> `today`
   - no entry & date < today -> `missed` (可補簽) -- **the only interactive cell**
   - no entry & date > today -> `future`
   Cells have aria-labels ("{月日 週}，{狀態}"; missed cells append 「點擊補簽」).
   Legend row (已簽到/補簽/可補簽/今天/未到) and a determinate progress bar (monthCount/daysInMonth).
4. If `balance < makeupCost`: info alert 「女神石餘額 X，補簽一次需要 Y，目前還無法補簽。」 (missed cells are still clickable; the dialog shows the shortfall and disables confirm).
5. Click a missed cell -> **confirm dialog** 「補簽 {M月D日 週X}？」: rows 花費 {cost} 女神石, 補簽後餘額 {max(balance-cost,0)} (red if unaffordable); body text 「不會補發當天的每日轉蛋。」; warning 「女神石不足，無法補簽。」 when unaffordable; inline error alert from a failed submit; buttons 取消 / 確定補簽 (disabled while submitting or unaffordable; cancel blocked while submitting).
6. After success: dialog closes, calendar replaced by the POST response (no re-GET). If `unlocked.length>0`: bottom toast 「補簽成功，解鎖 N 項成就！」 (or 「補簽成功，還解鎖了新成就！」 for 1) listing each achievement (icon emoji || category icon, name, rarity label, +reward_stones chip if >0); auto-hide = min(4500 + 1800*count, 10000) ms. Else plain success hint 「已補簽 {date label}」.
7. States: first load = skeletons (4 tiles + calendar block); load failure = LoadError 「載入簽到資料失敗，請檢查網路後再試一次。」 with retry (refetch keeps existing calendar on screen); not logged in = AlertLogin only (hero still rendered, no data).

### 1.3 API calls

#### GET /api/me/signins
- Auth: verifyToken. No params.
- Backend: route src/router/api.js:140 -> SigninController.apiGetCalendar (src/controller/application/SigninController.js:15-23) -> SigninService.getCalendar (src/service/SigninService.js:208-240). Errors: 401/403/503 per section 0; 500 `{error:"internal_error"}`.
- Response 200 (verified, SigninService.js:222-239):
```json
{ "month":"2026-12", "today":"2026-12-13", "daysInMonth":31, "makeupCost":20000, "godStoneBalance":123456,
  "entries":[{"date":"2026-12-01","source":"normal","costStones":0},{"date":"2026-12-05","source":"makeup","costStones":20000}],
  "stats":{"streak":3,"total":41,"monthCount":9,"fullMonth":false} }
```
  - `entries` = only the current month, ordered by date ASC (SigninService.js:213-218). `source` is `"normal"|"makeup"` (written at SigninService.js:93,145; DB enum not independently checked, treat as string).
  - `stats.streak` counts across month boundaries: from today if signed else from yesterday, else 0 (computeStreak :46-62). makeup rows count the same as normal. `stats.total` = all-time ledger rows (not just this month). `fullMonth` = monthCount >= daysInMonth (:200).
  - `godStoneBalance` = SUM(inventory.itemAmount WHERE itemId=999 AND userId) (src/model/princess/gacha/index.js:115-121), coerced to Number, 0 if none.
  - There is no way to request another month: the endpoint takes no params and always returns the current UTC+8 month.

#### POST /api/me/signins/makeup
- Auth: verifyToken + same-origin check (non-GET). Body: `{ "date": "YYYY-MM-DD" }` (SigninController.js:29).
- Route api.js:141 -> SigninController.apiMakeup (:26-50) -> SigninService.makeup (:113-172).
- Success 200 (verified :37-45): the full calendar payload (same shape as GET) **plus** siblings:
```json
{ ...calendarPayload, "ok":true, "created":{"date":"2026-12-05","cost":20000},
  "unlocked":[{"id":12,"key":"signin_xxx","name":"...","icon":"🏆","rarity":1,"reward_stones":500,"category_key":"signin"}] }
```
  `unlocked` is an allowlist projection (src/service/achievementPublicView.js:47-55 UNLOCK_NOTICE_FIELDS: id,key,name,icon,rarity,reward_stones,category_key; applied at :78 and SigninService.js:171). Always an array (possibly empty). `rarity` is numeric (v1 indexes `theme.palette.rarity[rarity]`, fallback index 0; v1 theme comment says indices 0..3) -- exact value set UNVERIFIED in backend (achievements.rarity column not inspected). Types of id/rarity/reward_stones (number vs numeric string) UNVERIFIED; v1 coerces reward with Number().
- Error responses (controller table SigninController.js:6-12; handler :32-35) all shaped `{code, message}`:
  | HTTP | code | when (SigninService.js) |
  |---|---|---|
  | 400 | INVALID_DATE | not a string matching ^\d{4}-\d{2}-\d{2}$ or not a real date (:30-36,114) |
  | 400 | NOT_CURRENT_MONTH | date's YYYY-MM != today's (UTC+8) month (:117) |
  | 400 | DATE_NOT_PAST | date >= today, i.e. today or future (:119) |
  | 409 | ALREADY_SIGNED | a ledger row exists for that date, checked inside txn BEFORE the balance check (:135-136), or unique-key collision (:157) |
  | 400 | INSUFFICIENT_STONES | balance < 20000 (:138). NOTE the service also computes `balance`/`cost` (:160) but the controller **drops them**: the HTTP body only has code+message, so the UI must use the balance it already holds |
  | 500 | -- | `{error:"internal_error"}` (no code) |
  Controller fallback for unknown code: 400 `{code, message:"補簽失敗"}`.
  v1 client messages (v1 ERROR_MSG): INVALID_DATE 「日期格式不正確。」, NOT_CURRENT_MONTH 「只能補簽本月的日期。」, DATE_NOT_PAST 「只能補簽已經過去的日期。」, INSUFFICIENT_STONES 「女神石不足，無法補簽。」, ALREADY_SIGNED 「這天已經簽到了，已為你重新整理。」; otherwise server `message` or 「補簽失敗，請稍後再試。」. v1 behavior on ALREADY_SIGNED: close dialog, clear unlock toast, warning hint, refetch GET. Other errors: keep dialog open, show message in the dialog.

### 1.4 Mutation: 補簽 (spends 女神石)
- Cost: **20,000 女神石 flat per make-up day** (`MAKEUP_COST = 20000`, SigninService.js:11), returned to client as `makeupCost` so do not hardcode.
- Atomicity (SigninService.js:121-155): one DB txn: `SELECT ... FOR UPDATE` on user's inventory rows for itemId 999 (per-user lock, serialises concurrent makeups) -> sum balance -> existing-day check -> balance check -> INSERT signin_ledger(source="makeup", cost_stones=20000) -> INSERT inventory(itemId=999, itemAmount=-20000, note="signin_makeup:{date}"). Unique(user_id, signin_date) guarantees no double-charge. Achievement evaluation runs after commit and swallows errors (:166-169, :252-274), so a failed achievement check never fails the makeup.
- Side effects: debits stones (a negative inventory row), adds ledger row (changes streak/total/monthCount/fullMonth), may unlock signin achievements (reward_stones may be credited by the achievement engine; UNVERIFIED how/when granted). **Does not grant the day's gacha** (UI copy states this).
- Irreversible; needs a confirmation (v1 dialog showing cost + balance-after). No limit on number of make-ups per month, no cooldown found (none in SigninService).

### 1.5 TypeScript
```ts
export type SigninSource = 'normal' | 'makeup';
export interface SigninEntry { date: string /* YYYY-MM-DD */; source: SigninSource; costStones: number }
export interface SigninStats { streak: number; total: number; monthCount: number; fullMonth: boolean }
export interface SigninCalendar {
  month: string;        // 'YYYY-MM' (UTC+8, always current month)
  today: string;        // 'YYYY-MM-DD' (UTC+8)
  daysInMonth: number;
  makeupCost: number;   // 20000
  godStoneBalance: number;
  entries: SigninEntry[]; // current month only, date asc
  stats: SigninStats;
}
export interface UnlockedAchievement {
  id: number; key: string; name: string; icon: string | null;
  rarity: number; reward_stones: number; category_key: string;
}
export interface MakeupRequest { date: string }
export interface MakeupResponse extends SigninCalendar {
  ok: true; created: { date: string; cost: number }; unlocked: UnlockedAchievement[];
}
export type MakeupErrorCode = 'INVALID_DATE'|'NOT_CURRENT_MONTH'|'DATE_NOT_PAST'|'INSUFFICIENT_STONES'|'ALREADY_SIGNED';
export interface ApiCodeError { code: string; message: string }   // 400/409
```

### 1.6 Surprising / notes
- Sign-in itself has **no endpoint and no button**. The only creator of a "normal" ledger row is the daily gacha draw: src/service/GachaService.js:289 `SigninService.recordNormal(userId,{trx})` inside the draw transaction (sign-in and draw commit/rollback together), achievement eval after commit and only if a row was actually created (:293-305). The page just points to the LINE command 「#抽」. A v2 "sign in" button would require a new backend route (does not exist).
- Make-up window is strictly: current month AND date < today. No cross-month backfill; on the 1st of a month there is nothing to make up. Calendar shows only this month; no previous/next month navigation exists in backend.
- Page left open past midnight (UTC+8) has stale `today`/`month`; v1 did not handle it (no refetch). A POST for the old month would get NOT_CURRENT_MONTH.
- `entries[].costStones` and `stats.total` are returned but `costStones` unused by v1.
- Client status derivation relies on `entries` containing every signed day of the month; `today` being unsigned is the normal state until the user draws.
- fullMonth/achievements for month-bound achievements use `condition.month` server-side (SigninService.js:256-260); not exposed to UI.

---

## 2. Prestige  (轉生之路)

### 2.1 Route / files
- Route: `/prestige` (v1:App.jsx:105). Files (v1:pages/Prestige/): index.jsx (page + status card + stepper + dispatcher + polling), LevelClimbView.jsx, TrialSelectView.jsx, TrialProgressView.jsx, BlessingSelectView.jsx, AwakenedView.jsx, PrestigeMoment.jsx (celebration dialog), StarGlyphs.jsx, constants.js, starColors.js, trialMeta.js, blessingIcons.js, buildIcons.js; API wrapper v1:services/prestige.js (4 functions). Shared: components/AlertDialog (title/description/submitText/cancelText/destructive/busy props), AlertLogin, LoadError, HintSnackBar.
- document.title = "轉生之路". Not-logged-in: AlertLogin shown; polling/tick still fires (would 401).

### 2.2 What the user sees / can do
**Always visible (when status loaded):**
1. Title 「轉生之路」. Connection-warning alert 「連線不穩，點此重試」 (after 3 consecutive failed polls while a status already exists). Skeleton on first load; full-page LoadError 「轉生資料載入失敗，請檢查網路後再試一次。」+retry if the first load fails.
2. **StatusCard**: avatar + displayName (from /api/me profile), ★ glyphs = min(prestigeCount,5) with label 「第 N 次轉生」 or 「覺醒者」 (awakened || prestigeCount>=5); one exclusive badge, priority awakened (覺醒者) > activeTrial (「★N 試煉中」) > prestigeCount===0 (「蜜月中」) > none; `Lv.{currentLevel} / 100` + `{currentExp} XP`; progress bar = currentExp/130000 (100% when Lv>=100).
3. **5-step Stepper** labelled 啟程 / 刻苦 / 律動 / 孤鳴 / 覺悟 (star 1..5): completed = star appears in `passedTrials`; active = activeTrial.star; otherwise, when currentLevel>=50 and no unconsumed passed trial, highlights the lowest not-yet-passed star as "next"; else none.
4. **ActionCard** -- one of 8 mutually exclusive cases (v1 index.jsx ActionCard, priority top-down):
   - A. awakened (awakened||prestigeCount>=5) -> **AwakenedView**.
   - B. Lv>=100 && hasUnconsumedPassedTrial -> **BlessingSelectView**.
   - C. Lv>=100 && activeTrial -> **TrialProgressView** (full).
   - D. Lv>=100 (idle) -> **TrialSelectView**.
   - E. Lv<100 && activeTrial -> LevelClimbView + TrialProgressView(compact).
   - F. Lv<100 && hasUnconsumedPassedTrial -> LevelClimbView + PendingPrestigeBanner (「★N 名稱 已通過，等待轉生 / 升到 Lv.100 即可轉生。」).
   - G1. Lv<50, idle, no pending pass -> LevelClimbView + TrialLockedBanner 「再升 {50-Lv} 級即可挑試煉」.
   - G2. Lv 50-99, idle, no pending pass -> LevelClimbView + TrialSelectView.
   Notes: case B wins over C/D at Lv100; at Lv100 with neither pass nor active trial you must pick a trial (D) before you can prestige.

**LevelClimbView** (Lv<100): 「距離 Lv.100 還需約 {130000 - currentExp} XP」, 「目前 Lv.X，累積 Y XP」. If prestigeCount===0 && !activeTrial && !hasUnconsumedPassedTrial: onboarding block 「首次指南」 (3 steps; step 1 differs if Lv<50 vs >=50: "升到 Lv.50 後選一道試煉…" / "從下方選一道試煉…") and 3 FAQ accordions: 轉生會失去什麼？/ 試煉失敗了會怎樣？/ 為什麼要轉生？ (static copy, see v1 file for exact text; FAQ text: reset level, keep blessings + passed trials + stones/achievements/items; fail = 60 days without reaching target, XP stays in level, can retry; each prestige = one blessing, 5 prestiges = awakened).

**TrialSelectView**: heading 「選擇一項試煉開始挑戰」; grid of `availableTrials` cards (star glyphs + tier label, displayName, restriction text, 「通過：{requiredExp} XP / 60 天」, 「永久：{reward text}」). Empty list -> success alert 「所有試煉皆已通過」. Click card -> confirm dialog 「挑戰 ★N 名稱？」 body lines: 期間限制 / 通過條件：60 天內累積 X XP / 通過獎勵 / 「若 60 天內未達成視為失敗，可再次挑戰。」; submit 「確認挑戰 ★N 名稱」. Success -> hint 「已開始挑戰 ★N 名稱，期限 60 天」 + refetch. Error -> hint with server `message` or 「無法啟動試煉」.

**TrialProgressView** (full or compact): trial name, ★ + tier label; progress bar progress/requiredExp (cap 100%) with 「progress / requiredExp XP」 and %; live countdown from `expiresAt` ticking each minute: >=24h 「剩餘 D 天 H 時」, >=1h 「剩餘 H 小時 M 分」 (warning colour), else 「剩餘 M 分鐘」 (error colour, pulse unless reduced-motion); if expired: error alert 「已失效 — 請放棄並重新挑戰」. Full mode also shows 期間限制 and 通過獎勵 text. 「放棄試煉」 outlined-danger button -> destructive confirm 「放棄試煉 ★N 名稱？」 「當前已累積 X XP 保留在等級，但試煉進度歸零。 可在未來重新挑戰該試煉。」 submit 「確認放棄 ★N」. Error hint 「無法放棄試煉」 fallback.

**BlessingSelectView** (Lv>=100 & pending passed trial): heading 「選擇一個祝福完成第 {prestigeCount+1} 次轉生」; if prestigeCount===4 extra line 「此為最終祝福，選擇後將進入覺醒終態。」. Grid of `availableBlessings` (icon by slug, displayName, description). Empty -> info 「目前沒有可選擇的祝福」. Click -> confirm:
  - prestige 1-4: destructive AlertDialog 「選擇祝福「X」？」 「效果：{description}（永久疊加） / 此選擇不可重來，等級歸零從 Lv.1 重新開始。」 submit 「選擇「X」並轉生」.
  - prestige 5 (prestigeCount===4): special dialog 「最終祝福：X」: warns 覺醒終態、不再開放轉生、5 個祝福永久鎖定; **user must type the blessing's displayName exactly** (trimmed; IME-composition aware) to enable 「確認覺醒」.
  On success: parent opens **PrestigeMoment** celebration dialog (title 「第 N 次轉生完成」 / 「覺醒完成」, 5-star row with the newest star animated, line 「祝福永久生效，等級從 Lv.1 重新開始。」 / 「5 個祝福已永久鎖定，你現在是覺醒者。」, chip 「祝福「X」」, 「繼續」 button) then refetches status. The celebration state is owned by the page, not the view, because the view unmounts after refetch. Error hint fallback 「無法完成轉生」.

**AwakenedView**: gradient banner 「覺醒者 / 你已完成所有 5 道試煉 / 並擇取了你的祝福 build」; 「通過試煉」 chips (★N 名稱 · tierLabel) from passedTrials; 「永久祝福 (n)」 list (icon, displayName, description) from ownedBlessingDetails; 「解鎖 Build 成就」 chips computed client-side from ownedBlessings ids: {2&3}=疾風之道, {4&5}=洪流之道, {6&7}=溫度兼融, {not 6}=孤獨之道 (mirrors server evaluateBuildAchievementKeys, PrestigeService.js:22-30); footer 「可繼續升等，但等級上限保持 Lv.100」.

**Polling** (page-level, index.jsx tick): fetch status on mount; if `activeTrial` present, re-poll every 5 min (POLL_INTERVAL_MS=300000); pause when tab hidden, refetch on becoming visible; failure backoff 5m*2^min(n,2), gives up polling after 3 failures (shows connection warning). If a poll shows a trial newly moved to "unconsumed passed" a success hint 「試煉通過：★N 名稱」 / 「試煉通過了」 is shown (trial completion happens server-side in the chat XP pipeline, src/service/chatXp/pipeline.js:349 -> PrestigeService.checkTrialCompletion :192-236).

**Display metadata formatters** (v1 trialMeta.js; types verified against seeds): restriction `type`: xp_multiplier -> 「期間 XP ×{value}」, cooldown_shift_multiplier -> 「冷卻曲線右移 ×{value}」, group_bonus_disabled -> 「群組加成失效」, none -> "" (empty, hidden). reward `type`: permanent_xp_multiplier -> 「永久 XP +{round(value*100)}%」, cooldown_tier_override -> 「永久冷卻區段提升」, group_bonus_double -> 「永久群組加成翻倍」, trigger_achievement -> 「解鎖啟程成就」. Star tier labels (v1 starColors.js): 1 初階, 2 中階・負擔, 3 中階・律動, 4 高階・孤鳴, 5 最終試煉; stage names 啟程/刻苦/律動/孤鳴/覺悟. Blessing icon by slug (language_gift, swift_tongue, ember_afterglow, whispering, rhythm_spring, star_guard, greenhouse; unknown -> Translate icon).

### 2.3 API calls (all verifyToken; routes src/router/api.js:458-461; controller src/controller/application/PrestigeController.js; service src/service/PrestigeService.js)

#### GET /api/prestige/status
- PrestigeController.js:46-54 -> PrestigeService.getPrestigeStatus (:349-474). No params. A user with no chat_user_data row gets zeros (not an error): prestigeCount 0, level 0, exp 0, empty owned/passed lists, all trials+blessings available (:356-370).
- Response (verified :457-473; sub-shapes :373-384, :389-400, :403-411, :413-435, :443-455):
```json
{ "userId":"U...", "prestigeCount":2, "awakened":false, "currentLevel":57, "currentExp":42237, "canPrestige":false,
  "activeTrial":{"id":2,"slug":"hardship","star":2,"displayName":"刻苦","description":"...","requiredExp":9000,
     "restrictionMeta":{"type":"xp_multiplier","value":0.7},"rewardMeta":{"type":"permanent_xp_multiplier","value":0.1},
     "progress":1234,"startedAt":"2026-12-01T03:00:00.000Z","expiresAt":"2027-01-30T03:00:00.000Z"},
  "availableTrials":[{"id":3,"slug":"rhythm","star":3,"displayName":"律動","description":"...","requiredExp":12500,"restrictionMeta":{...},"rewardMeta":{...}}],
  "availableBlessings":[{"id":1,"slug":"language_gift","displayName":"語言天賦","description":"單句基礎 XP +8%。","effectMeta":{...}}],
  "ownedBlessings":[2,5], "ownedBlessingDetails":[{"id":2,"slug":"swift_tongue","displayName":"迅雷語速","effectMeta":{...},"description":"..."}],
  "passedTrialIds":[1], "passedTrials":[{"id":1,"star":1,"displayName":"啟程","passedAt":"2026-11-02T..."}],
  "unconsumedTrialIds":[], "hasUnconsumedPassedTrial":false }
```
  - `activeTrial` null if none (also null if active_trial_id points to a missing trial config, :414-416). `expiresAt` = startedAt + duration_days(60) (:432).
  - `availableTrials` = every trial **not passed** (:389) -- includes the currently active trial and previously failed/forfeited ones. Order star asc, id asc (src/model/application/PrestigeTrial.js:30-35). `availableBlessings` = all 7 minus owned, id asc (PrestigeBlessing.js model all()).
  - `canPrestige` (:437-441) = level>=100 && prestigeCount<5 && unconsumed passed trial exists && available blessings non-empty. **v1 ignored this field** and re-derived the same condition from level + hasUnconsumedPassedTrial.
  - Dates are Date -> ISO strings. `restrictionMeta/rewardMeta/effectMeta` are JSON columns (prestige_trials migration 20260423155152) returned as parsed objects; meta shapes from seeds (below).
  - `currentExp` = cumulative total EXP (not per-level) capped at 130,000 (pipeline.js:254; seeds/ChatExpUnitSeeder.js:1-5 `round(13*level^2)`, MAX_LEVEL 100 => 130,000). The API returns **no per-level threshold or next-level data**; level thresholds live in the chat_exp_unit table (seeded by the formula; prod rows UNVERIFIED, project memory notes a manual seed:run was needed after the last reset). v1 only drew an overall 0..130000 bar (hardcoded APPROX_MAX_EXP=130000, v1 constants.js). NOTE: project memory mentions a "27K" XP curve; the **code in this tree says 130,000** (13 * 100^2). Trust code but confirm with owner.
  - 'passedAt' is user_prestige_trials.ended_at (:380).

#### POST /api/prestige/trial/start
- Body `{ "trialId": <positive integer> }` (JSON number; string rejected: PrestigeController.js:58-61 -> 400 `{code:"INVALID_BODY", message:"參數格式錯誤"}`).
- Service :68-139. Success 200: `{ ok:true, trial:{...raw prestige_trials row, snake_case}, groupId: string|null }` (:138). v1 ignores the body and refetches status.
- Error `{code,message}` (controller map :3-42): 400 AWAKENED 「已達覺醒狀態，無法再轉生」 (also thrown when the user has no chat_user_data row at all, :70-72 - misleading code), 400 ALREADY_ACTIVE 「已有進行中的試煉」, 400 ALREADY_PASSED 「該試煉已通過」, 400 PENDING_PRESTIGE 「請先完成轉生才能挑選下一道試煉」 (a passed trial not yet consumed by a prestige), 400 LEVEL_GATE 「需先升到 Lv.50 才能挑選試煉」 (current_level < 50, every cycle), 404 INVALID_TRIAL 「試煉不存在」, 500 otherwise.
- Check order in service: awakened/no row -> trial exists -> already active -> already passed -> pending prestige -> level gate (:70-102).
- Side effects: creates user_prestige_trials row (status active) + sets chat_user_data.active_trial_* ; invalidates cached chat user state; enqueues a **group broadcast** Flex ("trial_enter") to the user's last-active group via broadcastQueue (:121-136; not a LINE push, uses the reply-token queue). Not transactional (comment :61-66; UI single-submit is the guard).

#### POST /api/prestige/trial/forfeit
- No body. Service :141-171. Success 200 `{ ok:true, trialId:number }`. Errors: 400 NO_ACTIVE_TRIAL 「目前沒有進行中的試煉」; 500 otherwise.
- Effects: user_prestige_trials row -> status "forfeited" with final_exp_progress; clears active_trial_*; trial progress is discarded (resets to 0), **level EXP is kept**. Trial remains selectable again later (not in passed set). No cooldown or penalty found in code (UNVERIFIED beyond PrestigeService; no other gate located).

#### POST /api/prestige/prestige
- Body `{ "blessingId": <positive integer> }` (else 400 INVALID_BODY). Service :238-347. Success 200 `{ ok:true, newPrestigeCount:number, trialId:number, blessingId:number, awakened:boolean, groupId:string|null }` (:339-346). v1 ignored the body except for success; it built the celebration from local state (count = prestigeCount+1, awakened = prestigeCount===4).
- Errors: 400 AWAKENED, 400 NOT_LEVEL_100 「需先達到 Lv.100 才能轉生」, 404 INVALID_BLESSING 「祝福不存在」, 400 BLESSING_ALREADY_OWNED 「已擁有此祝福」, 400 NO_PASSED_TRIAL 「請先通過一個試煉」 (no passed trial not yet consumed), 500 otherwise. Order :240-262.
- Effects (irreversible): inserts user_blessings + user_prestige_history (consumes the earliest-passed unconsumed trial, FIFO :265), sets prestige_count+1, **current_level=0 and current_exp=0**, awakened_at if count reaches 5; invalidates cached state; evaluates achievement "prestige_complete"; broadcasts group text events "prestige" (and "awakening" at 5); on awakening unlocks build-combo achievements (keys blessing_breeze/torrent/temperature/solitude, :22-30,330-336). Not wrapped in a transaction (writes are sequential awaits). Stones, achievements, items unaffected.
- Not a stone-spending action; no currency cost anywhere in prestige.

### 2.4 Business rules (where defined)
- PRESTIGE_CAP = 5 (PrestigeService.js:16): prestigeCount>=5 = awakened; no more prestiges/trials (AWAKENED).
- One trial per prestige cycle: start requires no passed-but-unconsumed trial (PENDING_PRESTIGE, :88-96). So the 5 prestiges consume 5 distinct trials; each trial can be passed once per account (ALREADY_PASSED). Players may pick trials in **any star order** (UI stepper just hints lowest un-passed).
- Trial selection gated at Lv.50 (:98-102, includes first cycle); prestige gated at Lv.100 (:243-245). Trial can be started and progressed below Lv.100; trial can **pass** (progress>=required_exp) while level still < 100 (pipeline checkTrialCompletion); prestige then waits for Lv.100 (UI case F).
- Trial duration 60 days: `prestige_trials.duration_days` (seeds/PrestigeTrialsSeeder.js) but expiry cron hardcodes 60 (bin/TrialExpiryCheck.js:8-11). Expiry cron "Trial Expiry Check" daily 00:05 (config/crontab.config.js:24-29, period = [sec,min,hour,...]) marks active trials older than 60 days as status "failed" and clears active_trial_* (bin/TrialExpiryCheck.js:22-71). Between 60 days and the next 00:05 run, the API still returns activeTrial with a past `expiresAt`; v1 UI shows 「已失效 — 請放棄並重新挑戰」. After the cron, the trial reappears in availableTrials.
- Trial progress accrues from effective XP **plus** alchemy-converted XP (pipeline.js:278 adds effectiveDelta + alchemyDelta) while level EXP only gets effectiveDelta (:254). So under 鍊金之霧 weather, trial progress advances but level does not.
- Trial seed data (seeds/PrestigeTrialsSeeder.js; **prod rows could differ**, descriptions in DB are what API returns): 1 啟程 ★1 10000 XP, no restriction, reward trigger_achievement(prestige_departure); 2 刻苦 ★2 9000 XP, xp_multiplier 0.7, reward permanent_xp_multiplier 0.10; 3 律動 ★3 12500 XP, cooldown_shift_multiplier 1.33, reward cooldown_tier_override; 4 孤鳴 ★4 12500 XP, group_bonus_disabled, reward group_bonus_double; 5 覺悟 ★5 10000 XP, xp_multiplier 0.5, reward permanent_xp_multiplier 0.15 + achievement prestige_awakening.
- Blessing seed data (seeds/PrestigeBlessingsSeeder.js): 1 語言天賦 language_gift (+8% per-msg XP), 2 迅雷語速 swift_tongue (cooldown full-speed 6s->5s), 3 燃燒餘熱 ember_afterglow (cooldown tiers 0-1s->0.1, 1-2s->0.3), 4 絮語之心 whispering (daily tier1 400->600), 5 節律之泉 rhythm_spring (tier2 1000->1200), 6 群星加護 star_guard (group slope 0.02->0.025), 7 溫室之語 greenhouse (group<10 => x1.3). Blessing ids are semantically hard-coded server-side (PrestigeService.js:18-30) and in v1 AwakenedView.detectBuilds; any v2 display of builds depends on ids 2-7.
- "Honeymoon" badge = prestigeCount===0 (and the XP x1.2 honeymoon multiplier, computeEventXp.js:39).

### 2.5 TypeScript
```ts
export type RestrictionMeta =
  | { type: 'none' }
  | { type: 'xp_multiplier'; value: number }
  | { type: 'cooldown_shift_multiplier'; value: number }
  | { type: 'group_bonus_disabled' };
export type RewardMeta =
  | { type: 'trigger_achievement'; achievement_slug: string }
  | { type: 'permanent_xp_multiplier'; value: number; achievement_slug?: string }
  | { type: 'cooldown_tier_override'; tiers: Record<string, number> }
  | { type: 'group_bonus_double' };
export interface TrialBase {
  id: number; slug: string; star: 1|2|3|4|5; displayName: string; description: string | null;
  requiredExp: number; restrictionMeta: RestrictionMeta | null; rewardMeta: RewardMeta | null;
}
export interface ActiveTrial extends TrialBase { progress: number; startedAt: string; expiresAt: string }
export interface PassedTrial { id: number; star: number; displayName: string; passedAt: string | null }
export interface Blessing { id: number; slug: string; displayName: string; description: string | null; effectMeta: Record<string, unknown> }
export interface PrestigeStatus {
  userId: string; prestigeCount: number; awakened: boolean; currentLevel: number; currentExp: number;
  canPrestige: boolean; activeTrial: ActiveTrial | null; availableTrials: TrialBase[];
  availableBlessings: Blessing[]; ownedBlessings: number[]; ownedBlessingDetails: Blessing[];
  passedTrialIds: number[]; passedTrials: PassedTrial[]; unconsumedTrialIds: number[]; hasUnconsumedPassedTrial: boolean;
}
export interface StartTrialResponse { ok: true; trial: Record<string, unknown>; groupId: string | null }
export interface ForfeitTrialResponse { ok: true; trialId: number }
export interface PrestigeResponse { ok: true; newPrestigeCount: number; trialId: number; blessingId: number; awakened: boolean; groupId: string | null }
export type PrestigeErrorCode = 'AWAKENED'|'NOT_LEVEL_100'|'ALREADY_ACTIVE'|'ALREADY_PASSED'|'PENDING_PRESTIGE'|'LEVEL_GATE'|'NO_ACTIVE_TRIAL'|'NO_PASSED_TRIAL'|'BLESSING_ALREADY_OWNED'|'INVALID_TRIAL'|'INVALID_BLESSING'|'INVALID_BODY'|'UNKNOWN';
export interface ApiCodeError { code: PrestigeErrorCode; message: string } // 400 / 404 / 500
export const PRESTIGE_CAP = 5, TRIAL_UNLOCK_LEVEL = 50, LEVEL_CAP = 100, LEVEL_CAP_EXP = 130_000; // 130_000 = round(13*100^2), UNVERIFIED vs prod chat_exp_unit table
```
(Meta shapes are from seeds, not from a schema validator; treat unknown `type` values defensively as v1 did: render nothing.)

### 2.6 Surprising / notes
- v1 re-implements build detection and trial/blessing text formatting client-side; the API has no "build name" field. `?view=summary` (bot link) unhandled.
- `canPrestige` unused by v1. startTrial/prestige response bodies unused (v1 refetches; v2 could use `newPrestigeCount`/`awakened` for the celebration instead of local arithmetic).
- Misleading AWAKENED code for a user with no chat_user_data row (never chatted) on start/prestige.
- No server-side transaction/locking on start/prestige (double submit could create duplicate history/blessing rows or dangling active row); UI relies on busy-state to prevent double submit. Keep buttons disabled during in-flight.
- Stored passed-trial `passedAt` is nullable (`ended_at ?? null`).
- Awakened users still earn EXP; level capped at 100 (AwakenedView footer; pipeline.js:254 cap applies to all).
- Rankings page consumes `prestigeCount`/awakened/blessing builds from other endpoints (out of scope).

---

## 3. XP history  (經驗歷程 + 名詞與計算說明)

### 3.1 Routes / files
- `/xp-history` (v1:App.jsx:106) and `/xp-history/about` (:107). Files (v1:pages/XpHistory/): index.jsx (page, tabs, glossary drawer), TodayWeather.jsx (今日天氣 card + protection purchase), TodayHeader.jsx (今日經驗 hero), EventList.jsx, EventChips.jsx, chipsFromEvent.js, BreakdownRow.jsx, foldEvents.js, DailyTrend.jsx, About.jsx, useApiData.js (loading/error/data hook), dateTpe.js, format.js, groupLabel.js, weatherLabels.js, diminishTier.js, xpTokens.js (theme colours; ignore). Chart lib: recharts (BarChart/ReferenceArea). Extra service: v1:services/group.js `fetchGroupSummarys`.
- document.title = "經驗歷程" (index only).

### 3.2 What the user sees / can do -- /xp-history
Header: title 「經驗歷程」, help icon (opens bottom drawer 「名詞速查」), and (逐筆 tab only) a Switch 「顯示全部乘數」 (showAll). Not logged in: AlertLogin + (tab content skipped for events; summary/daily fetches are disabled via useApiData enabled flag).

1. **今日天氣 card (TodayWeather)** -- rendered above the tabs, only when logged in; **renders nothing** if the request fails or `weather` is null (feature disabled / no weather). Shows: 「今日天氣」, weather.name, chip (減益 warning / 增益 success / 「已防護」 if debuff and protection present), flavor_text, effect chips (full labels, struck-through when protected) + chip 「已抵銷 · {protection.protection_name}」. If debuff && not protected && `purchase_enabled`: panel with protection_name, 「防護今日減益 · {protection_cost} 女神石」, 「女神石餘額 N」, button 「購買防護」 -> confirm dialog 「購買防護？」 「花費 X 女神石購買「{protection_name}」，抵銷今日{weather.name}的減益（僅對購買後的發言生效）。」 buttons 取消 / 確定購買 (「處理中…」). Errors inline (INSUFFICIENT_STONE 「女神石不足，無法購買。」, ALREADY_PROTECTED 「你今天已經購買防護了。」, NO_PROTECTION 「今日天氣沒有可購買的防護。」, DISABLED 「目前無法購買防護。」, default 「購買失敗，請稍後再試。」). Success -> close + reload card. Note there is no balance pre-check in the UI (button always enabled; server rejects).
2. Tabs: 「逐筆」 / 「每日趨勢」 (local state, default 逐筆).
3. **逐筆 tab**:
   - **TodayHeader** (from /api/me/xp-summary `today`): skeleton while loading; LoadError 「今日經驗載入失敗，請檢查網路後再試一次。」+retry on failure; if summary null renders nothing. Shows 「今日經驗」 + date badge (MM/DD 週X); big number `effective_exp` with 「/ {raw_exp} 原始」 (label 累計實得) and 訊息 `msg_count`; a 3-tier segmented bar for raw_exp vs `tier1_upper`/`tier2_upper` with label 「滿速 第一階」/「第二階 ×0.30」/「⚠ 第三階 ×0.03」 and caption 「{raw_exp} / {tier2_upper}+ 原始」. **Alchemy mode** (when `alchemy_exp>0`): big number becomes 💎{alchemy_stones} (女神石 / 由 N XP 鍊成), tier label 「🌫 鍊金之霧 · 經驗 1:1 鍊成女神石」 (or 「{rate} XP 鍊成 💎1」), caption 「經驗不累積等級」.
   - Section label 「訊息事件」. Event list from /api/me/xp-events (window = yesterday..today, Taipei): skeleton x3; LoadError 「經驗紀錄載入失敗…」; empty = 「沒有資料」. Events are **folded**: key = minute(ts first 16 chars of ISO) | group_id | modifierHash (honeymoon, trial star, sorted blessings, permanent mult to 2dp, diminish tier bucket none/1/2/3). Grouped under date headings by Taipei date: 「今天 · YYYY-MM-DD」, 「昨天 · …」, else 「MM-DD · YYYY-MM-DD」. Each folded row: accent bar colour by diminish tier (grey if degraded i.e. base_xp==null), local HH:MM (browser locale/timezone; the only non-Taipei time display), group label, 「× count」 when >1, 「raw_total →」 and big eff_total (red if 0, warning if < raw/2), chevron; modifier chips; click/Enter/Space toggles detail. First folded row expanded by default (`defaultExpanded="first"`). Expanded: per-event block (「#id · HH:MM:SS」 if folded count>1) with **BreakdownRow**: raw chain 「基礎 x · 冷卻 ×a · 群組 ×b · 暖流祝福 ×c → 原始 XP raw_exp」; effective chain 「原始 raw · 蜜月 ×m · 遞減（第N階）×f · 試煉 ×t · 永久 ×p → 實得 XP effective_exp」 (×1 factors hidden unless 「顯示全部乘數」 on); legacy rows (base_xp null) show 「此筆早於 v2，無乘數明細」; under alchemy weather the chain ends 「→ 鍊成 XP n」 + 「🌫 鍊金之霧 · 1:1 鍊成女神石（或 每 r XP 鍊成 💎1），當日不累積等級」 (only if the event was not protected).
   - **Chips** (chipsFromEvent): 🌱 蜜月 (honeymoon_mult>1 or modifiers.honeymoon), ⚔ ★N (modifiers.active_trial_star, value trial_mult), 🗣 暖流 (modifiers.blessings includes 1; value blessing1_mult), 群組 ×group_bonus (>1), 已遞減 ×factor (diminish_factor<1; tier2 if ==0.3 else tier3), 永久 ×(1+permanent_xp_multiplier) (modifiers.permanent_xp_multiplier>0), weather: 「天氣：{name}」 + (「已防護：{protection_name||已抵銷}」 if weather_protected else one chip per effect label).
   - Group label = 「{groupName} · …xxxx」 (last 4 chars of id lowercased) using names from **GET /api/guilds** (3.3); fallback 「…xxxx」; null id -> 「群組」.
4. **每日趨勢 tab**: range toggle 7 / 30 / 90 / 365(「1 年」) days (default 30; "today" included in range: from = today-(range-1)). Stacked bar chart per day with data: 實得 (effective), 鍊成女神石 (alchemy, only drawn if any), 遞減 (loss = raw - effective - alchemy clamped >=0); alchemy portion clamped to min(alchemy_exp, max(0, raw-effective)); ReferenceArea bands for consecutive days with honeymoon_active (green) and trial_id != null (amber); tooltip: date, 原始, 實得, 鍊成 💎stones (xp), 訊息, 🌱 蜜月期, ⚔ 試煉中, weather line (🌫/☀ name · 已防護 / 部分防護 + effect labels); y-axis k-format; x labels MM/DD rotated if >10 points; role=img aria-label summary (range, days with data, raw sum, effective sum, peak day). States: skeleton 220px, LoadError 「每日趨勢載入失敗…」, empty 「沒有資料」. Legend + explanatory note box 「金黃 = 實得 XP；灰 = 遞減或試煉扣掉的部分。背景綠色是蜜月，琥珀色是試煉中。」. **Only days that have a chat_exp_daily row are returned/drawn (sparse x axis, no zero-fill).**
5. **Glossary drawer (名詞速查)**: 6 static terms (原始 XP, 實得 XP, 遞減階段, 蜜月, 試煉, 永久) + link 「詳細計算說明 →」 to /xp-history/about. (v1 text; see 3.6 for accuracy problems.)

### 3.2b /xp-history/about  (名詞與計算說明)
Fully static page, no API. Back link 「← 經驗歷程」. Sections: 原始 XP 與實得 XP; 原始 XP 計算 (formula, 基礎 90, 冷卻, 群組, 暖流 x1.08); 冷卻倍率表 (0-1s x0, 1-2s x0.1, 2-4s x0.5, 4-6s x0.8, >=6s x1.0; ★3 trial lengthens intervals x4/3; 祝福#2 / #3 modifiers); 群組加成 (<5 people x1.0, >=5: 1+(n-5)*0.02, blessings #6/#7, ★4 disables); 每日遞減階段 (0-400 x1.0, 400-1000 x0.3, >=1000 x0.03; #4/#5 widen; per-message tier applied piecewise so factor can be any value 0.03..1); 天氣「驚蟄」 (gap >24h x10, >6h x5, >1h x2, applies to the triggering message only, still advances daily diminish progress); 實得 XP 後續加成 (蜜月 x1.2 when prestigeCount=0; 試煉 ★2 x0.7, ★5 x0.5; 永久 additive); 試煉 ★ 對照; 祝福清單 (7 選 5); 完整公式; 保留期 (逐筆 30 天, 每日趨勢 長期保留).

### 3.3 API calls (all verifyToken; routes src/router/api.js)

#### GET /api/me/xp-summary  (api.js:74-83 -> XpHistoryService.buildSummary, src/service/XpHistoryService.js:72-107)
- No params. 500 `{error:"internal_error"}`.
- Response (verified):
```json
{ "today": { "date":"2026-12-13","raw_exp":512,"effective_exp":410,"alchemy_exp":0,"alchemy_rate":null,"alchemy_stones":0,
    "msg_count":23,"tier":2,"tier1_upper":400,"tier2_upper":1000,"honeymoon_active":false,"active_trial_star":null },
  "last_event": { /* XpEvent, see below */ } | null }
```
  - `tier1_upper/tier2_upper` = 400/1000, or 600 (blessing #4) / 1200 (blessing #5) (src/service/chatXp/diminishTier.js:5-16). `alchemy_rate` = weather exp_to_stone_rate or null; `alchemy_stones` = floor(min(alchemy_exp, cap*rate)/rate) (:62-70, cap=weather exp_to_stone_daily_cap=100000 in config). `tier` is computed from raw_exp only (:8-12). `active_trial_star` is taken from the **latest event's** modifiers (stale if no events recently; :101-104). raw_exp/effective_exp are numbers (DB ints; may come back as numbers; Number() them defensively). v1 used only `today`; `last_event` and `today.tier`/`honeymoon_active`/`active_trial_star` unused.

#### GET /api/me/xp-events  (api.js:85-111 -> buildEvents :109-119 -> ChatExpEvent.findInRange, src/model/application/ChatExpEvent.js:45-62)
- Query: `from`, `to` (YYYY-MM-DD; default both = today UTC+8; values sliced to 10 chars), `limit` (default and **max 1000**), `beforeId` + `beforeTs` (keyset pagination, BOTH must be present to take effect, ChatExpEvent.js:54). Window rule: invalid date or `to - from > 7 days` -> 400 `{error:"range must be ≤ 7 days"}` (api.js:95-97). Filter: `ts >= "from 00:00:00" AND ts < "to 23:59:59.999"`, order ts DESC, id DESC. v1 sends from=yesterday,to=today, no limit/pagination (so >1000 events in 2 days would be silently truncated; UNVERIFIED how realistic). beforeTs format expectations (ISO with Z vs MySQL datetime string) UNVERIFIED.
- Response: `{ "events": XpEvent[] }` (shapeEvent XpHistoryService.js:30-49):
```json
{ "id":123456,"ts":"2026-12-13T02:11:00.123Z","group_id":"C...","raw_exp":90,"effective_exp":90,
  "cooldown_rate":1,"group_bonus":1.1,"base_xp":90,"blessing1_mult":1,"honeymoon_mult":1.2,"diminish_factor":1,
  "trial_mult":1,"permanent_mult":1.1,
  "modifiers":{"honeymoon":false,"active_trial_id":null,"active_trial_star":null,"blessings":[1,4],"permanent_xp_multiplier":0.1,"catchup_mult":1,
               "weather":{"name":"...","category":"buff|debuff","effects":{...},"protection_type":null,"protection_name":null}},
  "weather_protected":false }
```
  - Decimal columns are converted via Number (decimalOrNull). `base_xp`, `blessing1_mult`, `honeymoon_mult`, `diminish_factor`, `trial_mult`, `permanent_mult` are **null for events written before the v2 pipeline** (migration 20260501112206); v1 treats `base_xp==null` as "degraded". `cooldown_rate`/`group_bonus` NOT NULL. `modifiers` may be `{}`; `modifiers.weather` absent when weather feature off/no weather (pipeline.js:189-206). `id` is a BIGINT (JS number; supportBigNumbers could make it a string, UNVERIFIED). `ts` datetime(3) (migration 20260423155418) -> ISO UTC string (inferred). `catchup_mult` is stored in modifiers but **never shown by v1** (see surprises).
  - Weather `effects` keys seen in config (config/default.json chat_level.dailyWeather pool): cooldown_required_mult, raw_xp_mult, effective_xp_mult, group_bonus_mult, exp_to_stone_rate, exp_to_stone_daily_cap (internal, v1 hides it), silence_burst: [{gapMs, mult}]. On a protected event `weather_effects` stored as {} but `modifiers.weather.effects` still carries the day's effects (pipeline.js:187,198-205); that is why v1 checks `weather_protected` first.
  - Retention: rows older than 30 days are deleted daily at 03:00 (bin/ChatExpEventsPrune.js:9-14; crontab 46-50), so querying older windows returns nothing.

#### GET /api/me/xp-daily  (api.js:113-135 -> buildDaily :163-185, shapeDay :133-161)
- Query: `from`, `to` (YYYY-MM-DD; defaults from = today-29d, to = today). Invalid or `to - from > 365 days` -> 400 `{error:"range must be ≤ 365 days"}`. v1 requests from = today-(range-1) so max diff 364.
- Response: `{ "days": XpDay[] }` ordered date ASC, **only days with a row**:
```json
{ "date":"2026-12-13","raw_exp":512,"effective_exp":410,"alchemy_exp":0,"alchemy_stones":0,"msg_count":23,
  "honeymoon_active":true,"trial_id":null,
  "weather":{"key":"noisy_wind","name":"風異常的喧囂","category":"debuff","effects":{"cooldown_required_mult":1.1}} | null,
  "weather_protection":"full"|"partial"|null }
```
  `weather_protection` only for debuff days: "full" if protected_msg_count >= msg_count, "partial" if some, null if none/not a debuff (:125-131). `trial_id` = trial active when the day's rows were written (last write wins, ChatExpDaily upsert sets trial_id=VALUES). Daily rows have no documented pruning in code I checked (bin/ has only the events prune; About page says 長期保留): UNVERIFIED that no other job trims chat_exp_daily.

#### GET /api/me/chat-weather/today  (api.js:137 -> WeatherController.apiGetToday :25-40 -> ChatWeatherService.getTodayStatus :60-74)
- No params. Response: `{ date, weather, protection, god_stone_balance, purchase_enabled }`.
  - `weather` = the **whole chat_daily_weather row** (null when feature disabled): date, weather_key, category ("buff"|"debuff"), name, flavor_text, effects (parsed JSON), protection_type, protection_name, protection_cost (null for buffs), generated_at, created_at, updated_at (migration 20260709205314_create_chat_daily_weather.js; row is passed through un-projected, WeatherController.js:29-35). The weather row is generated lazily on first request of the day (ChatWeatherService.js:46-54).
  - `protection` = whole user_weather_protections row or null: {id,user_id,weather_date,weather_key,protection_type,protection_name,stone_cost,purchased_at,...}.
  - `god_stone_balance` Number; `purchase_enabled` boolean = cfg.enabled && cfg.purchaseEnabled (config true/true).
- Default protection cost 30 stones (config/default.json:172 `defaultProtectionCost`; each debuff entry in config also sets protectionCost 30).

#### POST /api/me/chat-weather/protection/purchase  (api.js:138 -> WeatherController.apiPurchase :50-65 -> ChatWeatherService.purchaseTodayProtection :80-123)
- No body. Success 200 `{ ok:true, protection: <user_weather_protections row> }`.
- Errors 400 `{code,message}`: DISABLED 「今日無法購買防護」, NO_PROTECTION 「今日天氣沒有可購買的防護」 (buff day / no protection_type), ALREADY_PROTECTED 「你今天已經購買防護了」 (also on unique-key race), INSUFFICIENT_STONE 「女神石不足」 (controller drops balance/cost). 500 `{error:"internal_error"}`.
- **Spends 女神石** (30 on current config): txn decreases itemId 999 inventory (note `weather_protection:{key}`) + inserts protection row; unique(user_id, weather_date) so max once per day. Protection only applies to messages sent **after purchased_at** (resolveEffectiveEffects, src/service/chatXp/weatherEffects.js:19-29) and negates the whole weather (all-or-nothing). Irreversible, per-day, confirmation required (v1 dialog).

#### GET /api/guilds  (api.js:357 -> Guild.api.getGuildSummarys, src/controller/application/Guild.js:6-15,36-44)
- Used only to map group_id -> groupName for labels. Returns array of LINE group summaries for groups the user is in: elements are the LINE `GET /v2/bot/group/{id}/summary` payload (src/util/line.js:8-20, cached 60s in Redis); failed lookups are dropped. v1 reads `groupId` and `groupName`. Exact LINE payload fields (groupId, groupName, pictureUrl) are from LINE's API, not verified in this repo. Failure -> v1 silently falls back to short ids. Error: 400 `{message:"Bad Request."}`.

### 3.4 Mutations
- Only the weather protection purchase (3.3). Spends 女神石, once/day, irreversible -> confirm dialog. Everything else is read-only.

### 3.5 TypeScript
```ts
export interface WeatherEffects {
  cooldown_required_mult?: number; raw_xp_mult?: number; effective_xp_mult?: number; group_bonus_mult?: number;
  exp_to_stone_rate?: number; exp_to_stone_daily_cap?: number;          // cap is internal; hide
  silence_burst?: { gapMs: number; mult: number }[];
}
export interface WeatherLite { name: string; category: 'buff' | 'debuff'; effects: WeatherEffects; protection_name?: string | null; protection_type?: string | null }
export interface XpSummaryToday {
  date: string; raw_exp: number; effective_exp: number; alchemy_exp: number; alchemy_rate: number | null; alchemy_stones: number;
  msg_count: number; tier: 1|2|3; tier1_upper: number; tier2_upper: number; honeymoon_active: boolean; active_trial_star: number | null;
}
export interface XpEventModifiers {
  honeymoon?: boolean; active_trial_id?: number | null; active_trial_star?: number | null; blessings?: number[];
  permanent_xp_multiplier?: number; catchup_mult?: number; weather?: WeatherLite;
}
export interface XpEvent {
  id: number; ts: string /* ISO UTC */; group_id: string; raw_exp: number; effective_exp: number;
  cooldown_rate: number | null; group_bonus: number | null;
  base_xp: number | null; blessing1_mult: number | null; honeymoon_mult: number | null; diminish_factor: number | null;
  trial_mult: number | null; permanent_mult: number | null; modifiers: XpEventModifiers; weather_protected: boolean;
}
export interface XpSummaryResponse { today: XpSummaryToday; last_event: XpEvent | null }
export interface XpEventsResponse { events: XpEvent[] }   // query: from,to (<=7d), limit<=1000, beforeId+beforeTs
export interface XpDay {
  date: string; raw_exp: number; effective_exp: number; alchemy_exp: number; alchemy_stones: number; msg_count: number;
  honeymoon_active: boolean; trial_id: number | null;
  weather: { key: string; name: string; category: 'buff'|'debuff'; effects: WeatherEffects } | null;
  weather_protection: 'full' | 'partial' | null;
}
export interface XpDailyResponse { days: XpDay[] }          // query: from,to (<=365d)
export interface WeatherToday {
  date: string;
  weather: null | { weather_key: string; category: 'buff'|'debuff'; name: string; flavor_text: string; effects: WeatherEffects;
                    protection_type: string | null; protection_name: string | null; protection_cost: number | null };
  protection: null | { protection_type: string; protection_name: string; stone_cost: number; purchased_at: string; weather_key: string; weather_date: string };
  god_stone_balance: number; purchase_enabled: boolean;
}
export interface PurchaseProtectionResponse { ok: true; protection: NonNullable<WeatherToday['protection']> }
export type PurchaseProtectionError = 'DISABLED'|'NO_PROTECTION'|'ALREADY_PROTECTED'|'INSUFFICIENT_STONE';
export interface GuildSummary { groupId: string; groupName?: string; pictureUrl?: string } // LINE payload, UNVERIFIED fields
export interface ApiSimpleError { error: string }            // 400 range errors, 500 internal_error
```

### 3.6 Surprising / business rules / drift to fix in v2
- **Constants and where defined**: base XP 90 (config/default.json:158 chat_level.exp.rate.default; admin-adjustable per About, each event stores the snapshot in `base_xp`); cooldown table baseline {<1s:0, <2s:0.1, <4s:0.5, <6s:0.8, else 1} (src/service/chatXp/cooldownTable.js:1-6, with thresholds in ms :4-7; ★3 trial thresholds x1.333, :9-14); group bonus 1+(n-5)*0.02 for n>=5 (src/service/chatXp/groupBonus.js:51-65 region; ★4 => 1.0; blessing 6 slope .025; trial-4 reward doubles slope, min 0.04; blessing 7 x1.3 below 10 members); diminish tiers 1.0/0.3/0.03 at 400/1000 (diminishTier.js:1-8); honeymoon x1.2 when prestige_count===0 (computeEventXp.js:39); trial mult ★2 0.7, ★5 0.5 (trialAndPermanent.js:70-71); permanent = 1 + sum of passed-trial permanent_xp_multiplier (+ nothing else found; "活動發出" mentioned in v1 glossary is UNVERIFIED).
- **Honeymoon is applied BEFORE diminish** (computeEventXp.js:39-45: raw*1.2 is fed into applyDiminish and the diminish cursor is (dailyRaw)*1.2). v1 glossary says 「實得 XP...原始經驗經今日累積遞減，再套蜜月、試煉、永久」 (honeymoon after) and BreakdownRow lists 蜜月 before 遞減 (consistent with code) -- the drawer text is wrong; About "完整公式" is right. Consequence: for prestige_count 0 players the real tier boundaries are at raw = upper/1.2, but `summary.today.tier` (XpHistoryService.js:8-12,94) and v1 TodayHeader bar compare raw_exp to the un-scaled uppers, so the header's tier label/bar is slightly optimistic for honeymoon players.
- **About page blessing text is stale/wrong vs backend**: About names blessings #1 暖流, #2 韻律, #3 急流, #4 餘韻, #5 餘溫, #6 共鳴, #7 知音, but DB seed names are 語言天賦, 迅雷語速, 燃燒餘熱, 絮語之心, 節律之泉, 群星加護, 溫室之語 (seeds/PrestigeBlessingsSeeder.js). About says #2 turns 0.5->0.7 and 0.8->0.9; code: blessing 2 only moves the full-speed threshold 6s->5s (cooldownTable.js:23-25), while the 0.7/0.9 change is the ★3 trial **reward** (rhythm_mastery, :18-21). About #3 effect matches code (0-1s ->0.1, 1-2s ->0.3). The event chip 「🗣 暖流」 hard-codes blessing id 1 (= 語言天賦). Source of truth for names/descriptions should be `availableBlessings/ownedBlessingDetails` from /api/prestige/status (displayName/description), not hard-coded text.
- Missing from v1 explanation: **catch-up multiplier** (config chat_level.exp.catchup: enabled, targetRate 722, maxBoost 2, graceDays 7, floor 100; computeEventXp.js:53 multiplies into effective XP; stored only in modifiers.catchup_mult, no top-level column, not shown by v1) and the weather effects other than 驚蟄 (cooldown_required_mult, raw_xp_mult, effective_xp_mult, group_bonus_mult, alchemy). If v2 wants an honest breakdown chain, the chain order in code is: base x cooldown x (group*weatherGroup) x blessing1 -> round -> x raw_xp_mult x silence_burst -> x honeymoon -> piecewise diminish -> x trial x permanent -> x catchup x effective_xp_mult -> round (computeEventXp.js:24-54; perMsgXp.js:84-89). `raw_exp` stored = after raw_xp_mult/silence but BEFORE honeymoon.
- Alchemy weather (鍊金之霧): effective XP of each (unprotected) event is converted to stones instead of level EXP (pipeline.js:164-168); weather weight 0.27 in config. Stones minted = floor(day alchemy_exp / rate) capped at 100000 stones (XpHistoryService.js:62-70). Trial progress still advances (see 2.4).
- Data retention: events 30 days (UI cannot show more); daily indefinite. A 逐筆 query is limited to 8 calendar days max (diff<=7); v1 fixed it at yesterday+today, no pagination or date picker.
- All times in event rows are displayed in the browser's local timezone (Intl undefined locale) while date grouping uses Taipei; mismatch if device TZ != Taipei (v1 quirk).
- The `ts` minute-folding in v1 slices the UTC ISO string (`ts.slice(0,16)`), fine for folding but not for display.
- xp-* endpoints have no pagination metadata and no total; `limit` max 1000.
- `/xp-history/about` constants (cooldown table, tiers, 90 base, 30-day retention, silence-burst x10/x5/x2) otherwise match code (cooldownTable.js, diminishTier.js, config dormant_thunder gaps 86400000/21600000/3600000 => 24h/6h/1h, ChatExpEventsPrune.js:9).

---

## 4. Index of backend citations (quick lookup)
- Routes: src/router/api.js:74,85,113,137,138,140,141,357,458-461; auth mw src/middleware/validation.js:53-76,193-203; session src/service/AuthSessionService.js:5-12.
- Signin: src/controller/application/SigninController.js:6-50; src/service/SigninService.js:11,46-62,82-102,113-172,184-240,252-274; src/service/achievementPublicView.js:47-55,78; src/service/GachaService.js:289-305; balance src/model/princess/gacha/index.js:115-121.
- Prestige: src/controller/application/PrestigeController.js:3-92; src/service/PrestigeService.js:16,22-30,68-139,141-171,192-236,238-347,349-474; seeds/PrestigeTrialsSeeder.js, seeds/PrestigeBlessingsSeeder.js, seeds/ChatExpUnitSeeder.js:1-10; bin/TrialExpiryCheck.js:8-71; config/crontab.config.js:24-29; src/service/chatXp/pipeline.js:254,278,349.
- XP/weather: src/service/XpHistoryService.js:8-185; src/model/application/ChatExpEvent.js:45-62; src/controller/application/WeatherController.js:25-65; src/service/ChatWeatherService.js:46-123; bin/ChatExpEventsPrune.js:9-14; src/service/chatXp/{computeEventXp.js:15-67,cooldownTable.js,groupBonus.js,diminishTier.js,trialAndPermanent.js,perMsgXp.js,weatherEffects.js:19-46}; config/default.json:158-176+ (chat_level).
- Marked UNVERIFIED above: achievement rarity value set & field types; prod DB seed values (trial/blessing descriptions, chat_exp_unit); `ts`/BIGINT id JSON serialization shape; beforeTs format; LINE group summary fields; "permanent XP from events" claim; ?view=summary intended behavior; whether any other job prunes chat_exp_daily.
