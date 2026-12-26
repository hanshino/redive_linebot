# Unlock Notifications (`notify_on_unlock`)

Select achievements can send a reply back to the chat where the unlock was triggered, via the native bot's batched reply queue (batched into the same `reply` call as other messages).

### How to enable

Set two columns on the achievement row:

- `notify_on_unlock: true` (default `false` → silent, logs only)
- `notify_message: "<template>"` (or `null` to use the default template)

### Template placeholders

Supported in custom `notify_message`:

- `{user}` — the unlocker's `display_name` (falls back to literal `"玩家"` if missing)
- `{name}` — achievement name
- `{icon}` — achievement icon
- `{reward}` — reward stone count as integer

Repeated placeholders are replaced globally. `{description}` is intentionally not supported.

### Default templates (when `notify_message` is `null`)

- With reward (`reward_stones > 0`): `🎉 {user} 解鎖成就「{icon} {name}」！獲得 {reward} 顆女神石`
- No reward: `🎉 {user} 解鎖成就「{icon} {name}」！`

### Call-site pattern

`AchievementEngineService.evaluate()` returns `{ unlocked: Achievement[] }`. For any call site that has a bot `context`, use the `notifyUnlocks` helper to emit replies. It takes the bot `context`, so call it from a controller:

```js
// in app/src/controller/<domain>/
import * as AchievementEngineService from "../../service/achievement/AchievementEngineService";
import { notifyUnlocks } from "../common/unlockNotice";

const { unlocked } = await AchievementEngineService.evaluate(userId, "<eventType>", ctx).catch(
  () => ({
    unlocked: [],
  })
);
await notifyUnlocks(context, userId, unlocked);
```

Batch/cron call sites (no `context`) simply ignore the return value — that's fine.

### Reply-queue cap

LINE reply tokens cap at 5 messages per reply. The native bot sends the entire batch in one request without truncation; LINE rejects an oversized batch. There is no retry or push fallback.
