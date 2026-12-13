# Frontend v2 (pudding parlour) — rebuild plan

Branch: `feat/pudding-parlor`. The v1 frontend was deleted wholesale; reference any v1 file with
`git show d7a60a52:frontend/<path>` (`d7a60a52` = origin/main when v2 started).

Design: `DESIGN.md` (pudding parlour) + `.impeccable/surfaces/frontend-src.md` (direction contract).

## Stack

- Vite 8 + React 19 (JS/JSX, ESM), React Router 7
- Tailwind CSS v4 (`@tailwindcss/vite`), tokens in `src/index.css` `@theme`
- TypeScript (strict). `typescript` is aliased to TS 6 for typescript-eslint; `@typescript/native` is TS 7 and provides `tsc` (`yarn typecheck`, also run by `yarn build`). Backend response shapes are hand-written in `src/types/api.ts`.
- shadcn/ui on Radix (`components.json`, `.tsx`), components copied into `src/components/ui`
- motion (`motion/react`) for animation, wrapped in `MotionConfig reducedMotion="user"`
- Illustration slots: `src/art.ts` + `docs/art-direction.md`
- TanStack Table v9 for admin data tables; recharts for charts
- axios for `/api`, `@line/liff` for auth (ported from v1 `context/LiffProvider.jsx`)

## Navigation (decided 2026-12-13)

Five intent hubs, same on phone (bottom tabs, no hamburger) and desktop (top tabs + dropdown cards):

| Hub | Pages |
|---|---|
| 首頁 `/` | today: stamp card, order slip, menu, announcements |
| 遊戲 | 猜拳 `/janken`, 世界王 `/worldboss`, 蘭德索爾盃 `/race` (+ `/race/bet`, `/race/:raceId`), 轉蛋商店 `/gacha/exchange` |
| 我的 | 簽到 `/signin`, 成就 `/achievements`, 轉生 `/prestige`, 經驗 `/xp-history` (+about), 背包 `/bag`, 裝備 `/equipment`, 自動化 `/auto/settings` `/auto/match` `/auto/history` |
| 交易 | 市場 `/trade/market`, 我的掛單 `/trade/my-listings`, `/trade/sell`, `/trade/buy`, `/trade/listings/:id` (+ legacy redirects) |
| 群組 | 我的群組 `/groups`, `/group/:groupId/{record,config,battle}`, 文字雲 `/topics`, 排行榜 `/rankings` |

Avatar menu: 使用手冊 `/panel/manual`, admin pages, owner pages, external links, login/logout, theme.

## Route checklist (v1 → v2)

Must keep every URL: LIFF deep links and Flex cards point at them (`/liff/:size/*` entry included).

- [ ] `/liff/:size/*` LiffLayout entry
- [ ] `/` Home
- [ ] `/rankings`
- [ ] `/janken`
- [ ] `/worldboss`
- [ ] `/race`, `/race/bet`, `/race/:raceId`
- [ ] `/gacha/exchange`
- [ ] `/bag`, `/equipment`
- [ ] `/trade/market`, `/trade/sell`, `/trade/buy`, `/trade/my-listings`, `/trade/listings/:id`, redirects `/trade/manage`, `/trade/*`
- [ ] `/groups`, `/group/:groupId/record`, `/group/:groupId/config`, `/group/:groupId/battle`
- [ ] `/panel/manual`, `/panel/group/battle/control`, `/panel/group/battle/:week?/:boss?`
- [ ] `/source/:sourceId/customer/orders`
- [ ] `/achievements`, `/prestige`, `/xp-history`, `/xp-history/about`（`/prestige` 已改為說話等級頁，`/xp-history/*` 導回它）
- [ ] `/auto/settings`, `/auto/history`, `/auto/match`
- [ ] `/topics`
- [x] `/signin` → 併進首頁集點聯（`/?stamps=1`）
- [ ] admin (RequireAdmin): `/admin/gacha-pool` (+new, :id/edit), `/admin/gacha-banner` (+new, :id/edit), `/admin/gacha-shop`, `/admin/global-order`, `/admin/messages`, `/admin/coupons`, `/admin/worldboss`
- [ ] owner (RequireSponsorshipOwner): `/owner/sponsorships`, `/new`, `/players/:id`, `/:id`

## Waves

1. Foundation: scaffold, tokens, fonts, shadcn base components, LIFF + api, router with every route (unbuilt routes render a plain "v2 施工中" placeholder so URLs never 404).
2. Shell (top tabs / bottom tabs / avatar menu) + Home + hub pages.
3. Player pages by hub: 我的 → 遊戲 → 交易 → 群組.
4. Admin + owner.
5. Remove placeholders; finish review; DESIGN.md refresh; merge.
