---
name: add-achievement
description: Guide for adding new achievements to the achievement system. Use this skill whenever the user mentions adding, creating, or defining new achievements, unlock conditions, achievement categories, mention-based triggers, or unlock notifications. Also applies when discussing new event types that should trigger achievement progress, or when configuring a reply message to be sent back to chat on unlock.
---

# Add Achievement to the System

This project has a fully built achievement engine with event-driven evaluation, progress tracking, and automatic unlock + reward distribution. Adding a new achievement touches 2-4 files depending on scope.

## Architecture Overview

```
Business Logic (e.g. GachaController)
  → AchievementEngineService.evaluate(userId, eventType, context)
    → EVENT_ACHIEVEMENT_MAP[eventType] → list of achievement keys to check
      → ACHIEVEMENT_STRATEGY[key] → calculate new progress value
        → if progress >= target_value → unlock + reward stones
```

Key files:

- `app/src/service/achievement/AchievementEngineService.ts` — Event mapping, strategies, evaluate/unlock logic
- `app/migrations/` — Achievement definitions (seed data)
- `frontend/src/pages/Achievements/index.tsx` — Category icons (only for a new category)

## Without code: a row with `condition.event`

When the event already carries the value, the row alone is enough: no key in the engine, and no secret key or threshold in git. `condition` is `{"event", "metric", ...}`:

| `metric`         | Progress                                                   | Extra fields       |
| ---------------- | ---------------------------------------------------------- | ------------------ |
| `streak`/`total` | the context's `streak` / `total`, as it is now             | none               |
| `full_month`     | done when the context's `fullMonth` is set                 | `month` (optional) |
| `best`           | the highest number seen in the context field, rounded down | `contextKey`       |

Examples: `gacha_pull` + `uniqueCount`, `raid_strike` + `dayPoints`, `raid_event_settled` + `fullAttendance`. `availableFrom` (YYYY-MM-DD) hides the row until that day.

## Step-by-Step: Adding a New Achievement

### Step 1: Create a migration for the achievement definition

Use `yarn knex migrate:make` to create the migration file (never write migration files manually):

```bash
cd app && yarn knex migrate:make add_achievement_<key>
```

The migration inserts into the `achievements` table:

```js
exports.up = async function (knex) {
  // Look up the category ID
  const category = await knex("achievement_categories").where({ key: "<category_key>" }).first();

  await knex("achievements").insert({
    category_id: category.id,
    key: "<unique_key>",           // e.g. "purchase_monthly_card"
    name: "<display_name>",        // e.g. "月卡支持者"
    description: "<description>",  // e.g. "購買月卡"
    icon: "<emoji>",               // e.g. "💳"
    type: "<type>",                // milestone | hidden | challenge | social
    rarity: <0-3>,                 // 0=普通, 1=稀有, 2=史詩, 3=傳說
    target_value: <number>,        // how many times / what threshold to unlock
    reward_stones: <number>,       // goddess stones reward
    order: <number>,               // display order within category

    // --- Optional: condition JSON for strategies that need per-achievement config
    //     (mention_keyword is the primary user). Omit if strategy doesn't read it.
    condition: JSON.stringify({ /* strategy-specific shape */ }),

    // --- Optional: send a chat reply when this achievement unlocks
    notify_on_unlock: true,              // default false → silent unlock (logs only)
    notify_message: "<template or null>" // null → use default template
  });
};

exports.down = async function (knex) {
  await knex("achievements").where({ key: "<unique_key>" }).delete();
};
```

If a new **category** is needed (rare), also insert into `achievement_categories`:

```js
await knex("achievement_categories").insert({
  key: "<key>", name: "<name>", icon: "<emoji>", order: <number>
});
```

Existing categories: `chat`, `gacha`, `janken`, `world_boss`, `social`, `subscribe`, `race`, `market`

### Step 2: Register the event mapping in AchievementEngineService.ts

In `EVENT_ACHIEVEMENT_MAP`, either add the achievement key to an existing event type, or create a new event type:

```js
const EVENT_ACHIEVEMENT_MAP = {
  // ... existing mappings ...
  purchase: ["purchase_monthly_card"], // new event type
};
```

### Step 3: Define the progress strategy

In `ACHIEVEMENT_STRATEGY`, define how progress is calculated. Choose from built-in strategies:

| Strategy         | Use When                                           | Example                              |
| ---------------- | -------------------------------------------------- | ------------------------------------ |
| `instant`        | One-time trigger, immediately unlocks              | First purchase, first kill           |
| `increment`      | Count occurrences                                  | Buy N times, win N matches           |
| `contextValue`   | Progress comes from external data                  | Level reached, unique count          |
| `threshold`      | Context value must exceed a minimum                | Score >= 100 in one game             |
| `timeWindow`     | Must happen during specific hours                  | Action between 3-4 AM                |
| `mentionKeyword` | @mention a target userId, optionally with keywords | Greet an admin; touch a specific god |

```js
const ACHIEVEMENT_STRATEGY = {
  // ... existing strategies ...
  purchase_monthly_card: instant,
};
```

For custom logic, write a plain function:

```js
  // Return the new progress value
  some_complex_achievement: (currentValue, achievement, context) =>
    context["someCondition"] ? achievement.target_value : currentValue,
```

### Step 4: Call evaluate() from business logic

In the relevant controller or service, add the fire-and-forget call:

```js
import * as AchievementEngineService from "../achievement/AchievementEngineService"; // path from app/src/service/<domain>/

// After the action completes:
void AchievementEngineService.evaluate(userId, "purchase", {/* optional context */});
```

The `context` object passes extra data that strategies might need (e.g. `{ streak: 5 }`, `{ level: 10 }`, `{ uniqueCount: 50 }`).

**evaluate() is fire-and-forget** — it catches all errors internally and logs them. It won't break the calling feature if something goes wrong.

### Step 5 (Optional): Add a category icon

The page shows one icon per category, not per achievement. Only when a new category was created, add its lucide icon to `CATEGORY_ICONS` in `frontend/src/pages/Achievements/index.tsx`. Without one, the page falls back to `MedalIcon`.

### Step 6 (Optional): Batch evaluation

If the achievement can be retroactively checked for existing users (e.g. "registered 30+ days ago"), add batch logic in `batchEvaluate()` in `AchievementEngineService.ts`. This runs as a cron job.

## References (read only when the case applies)

- `references/mention-keyword.md` — read when the achievement is triggered by @mentioning a user (event type `mention_keyword`): `condition` schema (`mentionTargetUserIds` / `keywords`, AND semantics), when to leave keywords empty, two example migrations, and the two-line engine wiring. No controller call is needed for these.
- `references/unlock-notifications.md` — read when the achievement should reply in chat on unlock (`notify_on_unlock: true`) or when adding `evaluate()` to a call site that has a bot `context`: template placeholders, default templates, the `notifyUnlocks` call-site pattern, and the 5-message reply cap.
- `references/types-rarity-tracked-sets.md` — read when choosing `type` / `rarity` / `reward_stones` for the migration, or when the achievement counts unique items (`tracked_groups` / `tracked_features`).

## Checklist

Before finishing, verify:

- [ ] Migration created via `yarn knex migrate:make` (not manually)
- [ ] Achievement key is unique across all achievements
- [ ] Event type added to `EVENT_ACHIEVEMENT_MAP`
- [ ] Strategy defined in `ACHIEVEMENT_STRATEGY`
- [ ] `evaluate()` called from the relevant business logic (skip for `mention_keyword` — `statistics.ts` dispatches it automatically)
- [ ] If `condition` is needed, `JSON.stringify(...)` the object before insert
- [ ] If `notify_on_unlock: true`, confirm the relevant call site destructures `{ unlocked }` and calls `notifyUnlocks(context, userId, unlocked)` from `app/src/controller/common/unlockNotice.ts` (already wired for `statistics.ts`, gacha, janken, subscribe, coupon, race, market)
- [ ] Migration runs cleanly: `cd app && yarn migrate`
- [ ] (Optional) Icon mapped in `CATEGORY_ICONS` for a new category
- [ ] (Optional) Batch evaluation added if retroactive check is needed
