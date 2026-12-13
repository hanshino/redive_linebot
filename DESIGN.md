---
name: 布丁機器人 (Pudding Bot)
description: Princess Connect Re:Dive LINE bot LIFF frontend, built as a neighbourhood pudding parlour. Custard shell, caramel ink and frames, milk-white ground, cherry stamps.
colors:
  custard: "#F4C542"
  custard-deep: "#D9A91F"
  caramel: "#4A2410"
  caramel-brown: "#7A3E12"
  caramel-light: "#B8661F"
  caramel-line: "#B98A5E"
  caramel-soft: "#EAD9BA"
  cherry: "#C81E3A"
  cherry-deep: "#9E1229"
  cherry-light: "#E5546B"
  stamp-faded: "#E9C9CF"
  slot: "#FFF1C9"
  miyako: "#0F7C88"
  ink: "#3B1E0C"
  ink-muted: "#7A5A3E"
  milk: "#FFF9EE"
  paper: "#FFFFFF"
  surface-subtle: "#FFF4DC"
  surface-inset: "#F7EBD3"
  stage: "#3B1E0C"
  stage-text: "#FFF4DC"
  stage-muted: "#E2C9A6"
  error: "#B3261E"
  warning: "#A15C00"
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
    fontFamily: "\"Chiron GoRound TC\", \"Noto Sans TC\", system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.334
  title:
    fontFamily: "\"Chiron GoRound TC\", \"Noto Sans TC\", system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.6
  stamp:
    fontFamily: "\"Chiron GoRound TC\", \"Noto Sans TC\", system-ui, sans-serif"
    fontSize: "clamp(0.8rem, 3.6vw, 1rem)"
    fontWeight: 900
    lineHeight: 1
    fontFeature: "\"tnum\""
  button:
    fontFamily: "\"Chiron GoRound TC\", \"Noto Sans TC\", system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.75
  body:
    fontFamily: "\"Noto Sans TC\", system-ui, -apple-system, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "\"tnum\""
  body-small:
    fontFamily: "\"Noto Sans TC\", system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    fontFeature: "\"tnum\""
  label:
    fontFamily: "\"Noto Sans TC\", system-ui, -apple-system, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.66
    fontFeature: "\"tnum\""
rounded:
  base: "14px"
  inset: "12px"
  tile: "18px"
  frame: "20px"
  slip: "6px 6px 16px 16px"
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
  tile-min: "76px"
  nav: "64px"
components:
  button-primary:
    backgroundColor: "{colors.cherry}"
    textColor: "{colors.paper}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "6px 20px"
    height: "{spacing.touch-min}"
  button-primary-hover:
    backgroundColor: "{colors.cherry-deep}"
    textColor: "{colors.paper}"
  button-outlined:
    textColor: "{colors.cherry}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "6px 20px"
    height: "{spacing.touch-min}"
  app-bar:
    backgroundColor: "{colors.custard}"
    textColor: "{colors.ink}"
    typography: "{typography.title}"
  parlor-frame:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.frame}"
    padding: "{spacing.md}"
  stamp-cell-signed:
    textColor: "{colors.cherry}"
    typography: "{typography.stamp}"
    rounded: "{rounded.stamp}"
  stamp-cell-makeup:
    textColor: "{colors.caramel-brown}"
    typography: "{typography.stamp}"
    rounded: "{rounded.stamp}"
  stamp-cell-today:
    backgroundColor: "{colors.slot}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.stamp}"
  order-slip:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.slip}"
  order-row:
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    padding: "0 16px"
    height: "{spacing.row}"
  order-row-lit:
    backgroundColor: "{colors.slot}"
    textColor: "{colors.ink}"
  menu-tile:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.tile}"
    height: "{spacing.tile-min}"
  menu-tile-stage:
    backgroundColor: "{colors.stage}"
    textColor: "{colors.stage-text}"
    typography: "{typography.button}"
    rounded: "{rounded.tile}"
    height: "{spacing.tile-min}"
  currency-chip:
    backgroundColor: "{colors.caramel}"
    textColor: "{colors.custard}"
    typography: "{typography.button}"
    rounded: "{rounded.pill}"
    padding: "0 10px"
    height: "32px"
  bottom-nav:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.label}"
    height: "{spacing.nav}"
  bottom-nav-active:
    backgroundColor: "{colors.custard}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    width: "52px"
    height: "30px"
---

# Design System: 布丁機器人 (Pudding Bot)

## Overview

**Creative North Star: "The Neighbourhood Pudding Parlour"**

The LIFF frontend is a small pudding shop that players visit every day. The custard-yellow shop sign runs across the top. Inside, everything is written in deep caramel ink on milk-white paper. Sign-in is a monthly stamp card that fills with red, slightly crooked stamps. Today's tasks come on an order slip with a perforated top edge, and the next unfinished line is lit. Features are items on a menu board. Battle features (猜拳, 世界王, 賽馬) sit on a dark caramel stage, so they read as the back room where the fights happen. Miyako, the brand character, appears as the parlour mascot (cropped from `/banner.png`). Her cyan is used only for her and for the player's identity, never for an action.

This world replaces the earlier "Miyako's Pudding Counter" system (cyan working colour, white hairline cards, gradient page heroes, 12px radii), which is now an anti-reference. It also rejects the generic MUI dashboard: white cards with one accent, stat tiles and an icon grid. The parlour is a game space, not an admin console. Layout and objects do the explaining: a stamp says you signed in, a lit row says what to do next, and no caption has to repeat either.

**Scope (wave 1).** Only the app shell (top bar, bottom nav, theme) and the Home page are built in this world. Every other page inherits the new tokens through `theme/index.js`, but keeps its old layout and components (SectionCard, PageHero, DataGrid pages) until it is redesigned in a later wave. LINE Flex cards (`app/src/templates/common/theme.js`) still use the old cyan palette until a separate decision is made. That is a known divergence and is not part of this system.

**Key Characteristics:**
- Custard shell (top bar, active nav pill, browser `theme-color`) that is identical in light and dark mode.
- Caramel ink for text and 2px caramel frames around every parlour object. No shadows anywhere.
- Cherry red is reserved for stamps, the primary action and the focus ring.
- A monthly stamp card with deterministic hand-stamped rotation, and a stamp-landing animation on today's cell only.
- An order slip with one task per row, unfinished tasks first, and the next one lit in slot yellow.
- Menu tiles: paper for daily features, dark caramel stage for battle features.
- Chiron GoRound TC rounded display face on Noto Sans TC body text, with tabular numbers throughout.

## Colors

A warm, food-coloured palette: custard, caramel and milk carry the identity, cherry marks the action, and extra hues appear only for state and rarity.

### Primary
- **Custard** (`custard`): the shop sign. AppBar background, the bottom-nav active pill, `<meta name="theme-color">` and the stage accent. The same in both modes. Text on it is always `ink`.
- **Caramel** (`caramel`): strong ink for frames. It is the 2px border of every parlour object (stamp card, order slip, menu tile, announcement board, welcome panel), the dashed outline of today's slot, and the currency-chip ground. In dark mode, frames switch to custard.
- **Caramel Brown** (`caramel-brown`): MUI `primary.main`. Menu-tile icons, the 補 (makeup) stamp, `currency.main` and the `info` tone. `caramel-light` → `caramel-brown` is the vertical EXP bar fill.

### Secondary
- **Cherry** (`cherry`): MUI `secondary.main`. Signed-in stamps, the contained primary button, the value of the lit order row, the 店內公告 megaphone, the `#抽` command in copy, the focus ring and the text caret. `cherry-deep` is used for hover and press.
- **Stamp Faded** (`stamp-faded`): the ring of a missed day. A stamp that should have been there.

### Tertiary
- **Slot** (`slot`): pale custard for "today / next". Today's empty stamp cell, the "到群組輸入 #抽" hint, the lit order row and the mascot's backing. Also `currency.bg`.
- **Miyako** (`miyako`): character identity only. Used as the avatar ground behind the player photo.
- **Rarity ladder** (`rarity-common` / `rarity-rare` / `rarity-epic` / `rarity-legendary`, labelled 普通 / 稀有 / 史詩 / 傳說), each paired with a pale `bg` in `theme.palette.rarity`. **Medals** (`medal-gold` / `medal-silver` / `medal-bronze`) are for top three ranks only. These are game semantics carried into the new palette for inherited pages.

### Neutral
- **Ink** (`ink`): primary text, text on custard, and the stage ground (`stage` has the same value in light mode).
- **Muted Ink** (`ink-muted`): secondary text, inactive nav labels, done order rows, unstamped day numbers.
- **Milk** (`milk`): page background. It also shows through as the perforation holes on the order slip.
- **Paper** (`paper`): the ground for frames, the bottom nav and dialogs.
- **Caramel Line** (`caramel-line`): the default MUI Card border (3:1 on white, not text). Used by inherited pages. Parlour objects use `caramel`.
- **Caramel Soft** (`caramel-soft`): dashed row dividers, future stamp rings, the bottom-nav top border, the drawer edge and the scrollbar thumb.
- **Surface subtle / inset** (`surface-subtle`, `surface-inset`): the hover fill of an unlit order row, and the EXP bar track.
- **Stage text / muted** (`stage-text`, `stage-muted`): text on the stage.

### Dark mode
Follows `prefers-color-scheme` with a saved override. Ground `#1E130B`, paper `#2A1B10`, text `#FFF4DC` / `#CDB497`. Primary becomes custard (`#F4C542`, ink contrast text) and cherry becomes `#FF6B7F`. `parlor.caramel` maps to custard, so frames glow yellow on dark brown. Slot is custard at 14% alpha, and the stage lifts to `#5A3418` so it stays distinct from the ground. The custard shell does not change.

### Named Rules
**The Shop Sign Rule.** Custard is the shell: top bar, active nav pill, theme-color. It is never a content-card fill, and text on it is always caramel ink. It looks the same in both modes because a shop sign does not change at night.

**The Cherry Means Today Rule.** Cherry marks what you did today or what to do now: stamps, the one contained primary button per view, the lit row's value, focus. If two contained cherry buttons compete in one view, the lesser one goes `outlined` (as 補簽 does while today's stamp is still missing).

**The Miyako Is a Person Rule.** Cyan belongs to Miyako and to player identity (the avatar ground, character art). It is never a button, link, nav state or chart colour.

**The Token-Only Rule.** Pages read `theme.palette.*`. Parlour elements read `theme.palette.parlor.*`, and game semantics read `rarity`, `medal`, `currency` and `surface`. Home and the shell carry no hard-coded hex. A new colour goes into `theme/index.js` first.

## Typography

**Display Font:** Chiron GoRound TC (falling back to Noto Sans TC, system-ui), loaded at 400 / 700 / 900. It is a rounded Traditional Chinese face, the hand-painted shop lettering. It is used for h1–h6, buttons, stamp numerals, menu-tile labels, nav labels, the currency chip and order-row values.
**Body Font:** Noto Sans TC (then system-ui, -apple-system), loaded at 400 / 500 / 700, for running text and row labels.

**Character:** round and friendly at display sizes, plain and legible in body text. Weight carries the hierarchy: h1–h4 at 900, h5–h6 and buttons at 700. The body sets `font-variant-numeric: tabular-nums` globally.

### Hierarchy
- **Headline** (700, 1.5rem): the logged-out welcome title 歡迎光臨布丁屋 (h5 as h1).
- **Title** (700, 1.25rem): section titles (N月集點卡, 今日點單, 菜單, 店內公告), the player name and the AppBar wordmark.
- **Stamp** (900, clamp(0.8rem, 3.6vw, 1rem), tabular): the 布 / 補 glyph inside a stamped cell.
- **Button** (700, 0.875rem, no uppercase): buttons, tile labels and chip numbers.
- **Body** (400, 1rem) and **Body small** (400, 0.875rem): row labels, announcement text, the streak count.
- **Label** (0.75rem): the smallest allowed size. Used for nav labels, the EXP caption and unstamped day numbers.

### Named Rules
**The 12px Floor Rule.** No text below 12px (0.75rem) in LIFF. The stamp clamp floor (0.8rem) stays above it.

**The Tabular Number Rule.** Counts, EXP, balances, streaks and day numbers are tabular, so values never shift as they change.

## Layout

Phone-first inside the LIFF webview. Main content pads 16px on phones and 24px from `md` (900px) up. Under `sm` (600px), a fixed 64px bottom nav (plus `env(safe-area-inset-bottom)`) holds 首頁 / 簽到 / 市場 / 排行榜. The space it needs is exposed as `--bottom-nav-space` so content, snackbars and sticky bars can make room. The nav is hidden in LIFF `tall` / `compact` views. From `md` up, a permanent 260px drawer appears. Top-level paths show no back button, and neither does the first page entered from LINE.

Home reads top to bottom: who you are → this month's stamp card → today's order slip → menu → announcements. From `md` up it splits into two columns (`380px | 1fr`, max 1120px). The player strip and stamp card sit in a left column that is sticky at 88px. Gaps are 16px on phones and 24px on desktop. Inside frames, 12px separates blocks.

**The Next Line Lit Rule.** A to-do list has one task per row (48px min). Unfinished rows sort first, and only the next unfinished row gets the slot fill. List only items backed by real data. A row with no source is left out.

**The Whole-Cell Rule.** Grids reflow by whole cells and never leave a half row. The stamp card has 8 fixed columns (31 days = 4 rows) and does not align to weekdays. The menu has 3 columns on phones and 9 from `lg` (1200px).

**The Thumb-Zone Rule.** Frequent destinations live in the four-item bottom nav on phones, and none of them needs a group chosen first. Everything else goes in the drawer.

## Elevation & Depth

Flat. No component casts a shadow: the AppBar sets `boxShadow: none`, Cards default to `elevation: 0`, and Paper drops MUI's overlay gradient. Depth comes from frames and grounds: 2px caramel outlines on paper over milk, and the darker stage ground for battle tiles.

### Shadow Vocabulary
- None. Hover and focus are carried by borders and outlines, never by lift.
- **Focus ring** (`outline: 2px solid` cherry, offset 2px): every `:focus-visible`.

### Named Rules
**The Only-Clickable-Responds Rule.** Only interactive cards respond to hover: a Card that contains a `CardActionArea`, or that is marked `data-interactive`, darkens its border to `caramel` (custard in dark mode) over 0.2s. A static card never changes on hover.

## Shapes

Rounded and hand-made. The theme base radius is 14px. Parlour frames step up to 20px, menu tiles to 18px, and inner wells (the slot hint, announcement headline, mascot) to 12px. Buttons, chips and the nav pill are full pills (999px). Stamp cells are circles.

Frames are 2px everywhere: solid caramel for objects, **dashed** caramel for "this is waiting for you" (today's cell, the #抽 hint), and 1px dashed `caramel-soft` between rows.

The order slip is the one asymmetric shape: a tight 6px top and a soft 16px bottom. Its top border is replaced by a row of 4px perforation holes (a `radial-gradient` in the page ground, repeating every 12px).

**The Hand-Stamped Rule.** A stamp is a 2px ring with a 900-weight glyph, rotated by a fixed per-day angle between -12° and 12° (`(day × 37) mod 25 − 12`). It looks hand-pressed but never jitters between renders. Cherry 布 means signed in, and caramel-brown 補 means a makeup sign-in.

## Components

### Buttons
Rounded pills in the shop's lettering.
- **Shape:** 999px pill, 44px min height, 20px inline padding, Chiron GoRound TC 700, sentence case.
- **Primary (contained secondary):** cherry fill, white text, `cherry-deep` on hover. One per view: 登入看你的集點卡, or 補簽 N 天 once today is stamped.
- **Outlined:** 2px cherry border and cherry text (2px also on hover). The demoted action when a more important prompt shares the view.
- **Focus:** 2px cherry outline, offset 2px.

### App Bar (shell)
- Custard ground, ink text, no shadow. The wordmark 布丁機器人 is a 700 title. Icon buttons are 44×44. Login shows as icon-only below `sm` and icon plus label above.

### Bottom Nav (shell)
- Paper ground with a 2px `caramel-soft` top border and 64px height. Four icon-plus-label items. The selected item puts a 52×30 custard pill behind its icon, switches to ink and bolds its label, so the state never relies on colour alone. Labels are 0.75rem in the display face.

### Player Strip
- A 60px avatar with a 3px custard ring on a `miyako` ground, the name (title) with a muted Lv.N, a 10px EXP bar (caramel gradient on `surface-inset`, `role="progressbar"`), the EXP caption, and the currency chip.
- **Currency chip:** a 32px pill. Light mode uses a caramel ground with custard text and a diamond icon. Dark mode uses the currency-cream alpha ground.
- **Logged out:** a framed welcome panel with the mascot bust, a headline and the cherry login button.

### Stamp Card (signature)
- A 20px parlour frame. The header has the mascot face (40px), N月集點卡 and 連續 N 天. Below it is an 8-column grid of circular cells. States: signed (cherry ring + 布, rotated), makeup (caramel-brown ring + 補, rotated), today (dashed caramel ring on slot), missed (`stamp-faded` ring), future (`caramel-soft` ring). Each cell has an `aria-label` with the day and its state.
- When today is unsigned, a dashed slot hint reads 「到群組輸入 #抽 蓋今天的章」 (sign-in happens in the group, never in LIFF). Below it sits a 補簽 button when days were missed.
- **Motion:** `parlor-stamp`, 420ms `cubic-bezier(0.16, 1, 0.3, 1)`. It scales the stamp from 1.9 to 1, keeping its rotation. It runs only on today's freshly stamped cell and is disabled under `prefers-reduced-motion`.

### Order Slip (signature)
- A perforated-top paper slip with a 2px caramel frame on three sides. Rows are full-width links (48px min, 16px inline padding, 1px dashed `caramel-soft` top borders). Each row shows its label on the left and a display-face value plus a chevron on the right.
- **Lit row:** slot ground, 700 label, cherry value. **Done row:** muted ink with a check icon, sorted last. **Hover:** `surface-subtle` (the lit row keeps slot).

### Menu Tiles
- 76px min, 18px radius, a 28px icon above a 700 display label. **Daily:** paper ground, caramel frame, caramel-brown icon. **Stage:** stage ground, custard frame and icon, `stage-text` label. Press scales to 0.97 over 0.15s. The battle tiles come first.

### Announcement Board
- A parlour frame with a cherry megaphone and the 店內公告 title. The headline sits on a 12px slot well, and up to three older items collapse into flat accordions separated by dashed rows (48px min summary).

### State handling (product rules the build honours)
- **Loading → error → empty → content**, always distinguishable. Each block has its own skeleton. Failures render `LoadError` (a plain zh-TW message plus a 44px 重試) and never an empty list or zeros. Empty says so plainly (目前沒有公告).
- **Destructive confirm:** `AlertDialog` `destructive` turns the confirm button red with a verb label, puts the consequence in the description, and gives initial focus to 取消. (Not exercised on Home. Inherited unchanged.)

## Do's and Don'ts

### Do:
- **Do** frame parlour objects with 2px solid `caramel` on `paper`, at a 20px radius for sections and 18px for tiles.
- **Do** use cherry for stamps, the single contained primary action and the lit row's value, and demote a competing action to `outlined`.
- **Do** keep the custard shell identical in light and dark, with `ink` text on it.
- **Do** put battle features (猜拳, 世界王, 賽馬) on the `stage` ground with custard accents, and daily features on paper.
- **Do** list one task per row, unfinished first, with only the next one lit in `slot`.
- **Do** reflow grids by whole cells (stamp card 8 columns, menu 3 / 9).
- **Do** keep touch targets at least 44px (rows 48px, tiles 76px, nav 64px) and text at least 12px.
- **Do** render loading, error (LoadError + 重試) and empty as three different states.
- **Do** confirm destructive actions with `AlertDialog destructive`, consequence text and focus on 取消.
- **Do** address the player as 你 in zh-TW copy, and let objects (a stamp, a lit row) carry meaning without captions.
- **Do** gate any animation behind `prefers-reduced-motion`.

### Don't:
- **Don't** use Miyako cyan for buttons, links, nav state or charts. It belongs to character identity only.
- **Don't** add shadows or hover lift. Depth here is frames and grounds.
- **Don't** fill content cards with custard, or put white text on custard or slot.
- **Don't** hard-code hex in pages. Read `theme.palette.parlor.*` and the other theme groups.
- **Don't** bring back the old world: cyan working colour, 1px hairline cards, gradient PageHero banners, frosted app bars.
- **Don't** build the generic dashboard: stat tiles, one-accent white cards, icon grids without frames.
- **Don't** list a to-do row that no real data backs, or light more than one row.
- **Don't** add secondary labels, eyebrow captions or explanatory sublines that repeat what the layout already shows.
- **Don't** offer sign-in inside LIFF. Sign-in is `#抽` in the group, and LIFF only shows the card and makeup.
- **Don't** catch an error and show an empty list, 「目前沒有…」, zeros or a default state.
