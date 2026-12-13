# Spec: 自動化 pages (v1 -> v2 rebuild): /auto/settings, /auto/history, /auto/match

Source commit for v1: d7a60a52. Backend root: app/ (abbrev. `A/`). All backend paths are relative to /home/hanshino/workspace/redive_linebot/app/.
Everything below was checked against backend code unless marked UNVERIFIED.

## 0. Shared facts

### Routes / v1 files
| Route | v1 file | Router entry |
|---|---|---|
| /auto/settings | frontend/src/pages/AutoSettings/index.jsx | frontend/src/App.jsx:110 |
| /auto/history | frontend/src/pages/AutoHistory/index.jsx | App.jsx:111 |
| /auto/match | frontend/src/pages/AutoMatch/index.jsx | App.jsx:112 |
Shared service: frontend/src/services/autoPreference.js (settings + history), frontend/src/services/janken.js (getAutoMatchToday / getAutoMatchHistory). NavDrawer.jsx:107-109 lists all three ("自動設定", "今日自動配對", "自動行為紀錄"). The LINE command "自動設定" replies a Flex button opening LIFF path /auto/settings (A/src/controller/application/AutoPreferenceController.js:446-457).

### Auth / transport (applies to every endpoint)
- All endpoints are mounted at /api (A/server.js:54) with a rate limiter of 1000 req / 15 min / IP (server.js:20-25). Every endpoint here uses `verifyToken` (A/src/router/api.js:417-418, 438-452).
- verifyToken (A/src/middleware/validation.js:53-76): HttpOnly cookie session `redive_session`; sets req.profile = {userId, displayName, pictureUrl}. Responses: 401 `{message:"invalid token."}` (no cookie / unknown session), 503 `{message:"session store unavailable."}` (Redis down: do NOT log user out, retry), 403 `{message:"forbidden"}` on any non-GET whose Origin is not allowed (CSRF check, same-origin required).
- Controllers additionally return 401 `{error:"unauthenticated"}` if req.profile.userId missing (effectively unreachable) and 500 `{error:"internal_error"}` on any unexpected failure.
- v1 axios instance (frontend/src/services/api.js): withCredentials, 10 s timeout; 401 -> dispatch window event "auth:unauthorized" (LiffProvider handles); **403 -> dispatch "auth:forbidden" AND window.location.href="/" unless request config has skipForbiddenRedirect:true**. 
- All three pages: if not logged in (useLiff().loggedIn false) render AlertLogin and make no API calls. Each sets document.title ("自動設定" / "自動行為紀錄" / "今日自動配對").
- Subscription gating: every "enable" action requires the card **month_plus ("月卡 Plus")**. Seed A/seeds/SubscribeCardSeeder.js:14-21 gives month_plus effects auto_daily_gacha, auto_janken_fate, auto_janken_match, auto_world_boss; month/season cards have none of these (seeder :1-9). Migrations 20260923092351_create_month_plus_subscribe_card.js and 20260923132724_add_auto_world_boss.js write the same into prod. (Prod DB content itself UNVERIFIED, but migrations show Plus-only.) v1 copy "需要月卡/季卡" (ToggleRow default lockLabel) is therefore stale/wrong: only 月卡 Plus qualifies.
- Cron times (all Asia/Taipei): auto match 21:00 (A/config/crontab.config.js:113-120... entry period ["0","0","21"], timeZone Asia/Taipei); auto world boss 23:30 (crontab.config.js ~ period ["0","30","23"], timeZone Asia/Taipei); auto gacha 23:50 (A/config/default.json:273-276 autoGacha.schedule ["0","50","23"]; crontab entry "Auto Gacha" has no explicit timeZone in the entry, so tz is whatever the worker default is: UNVERIFIED whether it is Taipei; v1 copy says 23:50).

---------------------------------------------------------------------------------------------------

## 1. /auto/settings (自動設定)

### 1.1 What the user sees / can do
Header: title "訂閱者自動行為", one-line blurb (開啟後布丁會自動替你執行，可隨時關閉), a refresh icon button (re-fetches balance + quota; disabled while loading/saving), link button to /auto/history ("查看紀錄").

Part A, "aggregate" preferences (GET/PUT /api/auto-preference). Four toggle cards (FLAGS), each: title, description, Switch; locked chip when `entitlements[key]` false.
1. auto_daily_gacha "每日自動抽卡" - "每晚 23:50 自動幫你抽今日的公主池十連，結果會存進 LIFF 歷史頁".
   When ON and entitled and gacha_context present, a "抽卡模式" radio card appears directly below (4 options, see 1.5). Shows "今日預估配額 {daily_quota.total} 次；女神石餘額 {stone_balance} 顆". Per option cost line: free if cost 0 else "每次 X 石 × quota.total 次 ≈ Y 石". Europe option shows a warning "目前無歐洲活動，選擇後會自動視為普通抽" when `europe_banner_active` false. If selected mode's estimate (cost*total) > balance and cost>0: warning Alert "目前女神石不足以完成全天 N 次（需要 X 顆）。執行時不足會自動降為普通抽。" Non-blocking (user can still pick).
2. auto_janken_fate "猜拳自動出手 (被挑戰時)" - when @tagged for janken duel, system plays for you. Standard duels only (JankenService.js:716-717 doc; "arena" not called).
3. auto_janken_fate_with_bet "含賭注的猜拳也自動代打" - disabled while auto_janken_fate !== 1 (client-side dependsOn only; backend does not enforce, see 1.6). Description: bet is escrowed first; if stones insufficient, auto-play is abandoned (JankenService.js:730-742).
4. auto_world_boss "世界王自動攻擊" - daily 23:30 spends the remaining world-boss daily quota; picks lowest-remaining-HP round; no group announcement. lockLabel "月卡 Plus 專屬". When ON and entitled a "攻擊方式" radio card shows: standard "普通攻擊" / skill "技能攻擊" (skill falls back to standard when remaining quota < skill cost). Hints from world_boss_context: "每日攻擊額度 {daily_cost_limit}", "每次消耗 {cost}", "技能：{skill_name}（每次消耗 {skill_cost}）". world_boss_context may be null (page then shows fixed copy "二選一，之後隨時可以更改。").
Switch disabled when: saving, or dependency unmet, or (not entitled AND currently off). A not-entitled-but-ON switch stays operable so user can turn it OFF.

Part B, "月卡 Plus 自動猜拳" section (separate endpoints; embedded below a Divider on the same page): header + button to /auto/match ("今日結果"); warning Alert when `!eligible`; two independent switch cards; collapsible "規則說明" accordion (資格/配對/下注/結果 text); two dialogs.
- Switch 1 "參與每日自動配對" (match). State label: 關閉 / 已開啟 / 已開啟（暫停中）(enabled && !effective). Helper line: "訂閱目前無效，這個開關暫時不會生效" when enabled && !effective. Switch disabled when saving or (!eligible && !enabled).
  Turning ON opens a confirm dialog "開啟前請確認": opponents see your nickname + avatar; not UID/contact/group; results only in this page, no group notifications. Button "我同意" -> PUT {enabled:true, acknowledged:true}. Turning OFF: immediate PUT {enabled:false}, no dialog.
- Switch 2 "同意自動配對下注" (match-bet), independent of switch 1. Same state labels/disable rule. Turning ON opens dialog "同意下注並設定上限": explains min(both caps, both rank caps); either side insufficient stones => whole match is no-bet; opponent balance/cap never shown; numeric TextField "下注上限（女神石）" (prefilled with current cap). Confirm -> PUT {enabled:true, acknowledged:true, cap:Number}. Turning OFF: PUT {enabled:false} (cap omitted so stored cap is kept).
  When bet.enabled: inline cap TextField + "儲存上限" button (enabled only when draft differs from stored cap, and eligible); saves via PUT {enabled:true, acknowledged:true, cap}.
  Client cap validation (v1 validateCap): required; digits only (/^\d+$/); > 0; <= 4294967295. Server accepts 0..4294967295 but v1 required >0 to enable ("伺服器允許 0，但 0 不是能開啟的值").
Loading: skeletons; load failure: LoadError with retry (Part A and Part B each have their own loading/error state; Part B loads both GETs via Promise.all). Feedback: Snackbar 3 s (success "已更新" etc.).

Part A behaviour: optimistic update (set state immediately, roll back to previous state on failure). Part B: NOT optimistic; on failure UI keeps last server state.

### 1.2 API calls

**GET /api/auto-preference** (router api.js:450; controller AutoPreferenceController.js:226-247). No params. 200:
```json
{ "auto_daily_gacha":0|1, "auto_daily_gacha_mode":"normal|pickup|ensure|europe",
  "auto_janken_fate":0|1, "auto_janken_fate_with_bet":0|1,
  "auto_world_boss":0|1, "auto_world_boss_mode":"standard|skill",
  "entitlements": {"auto_daily_gacha":bool,"auto_janken_fate":bool,"auto_janken_fate_with_bet":bool,"auto_world_boss":bool},
  "gacha_context": {...}, "world_boss_context": {...}|null }
```
- loadPreference (:68-84): missing row -> all flags 0, modes normal/standard, **auto_world_boss = 1** (default ON; only a row with 0 is OFF, see :61-67 comment, migration 20260923132724). Invalid mode strings coerce to default.
- entitlements (:47-59): via SubscriptionService.hasEffect(userId, effect) (A/src/service/SubscriptionService.js:41-70): any currently active card (start_at <= now < end_at) whose effects contain that type. with_bet shares the auto_janken_fate effect. Note: only 3 effects are queried, auto_janken_match is NOT here (match uses its own eligibility, see 1.2 match endpoints).
- gacha_context (:178-196): {stone_balance:number, daily_quota:{total,used,remaining}, costs:{normal:0,pickup:1500,ensure:3000,europe:<banner.cost if >0 else 10000>}, europe_banner_active:boolean}. Cost constants: A/config/default.json:266-268 (gacha.pick_up_cost 1500, ensure_cost 3000, europe_cost 10000), A/src/service/GachaService.js:32-53 resolveCost. Quota: GachaService.js:375-391 getRemainingDailyQuota: total = gacha.daily_limit (default.json:263 = 1) + sum of un-superseded active cards' gacha_times (month 1, season 2, month_plus 2 per seed); used = today's GachaRecord count (server-local day).
- world_boss_context (:205-222): {daily_cost_limit (default.json:21-22 = 100), standard_cost, skill_cost, skill_name}; computed by WorldBossAttackService.resolveCosts (A/src/service/WorldBossAttackService.js:71-78) incl. equipment cost_reduction; whole context is null if it throws (:235 .catch(()=>null)).
- Errors: 401/403/503 per section 0; 500 internal_error.

**PUT /api/auto-preference** (api.js:451; controller :249-347). Body (all optional): any of auto_daily_gacha, auto_janken_fate, auto_janken_fate_with_bet, auto_world_boss (true/1/"1" => 1 else 0; null/undefined ignored), auto_daily_gacha_mode, auto_world_boss_mode.
- 400 `{error:"invalid_mode", field:"auto_daily_gacha_mode"|"auto_world_boss_mode"}` for values outside {normal,pickup,ensure,europe} / {standard,skill} (:262-274).
- Empty body (no recognised field) => behaves like GET (:275-292).
- **403 `{error:"entitlement_missing", field:<flag>}`** if any flag set to 1 without the effect (:294-299). Only checks flags (not modes): you can change a mode without entitlement; turning flags OFF never needs entitlement.
- No dependency enforcement (with_bet may be 1 while auto_janken_fate 0; backend allows).
- Success: 200 same shape as GET (entitlements from the check; contexts refreshed) (:332-342). Upsert is COALESCE-based (:301-330) so only provided fields change.

**GET /api/auto-preference/match** (api.js:438; controller :105-119, matchView :91-103) and **GET /api/auto-preference/match-bet** (api.js:441-444). 200:
```json
{ "preference":"match"|"match_bet", "eligible":bool, "enabled":bool, "effective":bool, "generation":number, "cap":number /* match_bet only */ }
```
eligible = has an active month_plus subscription now (SubscribeUser.js:6 ELIGIBLE_AUTO_MATCH_CARD_KEYS=["month_plus"], :36-47 hasActiveAutoMatchAt). effective = eligible && enabled. cap is Number(db||0): **never null; unset reads as 0** (so v1's capToDraft null branch never triggers; an unset cap pre-fills "0" in the dialog, which fails v1's >0 validation until edited). generation is a counter bumped on each off->on transition (:153-156), used server-side to invalidate stale manifest consent (JankenAutoMatchmakingService.js ~:237-262); UI does not need it.

**PUT /api/auto-preference/match** and **PUT /api/auto-preference/match-bet** (api.js:439, 446-449; controller :121-172). Body: {enabled:boolean (required), acknowledged?:boolean, cap?:number (match-bet only)}.
- 400 `{error:"invalid_type", field:"enabled"}` if enabled not boolean (:125-127).
- 400 `{error:"acknowledgement_required", field:"acknowledged"}` if enabled:true without acknowledged:true (:128-130). Disabling needs no ack.
- 400 `{error:"invalid_cap", field:"cap"}` if cap provided and (not safe integer || <0 || >4294967295) (:131-137, MAX at :34).
- 404 `{error:"user_not_found"}` if no row in table user for this LINE id (:141-142, :166). (v1 had no special handling => generic error toast.)
- **403 `{error:"subscription_required"}`** if enabled:true and no active month_plus (:147). Disabling always allowed even when not eligible.
- 200: the same view as the GETs (fresh row). cap is only updated when provided; disabling without cap preserves old cap.
- Whole thing is one DB transaction with row locks (:140-165).

### 1.3 Mutations, side effects, confirmations
- Toggling flags / modes: no stone spend at toggle time, but costs occur later: mode pickup/ensure/europe spend stones at 23:50 (per round; see 1.6). UI cost estimate is advisory. No confirm dialog in v1 for gacha mode; consider a confirm/notice when picking a paid mode (design decision).
- auto_janken_fate_with_bet: later auto-escrows stones into bet duels (JankenService.js:730-742).
- Enabling match: confirm dialog (privacy ack) required by backend (acknowledged:true). Enabling match-bet: confirm dialog + cap required by v1 (backend: ack required, cap optional). Changing cap while enabled re-sends acknowledged:true.
- Effects of match-bet when a match runs at 21:00: real stone transfer (bet = min(both caps, both rank caps), min bet 10; fee 10%; see 3.6). Irreversible once settled; no refund.
- Turning off is instant and unconfirmed. Re-enabling later bumps generation => requires fresh ack.

### 1.4 Error handling the UI must cover
- Initial GET failure (Part A): error state + retry; v1 explicitly does NOT show the hardcoded all-off defaults as if real. Snack "讀取偏好失敗，請稍後再試".
- PUT /auto-preference failure: rollback + snack. 403 entitlement_missing: v1 intended warning snack with per-flag lockMessage ("此功能需要月卡 Plus" for world boss, "此功能需要月卡/季卡訂閱" otherwise). **v1 bug: the request did not pass skipForbiddenRedirect, so the shared axios interceptor redirects the whole app to "/" on this 403 and the snack never appears.** Same for subscription_required (403) on the match PUTs. The v2 client must opt out of the generic 403 redirect for these calls. (Reachable only via race/expired subscription since locked switches are disabled client-side.)
- Match PUT mapping (v1 putErrorMessage): subscription_required -> warning "需要有效的月卡 Plus 才能開啟"; invalid_cap -> warning "下注上限格式不正確，尚未儲存"; else error "更新失敗，請稍後再試". Also handle acknowledgement_required (should be impossible from UI), invalid_type, user_not_found (404).
- Part B GET failure: separate LoadError with retry.

### 1.5 TypeScript
```ts
type GachaMode = "normal" | "pickup" | "ensure" | "europe";
type WorldBossMode = "standard" | "skill";

interface AutoPreference {
  auto_daily_gacha: 0 | 1;
  auto_daily_gacha_mode: GachaMode;
  auto_janken_fate: 0 | 1;
  auto_janken_fate_with_bet: 0 | 1;
  auto_world_boss: 0 | 1;              // defaults to 1 when no DB row
  auto_world_boss_mode: WorldBossMode;
  entitlements: {
    auto_daily_gacha: boolean;
    auto_janken_fate: boolean;
    auto_janken_fate_with_bet: boolean;
    auto_world_boss: boolean;
  };
  gacha_context: {
    stone_balance: number;
    daily_quota: { total: number; used: number; remaining: number };
    costs: Record<GachaMode, number>;  // normal is always 0
    europe_banner_active: boolean;
  };
  world_boss_context: {
    daily_cost_limit: number;
    standard_cost: number;
    skill_cost: number;
    skill_name: string;
  } | null;
}
type AutoPreferencePatch = Partial<{
  auto_daily_gacha: 0 | 1 | boolean; auto_janken_fate: 0 | 1 | boolean;
  auto_janken_fate_with_bet: 0 | 1 | boolean; auto_world_boss: 0 | 1 | boolean;
  auto_daily_gacha_mode: GachaMode; auto_world_boss_mode: WorldBossMode;
}>;

interface MatchPreference { preference: "match"; eligible: boolean; enabled: boolean; effective: boolean; generation: number }
interface MatchBetPreference { preference: "match_bet"; eligible: boolean; enabled: boolean; effective: boolean; generation: number; cap: number }
type MatchPutBody = { enabled: false } | { enabled: true; acknowledged: true };
type MatchBetPutBody = { enabled: false; cap?: number } | { enabled: true; acknowledged: true; cap?: number };

type AutoPrefError =
  | { error: "invalid_mode"; field: string }
  | { error: "entitlement_missing"; field: string }        // 403 PUT /auto-preference
  | { error: "invalid_type" | "acknowledgement_required" | "invalid_cap"; field: string } // 400 match PUTs
  | { error: "subscription_required" | "user_not_found" | "unauthenticated" | "internal_error" };
```

### 1.6 Surprises / business rules
- Gacha mode semantics (executed by A/bin/AutoGacha.js): mode normal free; pickup 1500/round; ensure 3000/round (last pull guaranteed 3-star); europe banner cost (default 10000/round, 3-star-only pool). Runs "quota.remaining" rounds (each round = one 十連 per v1 copy); before each paid round the balance is re-read, and if stones < cost that round silently downgrades to normal and fallback_reason="insufficient_stone" (AutoGacha.js:148-164, esp. 157). If europe chosen and no active europe banner the whole day downgrades to normal with "europe_unavailable" (:116-119). So the UI estimate "cost x total" is a ceiling, and the "不足" warning is advisory.
- Cron skips the user with status "skipped" and error "already_pulled" if quota.remaining==0, or "subscription_expired_between_load_and_draw" (AutoGacha.js:123-142). Quota used count is also consumed by manual draws.
- auto_world_boss default-ON quirk: a non-subscriber with no row reads auto_world_boss=1 and entitlements.auto_world_boss=false. v1 renders it as locked-but-ON (switch operable only to turn OFF). Cron additionally requires the effect (AutoWorldBossAttack.js:73-90, COALESCE(uap.auto_world_boss,1)=1 AND effect present), so nothing runs. Design the lock state accordingly (show locked/off rather than "on").
- World boss auto run (A/bin/AutoWorldBossAttack.js): attack loop capped by daily_cost_limit (:151-154); each iteration stops when remaining < standardCost; uses skill only when mode=skill AND remaining >= skillCost else standard (:166-169). Re-checks entitlement just before attacking (:123-131). Targets lowest-current_hp uncleared round (:100-107). These attacks do NOT appear in /api/auto-history (only gacha and janken fate do).
- Janken auto-fate (JankenService.js:733-761): requires pref.auto_janken_fate===1 AND active effect; betAmount>0 requires with_bet===1 and successful escrow, else reason bet_auto_fate_not_opted_in / insufficient_funds_for_bet and NO auto play. Writes janken_auto_fate_log {match_id,user_id,role,choice} shown on history page.
- auto_match uses a separate effect name auto_janken_match in seed but eligibility check is by card key month_plus (SubscribeUser.js:6), not by effect. Entitlement for match is exposed only via `eligible` on the match endpoints.
- Match switch semantic: enabling match-bet does NOT enable match; match "enabled" without "bet" = free participation (no stones at risk).
- Subscription expiry: enabled stays true but `effective` false ("暫停中"); renewal without gap restores it (v1 rule text: 不中斷續期會保留原本的開關).
- Dead-ish: v1 PUT body type allowed booleans; v1 always sent 0/1.
- v1 FLAGS lockMessage default "此功能需要月卡/季卡訂閱" is wrong (see section 0).
- UNVERIFIED: whether AutoGacha cron runs in Asia/Taipei timezone (the crontab entry has no timeZone key; worker default not checked).

---------------------------------------------------------------------------------------------------

## 2. /auto/history (自動行為紀錄)

### 2.1 What the user sees / can do
Read-only list. Header "自動行為紀錄". No filters, no tabs, no pagination, no mutations. v1 always requests limit=30, type=all.
- Loading: 4 skeleton rows. Error: LoadError "無法載入自動行為紀錄，請檢查網路後再試一次。" + retry (explicitly distinct from empty). Empty: "尚無自動行為紀錄".
- Items grouped by local calendar day of occurred_at (YYYY-MM-DD in browser TZ), in server order (newest first). Each card: icon by type; title "每日自動抽卡" (gacha) or "猜拳自動出手" (janken); summary line; status chip.
- Status chip labels: success 成功, failed 失敗, skipped 略過, submitted 已送出 (outlined style), other -> raw.
- Gacha summary line: parts "{rareCount[3]} 彩" / "{[2]} 金" / "{[1]} 銀" / "新角 {newCharactersCount}" joined " / "; if summary.error -> "(error)" (raw backend string); if no parts "（無詳細資料）".
- Gacha mode badge: from reward_summary.mode_breakdown render "{label} ×{n}" joined " + " for n>0 (labels normal 普通, pickup 消耗抽, ensure 保證, europe 歐洲); if reward_summary.fallback_reason show a "降級" chip plus visible text: europe_unavailable -> "歐洲活動結束，已改為普通抽。"; insufficient_stone -> "女神石不足，部份輪次改為普通抽。" (other values shown raw). Old logs lacking mode_breakdown show no badge.
- Janken summary line: "{ROLE upper} 代出 ✊/🖐️/✌️" (role p1/p2, choice rock/paper/scissors).
(Items link nowhere; the settings page links here.)

### 2.2 API
**GET /api/auto-history?limit=30&type=all** (api.js:452; controller AutoPreferenceController.js:354-429). Query: type = all|gacha|janken (default all, lower-cased; any other value returns empty items), limit int clamp 1..100 default 30 (:32-33, :359-364). Behaviour: queries up to `limit` newest rows from auto_gacha_job_log (by created_at desc) and from janken_auto_fate_log (by submitted_at desc), merges, sorts by occurred_at desc, slices to limit (:418-424). 200:
```json
{ "items":[ ...], "limit":30, "type":"all" }
```
Gacha item (:383-394): {type:"gacha", occurred_at: created_at (ISO string via JSON), status:"success"|"failed"|"skipped", summary:{run_date, pulls_made, reward_summary: object|null, error: string|null, duration_ms}}. status values come from bin/AutoGacha.js (success :166-177, skipped :123-142, failed :178-188).
reward_summary (written by AutoGacha.js:214-233 summarizeAggregate): {rareCount:{"1"?:n,"2"?:n,"3"?:n}, newCharactersCount, godStoneCost, repeatReward, rounds, quota_total, mode_requested?, mode_breakdown?:{normal,pickup,ensure,europe}, fallback_reason?: "europe_unavailable"|"insufficient_stone"|null}. Only present on status "success"; null on skipped/failed.
error strings: skipped -> "already_pulled" | "subscription_expired_between_load_and_draw"; failed -> raw exception message sliced to 255 chars (AutoGacha.js:178-188) (internal text: do not show raw; map to a generic label).
Janken item (:404-414): {type:"janken", occurred_at: submitted_at, status:"submitted" (hard-coded), summary:{match_id, role:"p1"|"p2", choice:"rock"|"paper"|"scissors"}}.
Errors: 401/403/503 per section 0; 500 internal_error.

### 2.3 Mutations: none.

### 2.4 TypeScript
```ts
type AutoHistoryType = "all" | "gacha" | "janken";
interface GachaRewardSummary {
  rareCount: { "1"?: number; "2"?: number; "3"?: number };
  newCharactersCount: number;
  godStoneCost: number; repeatReward: number; rounds: number; quota_total: number;
  mode_requested?: GachaMode;
  mode_breakdown?: Partial<Record<GachaMode, number>>;
  fallback_reason?: "europe_unavailable" | "insufficient_stone" | null;
}
interface AutoGachaHistoryItem {
  type: "gacha"; occurred_at: string;
  status: "success" | "failed" | "skipped";
  summary: { run_date: string; pulls_made: number; reward_summary: GachaRewardSummary | null; error: string | null; duration_ms: number | null };
}
interface AutoJankenHistoryItem {
  type: "janken"; occurred_at: string; status: "submitted";
  summary: { match_id: string; role: "p1" | "p2"; choice: "rock" | "paper" | "scissors" };
}
type AutoHistoryItem = AutoGachaHistoryItem | AutoJankenHistoryItem;
interface AutoHistoryResponse { items: AutoHistoryItem[]; limit: number; type: AutoHistoryType }
```

### 2.5 Surprises
- Auto world boss attacks and auto-match results are NOT in this feed (match results live in /auto/match). 
- The janken fate row records only the submitted choice, not the result.
- run_date for gacha (summary.run_date) is a DATE; occurred_at is the log row's created_at (upsert, so re-running the same day updates the row but created_at keeps its original value, UNVERIFIED for column ON UPDATE behaviour).
- Per-type limit is applied before merge, so with type=all the effective list is always the newest `limit` of the union (correct), but a user who only has janken rows still gets them.
- Backend never returns a total / cursor; no pagination exists.

---------------------------------------------------------------------------------------------------

## 3. /auto/match (今日自動配對)

### 3.1 What the user sees / can do
Header "今日自動配對" ("每天台灣時間 21:00 全站配對一次，結果只在這裡顯示。") with link button to /auto/settings ("設定"). Then "今日結果" card, a caption "結果只在這個頁面查看，不會發送群組通知。", then "歷史紀錄" card. No mutations on this page.

Today card (GET today), keyed by `status:reason`:
- status "completed" with match -> MatchCard: result chip (勝/負/平手) + chip "{run_date} 21:00"; headline (你贏了這一場 / 這一場輸了 / 平手); two columns "我" (my hand) vs opponent (avatar, name, hand; name "unknown" or empty shown as "未知玩家"); meta rows: 下注 (bet>0: "雙方同意 · N 女神石", else "本場不下注（雙方未都同意，或女神石不足）"), 手續費 (if bet>0 and fee>0), ELO "+N" (only if eloChange != null, i.e. win), 中斷連勝 "N 連勝" (if streakBroken != null), 懸賞 N 女神石 (if bountyWon > 0), 對手資訊 "僅顯示暱稱與頭像"; footnote (bet: "結算沿用手動對戰的同一套規則，沒有額外費率或加成。"; else "不下注的場次不更新 ELO、連勝與懸賞。"). Hands: rock ✊ 石頭, paper 🖐️ 布, scissors ✌️ 剪刀.
- not_executed:waiting_for_schedule -> chip 等待中, "今晚 21:00 配對", live hh:mm:ss countdown to next 21:00 Taipei (client-computed, 1 s tick), rules text (每人每天最多一場, 不佔用手動猜拳場數, 雙方出拳由系統隨機決定).
- not_executed:run_not_executed -> 未執行 "今日未執行": run for today did not happen; nobody paired; no charge; not made up; next run tomorrow 21:00.
- not_executed:not_in_run -> 未納入 "今天沒有被排入配對".
- not_executed:not_participating -> 未參與 "尚未參與自動配對" + CTA button to /auto/settings ("前往自動設定").
- bye:no_opponent -> 輪空: no opponent, no stone charge, no record; next day priority.
- failed:match_failed -> 未完成: matched but match failed, no charge, no make-up, still counts as today's slot.
- failed:not_started -> 尚無結算 "尚無完成的結算結果" (deliberately neutral: could be in-progress or crash; copy must not claim either).
- failed:result_unavailable -> 暫無資料 (settlement row unreadable now; come back later).
- failed:invalid_manifest_status -> 狀態異常.
- Any other combo (or completed without match) -> UnknownStateCard "目前無法顯示今天的狀態".
Loading skeleton; error: LoadError "無法讀取今日自動配對結果..." + retry (reload).

History card (GET history), independent loading/error with its own retry. Hides the entry whose run_date equals today's run_date (already shown above). Empty: "還沒有過往紀錄". Row = date "MM/DD（週）" (run_date parsed as UTC to avoid TZ shift); completed rows: opponent avatar+name, "我 {hand} vs {hand}", result chip, bet net text (win: "+{bet-fee}" green; lose: "−{bet}" red; draw: "退回"; no text when bet 0; bounty excluded); non-completed rows: one-line text (輪空 "沒有配到對手，不扣女神石"; failed:match_failed "這一場沒有完成，不扣女神石"; not_started "這一場沒有可顯示的結算結果"; result_unavailable "結算資料暫時讀不到"; invalid_manifest_status "這一場的狀態無法判讀") + outlined chip; unknown combo -> "這一場的狀態無法顯示" / chip "未知".

### 3.2 API
**GET /api/janken/auto-match/today** (api.js:413-418 sets Cache-Control:no-store on this prefix; controller A/src/controller/application/JankenAutoMatchController.js:112-122, logic getTodayResult :95-110). No params. 200 `{run_date:"YYYY-MM-DD" (Taipei date, util/date.js toUtc8Date), status, reason, match}` (response() :15-17).
Decision order (:95-110):
1. participant row exists for (user, run_date) -> map participant.status (:80-93): completed -> completedResult (below); bye -> {bye, no_opponent}; failed -> {failed, match_failed}; not_started -> {failed, not_started}; anything else -> {failed, invalid_manifest_status}.
2. else a run row exists for today -> {not_executed, not_in_run}.
3. else if the user is not currently participating (auto_match_enabled===1 AND active month_plus, :19-29) -> {not_executed, not_participating}.
4. else Taipei hour < 21 -> {not_executed, waiting_for_schedule}; else {not_executed, run_not_executed}.
Quirk: **after the 21:00 run exists, a user who never opted in sees not_in_run (not not_participating)**; not_participating only appears before today's run row exists. v1 copy for not_in_run says "你沒有在這一次的名單裡" which is true but doesn't mention opt-in; the v2 UI may want to also use GET /auto-preference/match.enabled to pick the CTA. Also during the run window the status can be failed:not_started if the manifest row exists but settlement hasn't happened yet.
completedResult (:31-78): reads janken_records (source AUTO) + janken_result for own result; if either missing or result code unknown -> {failed, result_unavailable}. match = {result:"win"|"lose"|"draw", choice, opponentChoice (p1/p2 mapped by participant.role), occurredAt (record.created_at), settlement:{betAmount, fee, eloChange, streakBroken, bountyWon}, opponent:{displayName ("unknown" if profile missing), pictureUrl|null}}.
Settlement field rules: betAmount = bet_amount||0 (0 => no bet); fee = bet_fee||0; **eloChange only on win and only if stored (loser ELO never returned; null otherwise)** (:67-69); streakBroken = loser's previous streak, stored only when > 0 (JankenService.js:630-636) so non-null means >=1 and it is the **opponent's/loser's streak broken, only populated on rows the winner sees? UNVERIFIED which side's perspective**: the DB column is match-level (one value per record), and the controller returns it to BOTH players unchanged (:70). v1 labelled it "中斷連勝" for whichever player views it, so a loser can see "中斷連勝 N" meaning their own broken streak, a winner sees the opponent's broken streak. bountyWon = bounty_won only when result==="win" else 0 (:71).

**GET /api/janken/auto-match/history?limit=30** (api.js:418; controller :123-151). limit: string param, Number(), truncated, clamped 1..60, default 30 (also default when non-numeric/empty) (:127-132). Rows from janken_auto_match_participant WHERE user_id ORDER BY run_date DESC LIMIT n (JankenAutoMatchParticipant.js:61-63) -> each via resultForParticipant. 200 `{items:[{run_date, status, reason, match}]}` (same item shape as today; no not_executed items since only participant rows exist). v1 called it with default 30. History includes today's entry when a participant row exists (v1 filters it client-side).
Errors: 401/403/503 per section 0; 500 internal_error.

### 3.3 Mutations: none on this page. (Consequences of the 21:00 job: stones may be moved when both parties consented; see 3.6.)

### 3.4 Error handling
Two independent fetches, each with Retry. No special status codes beyond auth/500. v1 treats any failure as generic.

### 3.5 TypeScript
```ts
type Hand = "rock" | "paper" | "scissors";
type MatchResult = "win" | "lose" | "draw";
interface AutoMatchSettlement {
  betAmount: number;            // 0 => no bet
  fee: number;
  eloChange: number | null;     // non-null only for a win
  streakBroken: number | null;  // null or >= 1
  bountyWon: number;            // 0 unless win
}
interface AutoMatchDetail {
  result: MatchResult;
  choice: Hand;
  opponentChoice: Hand;
  occurredAt: string;
  settlement: AutoMatchSettlement;
  opponent: { displayName: string /* "unknown" if profile missing */; pictureUrl: string | null };
}
type AutoMatchState =
  | { status: "completed"; reason: null; match: AutoMatchDetail }
  | { status: "bye"; reason: "no_opponent"; match: null }
  | { status: "failed"; reason: "match_failed" | "not_started" | "result_unavailable" | "invalid_manifest_status"; match: null }
  | { status: "not_executed"; reason: "waiting_for_schedule" | "run_not_executed" | "not_in_run" | "not_participating"; match: null };
type AutoMatchToday = { run_date: string } & AutoMatchState;
// history items: same minus the not_executed variant
type AutoMatchHistoryItem = { run_date: string } & Exclude<AutoMatchState, { status: "not_executed" }>;
interface AutoMatchHistoryResponse { items: AutoMatchHistoryItem[] }
```

### 3.6 Business rules / surprises (where defined)
- Schedule: daily 21:00 Asia/Taipei (A/config/crontab.config.js, entry "Auto Janken Matchmaking"). Max one auto match per user per day, independent of manual janken quota; both hands random (v1 copy; system-chosen hands in manifest, JankenAutoMatchParticipant.js:13-18 "manifest immutable"). Yesterday's bye users get pairing priority (JankenAutoMatchmakingService.js:12, :165-166). Bye is terminal and costs nothing.
- Betting: bet only if BOTH sides have bet consent (participant.bet_enabled and current pref enabled and generation matches) -> candidate = min(both caps); if < minAmount (config minigame.janken.bet.minAmount = 10; default.json:69 and :104 both 10; which block is "minigame.janken" not disambiguated) it becomes 0 (JankenAutoMatchmakingService.js ~:237-262). v1 copy also says capped by both players' rank cap (maxAmountByRank beginner 50k ... legend 1M, default.json:105-111) and fee 10% (feeRate 0.1 at :71/:112); the rank cap/insufficient-stone downgrade code path is in the settlement (JankenService), only the min(cap) part was line-verified here. Insufficient stone on either side -> no bet (v1 copy; settlement downgrade UNVERIFIED line-level).
- Consent revoked or subscription expired between manifest creation and execution -> that match ends without settlement (`participation_revoked:p1|p2`, JankenAutoMatchmakingService.js ~:248-251) which surfaces to the user as failed:match_failed (marking via markFailed; mapping is inferred, UNVERIFIED end-to-end).
- Display rule from v1: bet net = win: bet - fee; lose: -bet; draw: refunded. Bounty shown separately. Whether winner's payout net is exactly bet-fee: UNVERIFIED in JankenService payout code (taken from v1 comment).
- No push/group notification for results (project rule: no LINE Push); results visible only here (outbox drainer only delivers achievement events: crontab entry "Janken Auto Match Outbox Drainer").
- A/src/controller/application/JankenAutoMatchController.js:67-69 comment: loser ELO is intentionally not returned (not symmetric).
- Opponent privacy: only displayName + pictureUrl are returned; no UID.
- Client countdown uses the browser clock to compute Taipei time (+480 min); server decides the state, so a clock-skewed client could show a countdown while the server already says run_not_executed; refetch at 21:00 is not done in v1 (no polling) - consider refetching when countdown hits 0.

---------------------------------------------------------------------------------------------------
## 4. Cross-page endpoint checklist
| Method + path | Verified at | Used by |
|---|---|---|
| GET /api/auto-preference | api.js:450 / AutoPreferenceController.js:226 | settings |
| PUT /api/auto-preference | api.js:451 / :249 | settings |
| GET /api/auto-preference/match | api.js:438 / :349,:105 | settings |
| PUT /api/auto-preference/match | api.js:439 / :350,:121 | settings |
| GET /api/auto-preference/match-bet | api.js:441-444 / :351 | settings |
| PUT /api/auto-preference/match-bet | api.js:446-449 / :352 | settings |
| GET /api/auto-history | api.js:452 / :354 | history |
| GET /api/janken/auto-match/today | api.js:417 / JankenAutoMatchController.js:113 | match |
| GET /api/janken/auto-match/history | api.js:418 / :123 | match |
No v1-called endpoint is missing from the backend. No dead backend endpoints in this group (all 9 are used). Unused-by-UI backend field: `generation`. The "自動設定" LINE command exists at AutoPreferenceController.js:446.
