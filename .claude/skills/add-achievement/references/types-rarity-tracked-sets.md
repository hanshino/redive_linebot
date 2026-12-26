# Achievement Types, Rarity, and Tracked Sets

## Achievement Types Reference

| Type        | Behavior                               | Example                     |
| ----------- | -------------------------------------- | --------------------------- |
| `milestone` | Visible progress, straightforward goal | "Send 100 messages"         |
| `hidden`    | Name/description hidden until unlocked | "Trigger easter egg"        |
| `challenge` | Visible but harder to achieve          | "Win 10 in a row"           |
| `social`    | Involves interaction with others       | "Be challenged by 10 users" |

## Rarity Reference

| Value | Name | Typical reward_stones |
| ----- | ---- | --------------------- |
| 0     | 普通 | 30-50                 |
| 1     | 稀有 | 150-200               |
| 2     | 史詩 | 300-500               |
| 3     | 傳說 | 300+                  |

## Tracked Sets (for unique-count achievements)

For achievements that count unique items (e.g. "chat in 5 different groups"), register the key in `TRACKED_CONTEXT_KEYS` in `app/src/service/achievement/AchievementEngineService.ts`, naming the context field that holds the item:

```ts
const TRACKED_CONTEXT_KEYS = Object.freeze({
  chat_multi_group: "groupId",
  social_all_features: "feature",
  my_unique_achievement: "groupId",
});
```

Then:

- Add the key to `EVENT_ACHIEVEMENT_MAP`, and give it a no-op entry in `ACHIEVEMENT_STRATEGY` (`my_unique_achievement: cv => cv`), as `chat_multi_group` has.
- Pass the item in the context: `AchievementEngineService.evaluate(userId, "some_event", { groupId })`.

`handleTrackedSetInTransaction()` stores the distinct items in MySQL. Do not change the context field of an existing key: the engine throws on a revision mismatch.
