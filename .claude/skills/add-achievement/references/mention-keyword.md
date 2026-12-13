# Mention-Keyword Achievements (event type: `mention_keyword`)

A data-driven trigger that fires when a user sends a text message that @mentions one or more target userIds, optionally also containing specific keywords. Useful for easter-egg achievements like "greet an admin", "touch a specific god", etc.

**Key property**: the trigger logic is generic. All per-achievement data lives in the `condition` JSON column — so a new mention-keyword achievement is just a migration + two lines in `AchievementEngine.js`. No business-logic wiring needed: `statistics.js` already dispatches `mention_keyword` for every text message containing `mention.mentionees`.

### Condition schema

```json
{
  "targetUserIds": ["U123...", "U456..."], // ALL must be @mentioned
  "keywords": ["謝謝", "感謝"] // ALL must appear as substrings. May be empty.
}
```

Semantics:

- `targetUserIds` is **required**. Empty → never unlocks.
- `keywords` is **optional**. Empty array (`[]`) means "mention-only trigger" — the achievement fires on any message that @mentions all target userIds, regardless of text content.
- Both lists use all-must-match (AND) semantics, not any-match.

### When to use empty keywords

Use mention-only triggers (`keywords: []`) when:

- The target userId is rarely @mentioned (e.g. a niche persona), so the trigger threshold is naturally low.
- You want the achievement to feel serendipitous — the user doesn't need to know what to say.

Avoid empty keywords when the target userId is a frequently-mentioned admin/active user — the achievement will fire on almost any interaction and feel cheap. In that case, gate it with 1–2 keywords.

**Cost of empty keywords**: none beyond the existing dispatch. Once a user unlocks the achievement, `evaluate()` short-circuits on the already-unlocked check before running the strategy, so there's no repeated computation — just one indexed DB lookup per @mention event from that user.

### Example migration (keyword-gated)

```js
await knex("achievements").insert({
  category_id: category.id,
  key: "mention_admin_hi",
  name: "來自鬆餅的祝福",
  description: "與管理員打招呼",
  icon: "🥞",
  type: "hidden",
  rarity: 2,
  target_value: 1,
  reward_stones: 100,
  order: 99,
  condition: JSON.stringify({
    targetUserIds: ["U41b31c07a3279ca64355d2de43101b3d"],
    keywords: ["鬆餅", "祝福"],
  }),
  notify_on_unlock: true,
  notify_message: "恭喜你加入鬆餅教(((o(*ﾟ▽ﾟ*)o)))\n已解鎖隱藏成就：{icon} {name}",
});
```

### Example migration (mention-only, no keywords)

```js
await knex("achievements").insert({
  category_id: category.id,
  key: "mention_memory_seeker",
  name: "追尋神祇回憶的人",
  description: "觸碰到了布丁古神的意識",
  icon: "🍮",
  type: "hidden",
  rarity: 2,
  target_value: 1,
  reward_stones: 100,
  order: 100,
  condition: JSON.stringify({
    targetUserIds: ["U80ca6f24809c9a00981562b771fb6b84"],
    keywords: [], // ← empty: fires on any mention of the target userId
  }),
  notify_on_unlock: true,
  notify_message:
    "你觸摸到了布丁古神，古老的符文緩緩浮現……\n「穿越時光的旅人啊，神祇向你致意」\n已解鎖隱藏成就：{icon} {name}",
});
```

### Engine wiring (two one-liners)

```js
// 1. Add the key to the mention_keyword event map
EVENT_ACHIEVEMENT_MAP.mention_keyword = ["mention_admin_hi", "mention_memory_seeker"];

// 2. Wire the strategy (reuse STRATEGIES.mentionKeyword)
ACHIEVEMENT_STRATEGY.mention_memory_seeker = (cv, a, ctx) => STRATEGIES.mentionKeyword(cv, a, ctx);
```

No controller changes needed — `statistics.js` already dispatches `mention_keyword` on every text message with mentionees.
