---
version: 1
slug: "frontend-src"
primary_target: "frontend/src"
related_targets: ["frontend/src/layouts/MainLayout.jsx","frontend/src/theme/index.js"]
---

Scope: the whole LIFF frontend (`frontend/src`): app shell, player pages and back-office pages. Replacement world; the previous card-binder / Miyako-cyan world is discarded (anti-reference). Tech: free to leave MUI where it fights the world. Mode: Operate.

Audience: PCR players opening LIFF from a LINE group on their phone; group admins and the owner for back-office pages. Job: see today's state, act on what's unfinished, go play a feature; admins configure without friction.

User answers (2026-12-13): scope = whole LIFF frontend; dislikes = template-y, not game-like; brand = keep Miyako / pudding imagery, palette may change; tech = may replace UI architecture.

## Direction contract
THESIS: The app is a neighbourhood pudding parlour: sign-in is a monthly stamp card you stamp every day and today's tasks are an order slip. Refuses the MUI dashboard default (white cards + one accent + stat tiles + icon grid).
OWN-WORLD: Custard yellow shell (top bar, active nav), deep caramel ink for text and frames, milk-white ground, cherry red for stamps and the one primary action, Miyako cyan only for character identity (avatar ring, character art). 2px caramel frames, perforated order-slip edges, red rotated stamps. Chiron GoRound TC for display, Noto Sans TC body, tabular numbers. Battle features (janken, world boss, race) use a deep caramel stage.
STORY: Player sees themself and level, stamps today's card, reads the order slip top to bottom (next unfinished line lit), taps a feature to play.
FIRST VIEWPORT: Phone: custard top bar; player strip (avatar, name, Lv, caramel EXP bar, god-stone chip); monthly stamp card with today's dashed slot and a full-width cherry 今天蓋章 button; 今日點單 one task per row, next one highlighted; feature tiles; white bottom nav with custard active pill (首頁/簽到/市場/排行榜).
FORM: 布丁屋集點卡, position 4 of 7 on the grounded list. seed:6fb879665ecfd112
FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"

Raises (from declined challengers): fixed list columns, state restyles rows only (split-flap); one hero object per game page first viewport (vertical feed); destructive actions isolated by whitespace (dev console); palette held to custard/caramel/milk + Miyako cyan, extra hues only for state and rarity (centre rail); one task per row, next lit (yellow wayfinding); stamp card and tile grids reflow by whole cells (Crouwel).

Chosen sketch: .impeccable/mocks/decision/assigned.html
Open decisions: rollout order across pages; whether to close PR #873 (card binder); Flex cards stay on the old palette until a separate decision.
