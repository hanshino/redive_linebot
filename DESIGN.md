---
name: 布丁機器人 (Pudding Bot)
description: Princess Connect Re:Dive LINE bot LIFF frontend, built as Miyako's ghost pudding parlour. Aqua awning, cocoa ink and frames, cream paper, honey-orange actions, custard rewards, cherry stamps, night-blue stage.
colors:
  custard: "#F4C542"
  caramel: "#493329"
  caramel-brown: "#7A3E12"
  caramel-line: "#A88C7A"
  caramel-soft: "#E8DCCF"
  cherry: "#C81E3A"
  honey: "#B84A18"
  on-honey: "#FFFFFF"
  starlight: "#A58BCB"
  stamp-faded: "#E9C9CF"
  slot: "#E5F5F7"
  miyako: "#A8DDE5"
  on-miyako: "#493329"
  ink: "#493329"
  on-custard: "#493329"
  ink-muted: "#76594B"
  milk: "#FFFAF2"
  paper: "#FFFFFF"
  surface-inset: "#F6EDE2"
  stage: "#27283E"
  stage-text: "#FFF4E2"
  error: "#B3261E"
  success: "#2E7D32"
  rarity-common: "#6B5B4E"
  rarity-rare: "#5B4BC4"
  rarity-epic: "#8A6100"
  rarity-legendary: "#C2185B"
  medal-gold: "#E3A400"
  medal-silver: "#A7A9AC"
  medal-bronze: "#B8733A"
typography:
  headline:
    fontFamily: '"Chiron GoRound TC", "Noto Sans TC", system-ui, sans-serif'
    fontSize: "1.5rem"
    fontWeight: 900
    lineHeight: 1.334
  title:
    fontFamily: '"Chiron GoRound TC", "Noto Sans TC", system-ui, sans-serif'
    fontSize: "1.25rem"
    fontWeight: 900
    lineHeight: 1.6
  stamp:
    fontFamily: '"Chiron GoRound TC", "Noto Sans TC", system-ui, sans-serif'
    fontSize: "clamp(0.8rem, 3.6vw, 1.05rem)"
    fontWeight: 900
    lineHeight: 1
    fontFeature: '"tnum"'
  button:
    fontFamily: '"Chiron GoRound TC", "Noto Sans TC", system-ui, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.75
  body:
    fontFamily: '"Noto Sans TC", system-ui, -apple-system, sans-serif'
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: '"tnum"'
  body-small:
    fontFamily: '"Noto Sans TC", system-ui, -apple-system, sans-serif'
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    fontFeature: '"tnum"'
  label:
    fontFamily: '"Noto Sans TC", system-ui, -apple-system, sans-serif'
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.66
    fontFeature: '"tnum"'
rounded:
  base: "14px"
  inset: "12px"
  tile: "18px"
  frame: "20px"
  slip: "0 0 8px 8px"
  pill: "999px"
  stamp: "50%"
spacing:
  xs: "4px"
  sm: "8px"
  sm-plus: "12px"
  md: "16px"
  lg: "24px"
  touch-min: "44px"
  row: "48px"
  nav: "64px"
components:
  button-primary:
    backgroundColor: "{colors.honey}"
    textColor: "{colors.on-honey}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "{spacing.touch-min}"
  button-outline:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "{spacing.touch-min}"
  app-bar:
    backgroundColor: "{colors.miyako}"
    textColor: "{colors.on-miyako}"
    typography: "{typography.title}"
    height: "64px"
  bottom-nav:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.label}"
    height: "{spacing.nav}"
  bottom-nav-active:
    backgroundColor: "{colors.miyako}"
    textColor: "{colors.on-miyako}"
    rounded: "{rounded.pill}"
    width: "48px"
    height: "28px"
  parlor-frame:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.frame}"
    padding: "{spacing.md}"
  ticket:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.slip}"
    padding: "16px 16px 0"
  ticket-row:
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    height: "{spacing.touch-min}"
  ticket-row-lit:
    backgroundColor: "{colors.slot}"
    textColor: "{colors.ink}"
    rounded: "{rounded.inset}"
  stamp-signed:
    textColor: "{colors.cherry}"
    typography: "{typography.stamp}"
    rounded: "{rounded.stamp}"
  stamp-makeup:
    textColor: "{colors.caramel-brown}"
    typography: "{typography.stamp}"
    rounded: "{rounded.stamp}"
  stamp-today:
    backgroundColor: "{colors.slot}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.stamp}"
  currency-chip:
    backgroundColor: "{colors.caramel}"
    textColor: "{colors.custard}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "0 12px"
    height: "32px"
  filter-chip-on:
    backgroundColor: "{colors.caramel}"
    textColor: "{colors.miyako}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "36px"
  filter-chip-on-stage:
    backgroundColor: "{colors.custard}"
    textColor: "{colors.on-custard}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    height: "36px"
---

# Design System: 布丁機器人 (Pudding Bot)

## Overview

**Creative North Star: "The Neighbourhood Pudding Parlour"**

The LIFF frontend is a small pudding shop that players visit every day. An aqua-and-cream striped awning, with a scalloped edge in Miyako's hair colour, runs across the top. Inside, there are two kinds of room. Paper rooms (收藏, 交易所, 排行榜, 使用手冊) are cocoa ink on cream paper with a framed art badge at the head. Stage rooms (首頁, 猜拳, 世界王, 賽馬, 自動化, 說話等級) are the night-blue back room, lit warm like a ghost shop after dark, where the daily order ticket hangs and the fights happen. Sign-in is a monthly stamp card that fills with red, slightly crooked stamps, and today's tasks come on a perforated ticket whose next unfinished line is lit. Miyako, the brand character, owns the parlour and its palette: her aqua hair is the awning and the selected state, her orange scarf is the action colour, her lavender eyes are the rare starlight. Pudding yellow is the reward, cherry is the stamp.

This palette replaces the 2026 custard-shell / caramel-stage / cherry-button palette and the earlier white-haired shopkeeper sheet. The older "Miyako's Pudding Counter" system (deep cyan working colour, white hairline cards, gradient page heroes) stays an anti-reference. It also rejects the generic dashboard: white cards with one accent, stat tiles and an icon grid. The parlour is a game space, not an admin console. Layout and objects do the explaining: a stamp says you signed in, a lit row says what to do next, and no caption has to repeat either.

**Scope.** The whole v2 frontend (`frontend/src`: Tailwind v4 + shadcn/ui, tokens in `src/index.css`) is built in this world. Admin pages share the tokens and the same components. LINE Flex cards are built in it too, within what Flex can draw: see "LINE Flex cards".

**Key Characteristics:**

- Aqua awning shell (solid app bar with an aqua/cream scalloped valance, active nav pill, browser `theme-color`) that is identical in light and dark mode.
- Cocoa ink for text and 2px cocoa frames around parlour objects. Flat: the only shadows are floating menus and the ticket.
- Honey orange is the one primary action per view and the focus ring. Cherry red is reserved for stamps, 完售, countdowns and urgency. Custard is reserved for currency, rewards and warm stage light.
- Two page families, stage and paper, that share one shell, one set of components and one set of formats.
- A monthly stamp card with deterministic hand-stamped rotation, and a stamp-landing animation on freshly stamped cells only.
- A ticket (本日點單) with one task per row, unfinished tasks first, and the next one lit in ghost blue.
- Chiron GoRound TC rounded display face on Noto Sans TC body text, with tabular numbers throughout.

## Colors

Miyako's palette on a warm paper: aqua and cream carry the identity, honey orange marks the action, custard pays out, cherry stamps, and extra hues appear only for state and rarity. Every token is a CSS variable in `src/index.css`, exposed to Tailwind as a colour (`bg-custard`, `text-on-miyako`, `border-caramel-soft`). shadcn names carry the neutrals: `background` = milk, `card` = paper, `foreground` = ink, `muted-foreground` = muted ink, `muted` = surface inset, `secondary` / `accent` = slot, `border` = caramel line, `primary` = honey, `currency` = caramel brown.

### Primary

- **Custard** (`custard`, text `on-custard`): pudding yellow for reward and warm light. Currency numerals and chips, reward badges, EXP bars, and the accent on stage (h1, bars, selected stage chips). Never the shell and never a primary button. Text on it is always `on-custard`.
- **Caramel / cocoa** (`caramel`, `#493329`): strong ink for frames. The 2px border of every parlour object (cards, menus, dialogs, empty-state outlines), the dashed outline of today's slot, the currency-chip ground and the selected paper filter chip (with aqua text). In dark mode it switches to cream `#D8CCBE`.
- **Caramel Brown** (`currency`): the 補 (makeup) stamp, menu icons and currency numerals. Dark mode lifts it to custard.

### Secondary

- **Honey** (`primary`, text `primary-foreground`): Miyako's scarf orange, darkened to `#B84A18` so white button text reaches 5.2:1. The default button fill, checked switches, the affordable price tag, selected choice cards, the text caret and the focus ring. Dark mode lifts it to `#FF9A5C` with a `#2A1408` foreground.
- **Cherry** (`cherry`): signed-in stamps, the lit ticket value and countdown, the 完售 stamp, win/lose markers, 下注中 and 全押. Never the default button. Dark mode lifts it to `#FF94A3`.
- **Stamp Faded** (`stamp-faded`): the ring of a missed day. A stamp that should have been there.

### Tertiary

- **Slot** (`slot`, ghost blue `#E5F5F7`): "today / next". Today's empty stamp cell, the lit ticket row, the 明天 well, hints, hover fills in menus and the stamp strip. Dark mode: aqua at 14% alpha. (`currency-bg` stays pale custard.)
- **Miyako** (`miyako`, text `on-miyako`): Miyako's hair aqua `#A8DDE5`, always with cocoa `on-miyako` text (7.9:1). The awning, the active nav pills, the selected paper chip text, avatar fallbacks and rank-podium avatars. Never a button fill.
- **Starlight** (`starlight`, `#A58BCB`): Miyako's eyes. Only for tiny decorative sparkles (the "new" sparkle on a ticket row). Never text, never state.
- **Rarity ladder** (`rarity-0`…`rarity-3`, labelled 普通 / 稀有 / 史詩 / 傳說) and **medals** (`medal-1`…`medal-3`, top three ranks only) are game semantics. `success` and `destructive` carry state.

### Neutral

- **Ink** (`ink`, cocoa `#493329`): primary text, 11.3:1 on cream.
- **Muted Ink** (`ink-muted`): secondary text, inactive nav labels, unstamped day numbers.
- **Milk** (`milk`): page background. **Paper** (`paper`): the ground for cards, the bottom nav, dialogs and the ticket.
- **Caramel Line** (`caramel-line`): the default border, 3:1 on white. Parlour objects use `caramel`.
- **Caramel Soft** (`caramel-soft`): dashed dividers, future stamp rings, the bottom-nav top border, filter-chip rings and the scrollbar thumb.
- **Surface inset** (`surface-inset`): the muted fill, skeletons and progress tracks on paper.
- **Stage / stage text** (`stage` ghost night blue `#27283E`, `stage-text` = `stage-foreground` cream `#FFF4E2`): the dark ground and the text on it. Secondary text on stage is `text-stage-foreground/75`, hairlines are `/15`–`/25`.

### Dark mode

Follows `prefers-color-scheme` with a saved override (the 深色模式 switch in the account menu; `.dark` on `<html>`). The ghost shop at night: ground `#1A1B2E`, paper `#24263D`, text `#FFF4E6` / `#B9B6CC`, borders `#6F7196`. `primary` becomes `#FF9A5C` and cherry `#FF94A3`, both with dark foregrounds. `caramel` maps to cream so frames read as chalk lines on night blue. Slot is aqua at 14% alpha, and the stage lifts to `#2F3152` so it stays distinct from the ground. The aqua awning does not change.

### Named Rules

**The Awning Rule.** Miyako's aqua is the shell: striped app bar, active nav pills, theme-color. Text on it is always `on-miyako` cocoa. It looks the same in both modes because a shop awning does not change at night.

**The Scarf Means Do It Rule.** Honey orange is the one default button per view, plus focus. If two default buttons compete in one view, the lesser one goes `outline`.

**The Cherry Is a Stamp Rule.** Cherry marks what is stamped or urgent: sign-in stamps, 完售, countdowns, the lit row's value. It never fills a default button.

**The Pudding Pays Rule.** Custard yellow means reward: currency, stones, EXP, prizes, and warm light on the stage. It is never the shell or an action.

**The Lavender Is Rare Rule.** Starlight appears only as a small decorative sparkle, never for text or state.

**The Token-Only Rule.** Pages use the Tailwind colour tokens above and carry no hard-coded hex. A new colour goes into `src/index.css` first, with its dark value and, if it is a fill that carries text, its `on-*` pair.

## Typography

**Display Font:** Chiron GoRound TC (falling back to Noto Sans TC, system-ui), loaded at 400 / 700 / 900. A rounded Traditional Chinese face, the hand-painted shop lettering. Used for h1–h4, buttons, stamp numerals, nav labels, currency chips and ticket values (`font-heading`).
**Body Font:** Noto Sans TC (then system-ui, -apple-system), for running text and row labels.

**Character:** round and friendly at display sizes, plain and legible in body text. Weight carries the hierarchy: headings at 900 (`font-black`), buttons and chips at 700. `font-variant-numeric: tabular-nums` is set globally.

### Hierarchy

- **Headline** (900, 1.5rem, 1.875rem from `md`): the page h1 (`text-2xl font-black md:text-3xl`). Stage pages colour it custard, paper pages leave it ink.
- **Title** (900, 1.25rem): sheet and dialog titles, section titles, the app-bar wordmark.
- **Stamp** (900, clamp(0.8rem, 3.6vw, 1.05rem), tabular): the 布 / 補 glyph inside a stamped cell.
- **Button** (700, 0.875rem, no uppercase): buttons, chips and nav labels.
- **Body** (400, 1rem) and **Body small** (400, 0.875rem): row labels, descriptions.
- **Label** (0.75rem): the smallest allowed size. Used for captions, unstamped day numbers and nav labels.

### Named Rules

**The 12px Floor Rule.** No text below 12px (0.75rem) except the 8–10px day numerals inside the stamp strip, which are `aria-hidden` previews of data shown in full elsewhere.

**The Tabular Number Rule.** Counts, EXP, balances, streaks and day numbers are tabular, so values never shift as they change.

## Layout

Phone-first inside the LIFF webview. The shell centres everything in `max-w-6xl` with 16px padding on phones and 24px from `md` (768px). A fixed 64px bottom nav (plus `env(safe-area-inset-bottom)`) holds the five hubs on phones; from `md` up the same hubs become tabs in the app bar. `useDesktop` (`md`) also switches sheets from bottom to right. Two columns start at `lg` (1024px).

### Page families

**Stage pages** (首頁, 猜拳, 世界王, 賽馬, 自動化, 說話等級) sit on the night-blue back room. The page renders a fixed ground layer and a text wrapper, never a 100vw block (that causes horizontal scroll):

- `<div aria-hidden className="fixed inset-0 -z-10 bg-stage" />` behind `text-stage-foreground` content.
- An h1 in `font-heading text-2xl font-black text-custard` (Home has no visible h1 when logged in, only `sr-only`).
- Content blocks are stage-tinted (`bg-stage-foreground/5`, `border-custard/25`) or paper cards; skeletons are `bg-stage-foreground/10`.

**Paper pages** (收藏, 交易所, 排行榜, 使用手冊, 關於) sit on milk and start with `PageHeader` (title + art badge). Frames are 2px `caramel` on `card`.

### Container widths

Inside the shell's `max-w-6xl`, a page narrows itself. Most two-column pages are `mx-auto max-w-xl` on phones and `lg:max-w-5xl` with a grid on desktop, so a phone layout never stretches into a single wide column:

- **Stage:** 猜拳 `max-w-xl lg:max-w-5xl lg:grid-cols-2`; 世界王 `lg:grid-cols-[1fr_380px]`; 賽馬 `lg:grid-cols-[7fr_5fr]`; 自動化 `lg:max-w-4xl` with a 17rem side column; 說話等級 `max-w-5xl lg:grid-cols-2`; 首頁 three columns on `lg` (`280px | 440px | 300px`, centred), `max-w-md` for the guest welcome and the loading state.
- **Paper:** 排行榜 `max-w-xl lg:max-w-5xl` with an 18rem rail; 使用手冊 `max-w-2xl lg:max-w-5xl`; 關於 and hub pages `max-w-xl` / `max-w-2xl`; 贊助 `max-w-xl lg:max-w-4xl`; group pages `max-w-3xl`. 收藏 and 交易所 use the shell width and set their own `lg` grid.
- Gaps are 16–24px between blocks and `lg:gap-x-8` / `lg:gap-x-10` between columns.

**The Next Line Lit Rule.** A to-do list has one task per row (44px min). Unfinished rows sort first, and only the next required row gets the slot fill. List only items backed by real data.

**The Whole-Cell Rule.** Grids reflow by whole cells and never leave a half row. The full stamp calendar is 7 columns aligned to weekdays; the phone stamp strip is 11 columns.

**The Thumb-Zone Rule.** Frequent destinations live in the five-hub bottom nav on phones, and none of them needs a group chosen first. The bottom nav is hidden in LIFF `tall` / `compact` views (opened from chat for a single task).

## Elevation & Depth

Flat. Depth comes from frames and grounds: 2px cocoa outlines on paper over cream, and the night-blue stage ground for battle pages. There are two shadow tokens and no others.

### Shadow Vocabulary

- **`shadow-pop`** (`0 12px 32px` ink at 18%): floating menus only, the desktop hub dropdown and the account menu.
- **`shadow-slip`** (`0 10px 24px` black at 28%): the ticket, which hangs on the dark stage and needs to lift off it.
- **Focus ring** (`outline: 2px solid` honey, offset 2px): every `:focus-visible`.

### Named Rules

**The Only-Clickable-Responds Rule.** Only interactive elements respond to hover and press, and they respond with colour, border or a tiny press (`active:translate-y-px`, `active:scale-[0.99]`), never with lift. A static card never changes on hover.

## Shapes

Rounded and hand-made. The base radius is 14px (`--radius`). Parlour frames and skeletons step up to 20px, popover menus and empty-state wells to 18px, and inner wells (the 明天 note, the lit ticket row) to 12px. Buttons, chips and the nav pill are full pills. Stamp cells are circles.

Frames are 2px everywhere: solid caramel for objects, **dashed** caramel for "this is waiting for you" (today's cell, makeup days), and dashed `caramel-soft` for dividers and empty states.

The ticket is the one asymmetric shape: a scalloped top edge (a repeating radial-gradient in the card colour, 14px wide) and a small 8px bottom. Its stub (the stamp strip) is separated by a dashed rule with a punched half-circle on each side, cut in the stage colour.

**The Hand-Stamped Rule.** A stamp is a 2px ring with a 900-weight glyph, rotated by a fixed per-day angle (`tilt(day)`, see `lib/stamps.ts`). It looks hand-pressed but never jitters between renders. Cherry 布 means signed in, caramel-brown 補 means a makeup sign-in.

## Components

### Buttons

`ui/button.tsx`. Rounded pills in the shop's lettering: 2px transparent border, Chiron GoRound TC 700, sentence case.

- **Sizes:** `default` 44px (the touch minimum), `sm` 36px, `lg` 48px, `icon` 44×44.
- **default:** honey fill with `text-primary-foreground`. One per view.
- **outline:** 2px caramel border on card. The demoted action, and the 重試 button.
- **secondary / ghost / link:** slot fill, hover-only fill, and underlined text. **destructive** is a tinted `destructive/10` fill with destructive text, not a solid red.
- **Focus:** 2px honey ring.

### App Bar

`layouts/AppShell.tsx`. Sticky, 64px, solid `miyako` aqua with `on-miyako` text, no flat bottom: a scalloped valance alternating aqua and `cream` (24px each), outlined by a 1.5px cocoa drop-shadow, hangs below it hangs below it and sways 1.5px (`motion-safe` only). Left to right: back button, wordmark 布丁機器人 (900 title, links home), desktop hub tabs, account menu.

- **Back button:** a 44px ghost icon (返回上一頁). It shows only when React Router's `history.state.idx` is above 0 and the path is not one of the five hub roots. A page entered from chat, or after a `replace`, has idx 0 and no back button, so `navigate(-1)` can never leave LIFF.
- **Desktop tabs** (`md`+): 40px pills in the display face. The current hub is a `cream` pill with a 2px `on-miyako` cocoa border and cocoa text (inactive tabs keep a transparent 2px border so nothing shifts; hover is `cream/50`); hubs with items open a 460px two-column dropdown (2px caramel frame, `shadow-pop`, slot hover, plus a dashed-ruled 全部{hub} link).

### Bottom Nav

Fixed, paper ground, 2px `caramel-soft` top border, 64px, five items from `nav.ts` (首頁 / 遊戲 / 我的 / 交易 / 群組). The selected item puts a 48×28 aqua `miyako` pill behind its icon (it slides between tabs with a spring), switches the icon to `on-miyako` and bolds the label, so state never relies on colour alone. Labels are 0.75rem. Hidden from `md` and in LIFF `tall` / `compact`.

### Page Header (paper pages)

`PageHeader`: a 64px (80px from `md`) `ArtSlot` badge, the h1 (900, 2xl / 3xl), an optional one-line status under it, and an `actions` slot on the right (the currency chip on 收藏 and 交易所). The art slot has a fixed ratio so swapping an image never shifts the layout. Stage pages do not use it; their custard h1 stands alone.

### Counter (home, stage)

The player on the back-room counter: a 64px rounded avatar with a `border-custard/60` ring (fallback: the initial on `miyako` / `on-miyako`), name, a `◆` balance pill (`bg-custard/15`, custard text), big custard `Lv.N`, an 8px EXP bar (`role="progressbar"`, custard on `stage-foreground/15`), and an active-trial link with its own bar.

### Ticket / 本日點單 (home, signature)

A `bg-card` slip with the scalloped top, `shadow-slip`, and a one-time 0.9s clip-path print-in. Header: 本日點單 and the date as `M/D（週）`. Rows (44px min) are links or buttons: an empty 2px caramel box (or a starlight sparkle for something new), a label with an optional sub-line, and a value.

- **Lit row:** the first required unfinished row, slot ground, cherry value. Deadlines count down in cherry and pulse under ten minutes (`motion-safe`).
- **Done rows** collapse into one `<details>` line (已完成 N 件) with small caramel check chips, so finished work stops competing.
- **Footer:** 今日經驗 and 本日已賺 `◆` total, with per-source amounts. When nothing required is left and core data loaded, a cherry 完售 stamp lands, the cheering shopkeeper appears and a slot well lists 明天.
- **Stub:** on phones the bottom of the slip is the 集點聯, a tappable 11-column strip of mini stamps that opens the calendar in an `InfoSheet`. On `lg` the full calendar sits in its own right-hand card.

### Stamp and Stamp Calendar (signature)

`Stamp` is one cell (`li`, `span` or `button`). States: signed (cherry ring + 布, rotated), makeup (`currency` ring + 補, rotated), today (dashed caramel ring on slot), missed (`stamp-faded` ring, dashed and tappable in the calendar), future (`caramel-soft` ring). Each cell in the calendar has an `aria-label` with the day and its state.

- `StampCalendar`: a 7-column month grid aligned to weekdays, a summary line (本月 N / M 天), and the 補簽 flow through `ConfirmDialog`: cost and balance after in a slot well, blocked and explained when stones are short.
- Sign-in itself happens in the group with `#抽`, never in LIFF.
- **Motion:** `animate-stamp`, 420ms `cubic-bezier(0.16, 1, 0.3, 1)`, scales from 1.9 to 1 keeping its rotation. It runs only on a freshly stamped cell, and the global reduced-motion rule neutralises it.

### Currency Chip

A 32px pill with a gem icon and tabular balance, given to PageHeader `actions`: cocoa ground with custard text in light mode, `currency-bg` with `currency` text in dark mode. On stage the balance is the Counter's custard pill instead.

### Tabs and Filter Chips

Two controls that must not look alike.

- **Tabs** (`ui/tabs.tsx`) switch views: a muted capsule with the active tab on background, usually `w-full sm:w-80`, triggers `min-h-9`. Reflect the choice in the URL query (`?tab=`) with `replace`.
- **FilterChips** narrow a list: pills with a 2px ring, `min-h-9`, `aria-pressed`. Selected is cocoa with aqua text (aqua with `on-miyako` in dark mode); `onStage` selects custard fill. Default scrolls horizontally with a bleed to the page edge; `wrap` wraps inside a card.

### Switch

`ui/switch.tsx`. Always `size="lg"` (48×28, thumb 24px): the default and `sm` sizes are too small for a thumb. Checked is `primary` honey. The hit area extends past the track.

### InfoSheet

A read-only drawer: bottom sheet on phones (rounded top, drag handle, `max-h-[85dvh]`, safe-area padding), a full-height right sheet at `sm:max-w-md` on desktop. Sticky 900 title plus a 44px close button; the `description` is `sr-only`, so the screen shows no repeated caption. Initial focus is not drawn on the close button. Use it for detail views and calendars; use `ConfirmDialog` for decisions.

### Format helpers

`lib/format.ts` is the one source for numbers and dates. Never write a local `stones()` or `ago()`.

- `stones(n)` → `◆12,345`. `signedStones(n)` → `+◆1,350` / `−◆2,000` (a true minus sign).
- `ago(t)` → 剛剛, 5 分鐘前, 3 小時前, 2 天前, then `shortDate` after a week; empty string for missing or future times.
- `shortDate(t)` → `12/3` this year, `2025/12/3` across years, in Asia/Taipei.

### State handling (product rules the build honours)

- **Loading → error → empty → content**, always distinguishable, each block with its own state. A page-level load that fails is never rendered as an empty list or zeros.
- **Loading:** `Skeleton` (`animate-pulse rounded-md bg-muted`). Give it the radius and height of the block it stands for (`rounded-[20px]` for a frame, `h-80`), and on stage add `bg-stage-foreground/10`. Mark the wrapper `aria-busy` when several blocks load together.
- **Error:** `LoadError`, a `role="alert"` strip with a destructive 2px outline, a plain zh-TW message (default 資料載入失敗，請檢查網路後再試一次。) and an outline `sm` 重試. No technical detail reaches the player. On a stage page, wrap it in a `bg-background text-foreground` block so it stays legible.
- **Empty:** says so plainly in one muted line (目前沒有…). On paper, an optional `rounded-[20px] border-2 border-dashed border-caramel-soft` box.
- **Local updates:** after a purchase or makeup, patch the fetched data in place instead of reloading, so a finished ticket does not flash back to skeletons. The server is the truth on the next fetch.
- **Confirm:** `ConfirmDialog` is for spending stones and irreversible actions. A 20px, 2px-caramel dialog with a title, a one-sentence consequence in `description`, details as children, 取消 and a confirm button (`destructive` makes it red, and the verb names the act, e.g. 花 ◆50 購買). While `busy` the dialog cannot be closed or resubmitted and the label reads 處理中…. Errors show inside the dialog (`role="alert"`) and stay until the next attempt, because the confirm button does not auto-close. Initial focus lands on the dialog itself, not on 取消, so no focus ring looks like an error.

## LINE Flex cards

The bot's cards in chat are the same shop. Colours live in `app/src/util/flexTheme.ts`, the parts in `app/src/util/flexKit.ts`, and pictures in `app/bot-assets/flex` (PNG or JPEG: LINE does not show WebP). A template composes the kit and never writes a hex value or its own button.

- **Header:** every card opens with `awning`: aqua, cocoa title, one small fact at the right end, a row of cream stripes below. `playerAwning` is the same header for a card about one player.
- **Ground:** one cream paper ground for every card, games and prestige included. The night-blue stage belongs to the LIFF pages only; a match gets its excitement from its pictures, hands, medals and HP colours.
- **Panels:** white with a 2px cocoa frame. `hint` is the ghost-blue "what to do next" block.
- **Bars:** `progressBar` is a white track in a 1px cocoa frame, because custard and aqua fills are too close to a pale track to show where it ends.
- **Custard is a fill, never text:** reward figures and highlighted words on paper use `REWARD.ink`.
- **Buttons:** 44px pills in the footer. One honey `primaryButton` per card, the rest `secondaryButton`; `lockedButton` when there is nothing to press yet. A card that only links onward from a result uses `secondaryButton` alone.
- **Goddess stones** are drawn, not typed: `withStone`, `stoneChip` and `stoneKeyValue` put `stone.png` in front of a figure.
- **Icons, not emoji:** no bot message types an emoji. A card uses `withIcon`, `iconChip`, `iconImage` or the icon of `hint` and the buttons, with the Lucide icon the site uses for the same thing (`app/src/util/flexIcon.ts`); white is picked beside white text. An awning title takes no icon. Plain text replies go without. ★ and ✓ are text and stay. Achievement icons are still emoji, because they come from the database.
- **Entry cards** (a command that just opens a LIFF page) all use `genEntryCard`: picture, one sentence, one button.
- **Punctuation:** at most one middle dot in a line. More facts than that take a comma, a second line or a cut.
- **Meaning of colour:** custard is reward and progress, aqua is the rest of a ranking, cherry is urgent, missed or lost, green is done or won, and rarity and medal colours only mark rarity and rank.
- **One mode:** Flex cannot tell light from dark mode, so a card always sets its own ground and text colours.

## Do's and Don'ts

### Do:

- **Do** frame parlour objects with 2px solid `caramel` on `card`, at a 20px radius for sections.
- **Do** put battle and daily-dashboard pages on the `stage` ground (fixed `bg-stage` layer, `text-stage-foreground`, custard h1) and personal and reference pages on paper with a `PageHeader`.
- **Do** use cherry for stamps and the lit row's value and honey for the single default button, and demote a competing action to `outline`.
- **Do** use `text-primary-foreground` on every cherry fill (`bg-cherry`, `bg-primary`). Dark-mode cherry is light pink and fails contrast with white.
- **Do** use `text-on-miyako` on every miyako fill and `text-on-custard` on every custard fill.
- **Do** import `stones`, `signedStones`, `ago` and `shortDate` from `lib/format.ts`.
- **Do** keep the aqua awning identical in light and dark.
- **Do** list one task per row, unfinished first, with only the next one lit in `slot`.
- **Do** narrow pages to `mx-auto max-w-xl` and widen to `lg:max-w-5xl` only when there is a second column.
- **Do** keep touch targets at least 44px (buttons, rows, nav 64px, back and close buttons) and `size="lg"` on switches.
- **Do** render loading (Skeleton), error (LoadError + 重試) and empty as three different states.
- **Do** gate decorative animation behind `motion-safe` / `prefers-reduced-motion`.
- **Do** address the player as 你 in zh-TW copy, and let objects (a stamp, a lit row) carry meaning without captions.

### Don't:

- **Don't** use `text-white` on a themed fill, and don't fill a default button with cherry or custard. Use the paired `*-foreground` / `on-*` token.
- **Don't** use Miyako aqua as a button fill or with white text; it is the awning and selected state, always with cocoa text.
- **Don't** add shadows or hover lift beyond `shadow-pop` (menus) and `shadow-slip` (the ticket).
- **Don't** fill content cards with custard, or put anything but `on-custard` text on it.
- **Don't** hard-code hex in pages, or write a local `stones()`, `ago()` or date formatter.
- **Don't** size the stage ground with `100vw`; use the fixed layer.
- **Don't** bring back the old world: cyan working colour, 1px hairline cards, gradient hero banners, frosted app bars.
- **Don't** build the generic dashboard: stat tiles, one-accent white cards, icon grids without frames.
- **Don't** list a to-do row that no real data backs, or light more than one row.
- **Don't** add secondary labels, eyebrow captions or explanatory sublines that repeat what the layout already shows.
- **Don't** offer sign-in inside LIFF. Sign-in is `#抽` in the group, and LIFF only shows the card and makeup.
- **Don't** catch an error and show an empty list, 「目前沒有…」, zeros or a default state.
