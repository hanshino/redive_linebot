# GET /api/me/today — home dashboard contract

Auth: verifyToken. All "today" boundaries are Asia/Taipei. One call returns everything the v2 home page needs.
Every section is computed independently: if one source throws, log it and return that section as null (never fail the whole response).

```ts
interface TodayPayload {
  date: string;            // YYYY-MM-DD (Taipei)
  now: string;             // ISO timestamp, server clock
  me: {
    level: number; exp: number;            // current chat level / exp
    levelExpStart: number; levelExpEnd: number | null;  // exp at start of this level / at next level (null at max)
    maxLevel: number;                      // 100
    prestigeCount: number; awakened: boolean;
    trial: { star: number; name: string; progress: number /*0..1*/; endsAt: string /*ISO*/ } | null;
    godStones: number;
  } | null;
  signin: SigninMonth | null;              // exactly the GET /api/me/signins payload (SigninService.getCalendar)
  xp: { rawExp: number; tier: number; tier1Upper: number; tier2Upper: number; msgCount: number } | null;
  weather: {
    name: string; category: "buff" | "debuff" | "neutral" | string; summary: string | null;  // one short effect line if available
    protection: { available: boolean; price: number | null; purchased: boolean };
    purchaseEnabled: boolean;
    suggestProtection: boolean;            // NEW: debuff day && not purchased && user's msg_count today >= some threshold (pick a sane constant, document it)
  } | null;
  worldBoss: { seasonActive: boolean; remainingAttacks: number; maxAttacks: number; hpPercent: number | null; round: number | null; bossName: string | null } | null;
  race: { id: number; status: string; bettingEndsAt: string | null; startsAt: string | null; hasBet: boolean } | null;  // null when no active race
  janken: { status: "completed" | "bye" | "failed" | "not_executed"; reason: string | null; won: boolean | null; stonesDelta: number | null } | null;
  earned: { total: number; bySource: { source: string; label: string; amount: number }[] };  // NEW: today's positive god-stone inflow grouped by source (inventory note/prefix); label is zh-TW short name
  market: { trades: { listingId: number; orderType: "sell" | "buy"; itemName: string; price: number; at: string }[] };  // NEW: listings the user created that completed today (someone bought my sell / fulfilled my buy)
  nearAchievements: { key: string; name: string; icon: string | null; current: number; target: number }[];  // up to 3, from UserProgressModel.getNearCompletion
  tomorrow: string[];      // NEW: short zh-TW preview lines (e.g. next race opening time, world boss next round) — empty array if nothing reliable
}
```
