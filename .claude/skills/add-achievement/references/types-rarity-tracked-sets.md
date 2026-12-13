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

For achievements that track unique items (e.g. "chat in 5 different groups"), use the `"tracked_groups"` or `"tracked_features"` strategy pattern, which stores a set in Redis:

```js
// In ACHIEVEMENT_STRATEGY:
my_unique_achievement: ("tracked_groups", // or "tracked_features"
  // The context must include the item to track:
  AchievementEngine.evaluate(userId, "some_event", { groupId: "..." }));
// or
AchievementEngine.evaluate(userId, "some_event", { feature: "gacha" });
```

If you need a new tracked set type, model it after `handleTrackedSet()` in AchievementEngine.js.
