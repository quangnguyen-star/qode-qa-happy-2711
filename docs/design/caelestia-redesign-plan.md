> **Superseded** by `docs/design/whole-app/plan.md`. This plan was built from the wrong artboard; do not use it as the target.

# Caelestia shell redesign: port plan

Target repo `quangnguyen-star/qode-qa-happy-2711`, base `main` @ `b729e46` (df2fef2 QH2-187 + the reference file). Frontend only.

**Pixel reference:** on `main` (commit `b729e46`, right after `df2fef2`): `docs/design/caelestia-replica.html`. Self-contained (wallpapers embedded, mock data). Open it in a browser at 1440×960. Its CSS is the source of truth for every px, radius, font size and colour formula; its JS function `derive()` is the token formula.

| Area | Verdict |
|---|---|
| Backend | **No change.** No endpoint, column or OpenAPI edit. If you think one is needed, stop and raise it. |
| Frontend | Shell rewrite + List page restyle, other pages re-tokened |
| QA suites | `qa/suites/*.json` must pass. Edits allowed only under the rule in §11 |
| New deps | `@fontsource/rubik` (400/500/600/700), `@fontsource/jetbrains-mono` (400/500/700) |

---

## 1. Why the backend needs nothing

| Design needs | Already served by |
|---|---|
| Theme, style, mode, wallpaper, blur per user | `GET/PUT /api/appearance`, body `{style, wallpaper, blur, mode, theme}` (`apps/api/src/appearance.ts:15-43`; themes list `:10`) |
| Custom wallpaper + seed | `PUT /api/appearance/wallpaper` (image/webp ≤600 KB, header `X-Seed: #rrggbb`); `GET`/`DELETE` same path (`appearance.ts:54-133`) |
| Overdue / due today / effort left / ring / To do–Doing–Done | `GET /api/todos` gives `dueDate`, `effortHours`, `done`, `stage.category` ∈ `backlog, not_started, in_progress, done, cancelled`. Counts are client-side today (`TodayDashboard.tsx todayStats()`). |
| Row sub-line | todo `tags`, `subtaskCount`, `subtasksDone`, `priority` (already rendered, `HomePage.tsx:385-440`) |
| List chips | `GET /api/lists` (used by `ListsPanel`) |
| Notifications | derived client-side (`Drawer.tsx deriveNotifications()`), read/cleared in localStorage. No timestamps exist (D14). |
| Week tab | client-side filter of the same todos (D2) |

## 2. Gap: built @ df2fef2 vs redesign

| Area | Built today | Redesign | Files |
|---|---|---|---|
| Frame | one rounded `.shell-frame`; wallpaper behind everything via `body::before` | frame colour fills the window; wallpaper only inside an inset rounded `.screen` (10px gap); panels attach to screen edges with concave corners | `AppShell.tsx:114`, `shell.css`, `appearance.css:72-80` |
| Glass blur | never blurs: rules target `.appearance-panel`, which no element has | `backdrop-filter: blur(22px) saturate(150%)` on every `.frame`; wallpaper also behind the frame in Glass | `appearance.css:83-131` |
| Blur control | two controls stored separately: quick toggle (localStorage `shell:prefs:v1`) + Appearance switch (server) | one quick toggle, server-persisted | `Drawer.tsx:69-105`, `AppearancePanel.tsx:173-186` |
| Fonts | system sans / mono | Rubik; Terminal = JetBrains Mono | `main.tsx` imports |
| Rail | 68px, "Q" square, 8 round links, uppercase vertical title, text clock, LogOut | 52px; accent star; 4 views in a pill; 3 dots; vertical "qa-happy · List"; stacked HH/MM; bell + red dot; power icon | `Rail.tsx` |
| Today | full-width band: Mon-first calendar, 72px ring, 3 stats, Collapse | centred panel attached to top edge; Today / Week / Collapse; 5 cards | `TodayDashboard.tsx` |
| List page | card: lists panel, full add form, filter bar, sort, saved filters, bordered rows | launcher attached to bottom edge: chips, tile-check rows, sub-line, priority dot, pill input + Ctrl K | `HomePage.tsx:230-460` |
| Drawer | fixed overlay, modal, focus trap | 320px column, part of the frame, pushes the screen; 3 cards | `Drawer.tsx`, `AppShell.tsx:165` |
| Appearance | 2-col themes, 3 mode buttons, 4 style buttons, 4-col wallpapers, upload button, credits list, accent hex, Blur switch, Reset button | 4-col themes (38px thumbs), segmented Mode, segmented Style, 30px swatches + dashed "+", seed row + text "Reset to Dusk", one credit line, "Saved" label | `AppearancePanel.tsx` |

## 3. Tokens and theme engine (`apps/web/src/lib/appearance.ts`)

Add these vars in `applyAppearance()`; keep every existing var (pages still read `--background`, `--card`, `--primary`, `--due-*`…).

`h` = seed hue; `grey` = seed sat < .12; `s` = grey ? .06 : clamp(seed sat, .35, .85).

| Var | Dark | Light |
|---|---|---|
| `--accent` | hsl(h, grey?.14:clamp(s·1.05,.45,.85), .76) | hsl(h, grey?.15:clamp(s,.45,.8), .38) |
| `--ink` (text on accent) | hsl(h,.45,.11) | #ffffff |
| `--text` | hsl(h,.18,.93) | hsl(h,.25,.13) |
| `--muted` | hsl(h,.12,.70) | hsl(h,.12,.38) |
| `--line` | hsl(h,.3,.9 / .09) | hsl(h,.3,.2 / .1) |
| `--frame-solid` | hsl(h,s·.3,.085) | hsl(h,s·.25,.95) |
| `--frame` | solid = frame-solid · glass hsl(h,s·.4,.07 / .6) · material hsl(h,s·.5,.10) · terminal hsl(h,s·.4,.04) | solid = frame-solid · glass hsl(h,s·.3,.96 / .62) · material hsl(h,s·.5,.93) |
| `--card` | solid hsl(h,s·.28,.135) · glass hsl(h,.4,.9 / .07) · material hsl(h,s·.6,.16) · terminal hsl(h,.4,.6 / .04) | solid hsl(h,s·.3,.90) · glass hsl(h,.3,.3 / .07) · material hsl(h,s·.6,.86) |
| `--border` | terminal hsl(h,s,.65 / .45), else transparent | transparent |

Terminal is dark-only (unchanged).

**Contrast floors stay.** Keep `ensure()` (`appearance.ts:157-167`). Compute `--text`, `--muted`, `--accent` from the table, then pass each through `ensure()` against the new frame/card backgrounds (text 7:1, muted/accent 4.6:1), so a value moves only when the design value fails. Change `GLASS_ALPHA` (`appearance.ts:66`) .78 → .60; worst-case backdrops use the new scrims (dark rgba(0,0,0,.12), light rgba(255,255,255,.08)). `--due-over/--due-today/--due-soon` stay derived per theme (D7) and are what the design calls `--c-over` / `--c-today`.

Shape tokens: base `--R:20px; --r-card:16px; --r-sm:12px`; Material 24/20/14; Terminal 4/3/2 + mono font + lowercase headings wrapped in `[ ]`. Glass `--fx: blur(22px) saturate(150%)`; `none` when blur is off, under 900px, or `prefers-reduced-transparency: reduce` (then `--frame` = `--frame-solid`).

## 4. Shell layout (`AppShell.tsx:113-162`, `shell.css`, `appearance.css`)

```
<div class="desk s-{style} [light] [noblur] drawerOpen|drawerClosed [wp-{key} in Glass]">  // fills viewport, bg --frame
  <Rail class="rail frame"/>                       // 52px
  <div class="screen wp-{key}">                    // flex:1; margin 10px 0 (+10px right when column closed); radius --R
     <TodayBand class="att att-top frame"/>        // width min(800px, 92%)
     <PagePanel class="att att-bot frame"/>        // List min(640px, 88%); others §8
  </div>
  {open && <SideColumn class="side frame"/>}       // 320px
</div>
```

- Copy rules `.desk` … `.att-bot::after` from the reference verbatim (concave corners = radial-gradient pseudo-elements).
- Delete the `body::before` wallpaper and the dead `.appearance-panel` rules (`appearance.css:72-131`). `.wp-*` classes still feed `--wallpaper`, now on `.screen` (and `.desk` in Glass). Custom: `var(--wallpaper-url)`.
- `.screen::before` scrim: dark rgba(0,0,0,.12), light rgba(255,255,255,.08).
- Breadcrumb (`breadcrumb`), user name (`user-name`, `user-email`) are not drawn: keep them in the DOM as `sr-only`. Skip link unchanged.
- `.desk` min-height 100vh. Page panel `max-height: calc(100% - var(--band-h) - 24px)`, internal scroll; `--band-h` = measured band height (ResizeObserver).

## 5. Rail (`Rail.tsx`)

1. Logo: 20px 4-point star, fill `--accent`; still the home link, `aria-label="qa-happy-2711 home"` (replaces "Q", `Rail.tsx:52`).
2. Views pill `.ws` (bg `--card`, padding 5, gap 4): List, Board, Timeline, Progress as 30px circles; active = accent fill + ink icon. They stay `<Link>`s inside `<nav aria-label="Primary" data-testid="view-switcher" data-tour="view-switcher">` with `aria-current="page"`. Icons: the reference's inline SVGs (stroke 2.4).
3. Dots (aria-hidden): 3; first is the 18px accent pill when the route is one of the 4 views.
4. Secondary links (D1): Shared with me, Profile, Settings, Help as `.rbtn` 36px muted icon links under the dots, in the same Primary nav. Lucide `Share2`, `User`, `Settings`, `CircleHelp`, 17px stroke 2.2.
5. Overdue badge (D12) on List: 16px min-width pill #ff6b6b, #fff 10px text, top/right −2px; keep `aria-label="List, N overdue"`.
6. Vertical label: "qa-happy · {page title}", 11.5px, letter-spacing .06em, `--muted`, not uppercase.
7. Clock: calendar icon 15px, HH over MM (13px/600), MM in accent; `aria-label` "Weekday D, HH:MM"; keep `data-testid="rail-clock"`; 30s tick.
8. Bell `.rbtn`, `.on` (accent) while column open; unread dot 7px #ff6b6b with 2px `--frame-solid` ring. Keep `aria-label` "Notifications" / "Notifications, N unread", `bell`, `bell-dot`, `aria-controls="shell-drawer"`.
9. Sign out: power icon stroke #ff8f8f, `data-testid="logout"`, `aria-label="Sign out"`.
10. Visuals stay 30/36px; each control gets a transparent 44×44 `::before` hit area.

## 6. Today band (`TodayDashboard.tsx`)

Top-attached, `width:min(800px,92%)`, padding `4px 14px 14px`, on every signed-in page.

- Tabs: `role="tablist"`; Today and Week are `role="tab"` (not buttons: Timeline already has buttons named Today/Week and QA matches exact names). Third control is a real `<button>` Collapse/Expand, tab-styled, `data-testid="today-collapse"`, `aria-expanded`, `aria-controls="today-body"`; collapsed by default under 900px (`isMobile()`).
- Grid `1.05fr 1.35fr 1fr`, gap 10:
  1. **Next up**: 38px icon stroke `--c-today`; 20px/600 accent label = due label of next open todo ("Overdue · 2d", "Due today", "Due Mon"); sub = title. Order: overdue first, then dueDate asc, then priority urgent→none. None: "Nothing due" / "Add a due date to see it here". Click opens details panel.
  2. **Summary**: 46px tile + person icon; "◆ {page title} · {selected list or 'All lists'}" (D16), "● {n} overdue · {n} due today", "◷ {h} h effort left". Keep `stat-overdue`, `stat-today`, `stat-effort` on the number spans; effort stays "{n}h" inside its span.
  3. **Focus** (2 rows): ring 104px (r 44, stroke 6, track `--line`), centre "{pct}%" 22px/600 + "{done} of {total} done" 11px; `data-testid="progress-ring"`, `role="img"`, `aria-label="{pct}% done"`. Below: focus todo title (accent 600) + "Focus · {due label}". Same order as Next up; Previous/Next move a cursor (wraps). Play (36px accent) opens focus todo details, `aria-label="Open focus todo"` (D3).
  4. **Date stack** 74px: HH / ••• / MM accent 22px, then "Sat, 28" 11.5px `--c-over`.
  5. **Calendar** Monday-first (D5); header muted 600; cells 22px; today accent fill; due dot 4px accent, overdue #ff6b6b. Keep `today-calendar`, `cal-day-YYYY-MM-DD`, `due-dot`, `due-dot-overdue`, per-day aria-labels.
  6. **Meters** three 10px vertical bars To do / Doing / Done, height = count/total. To do = `backlog`+`not_started`; Doing = `in_progress`; Done = `done`; `cancelled` excluded from all and from total. Design defect: at 96px the labels run together ("To doDoingDone"); make this card 120px, shrink the calendar.
- Week tab (D2): same cards, counts scoped to dueDate within this Mon–Sun; this week's calendar row gets `--line` bg.
- Focus quick toggle hides the band (move `:root[data-focus] .today` to the new class).

## 7. List page launcher (`HomePage.tsx`)

Bottom-attached, `width:min(640px,88%)`, padding `12px 12px 14px`, internal scroll. All List features stay (D4).

1. **Header**: `<h1>Todos</h1>` 14px; chips (11.5px, radius 6, bg `--line`): "All" + one per list (selected = accent/ink; keep `list-chip-selected`, `list-item`, `list-menu`, share/rename/delete via list menu), then "Overdue {n}" in `--c-over` as a toggle filter (`aria-pressed`, name starts "Overdue"). Right: icon buttons Filters (`filters-popover-toggle`), Sort (`SortMenu`, labels "Sort by"/"Sort direction"), Saved (`saved-menu-toggle`). Chips scroll horizontally on overflow.
2. **Rows** `.item` (padding 8px 12px, gap 12, radius `--r-sm`; hover + open row = `--card` bg):
   - 32px check tile (radius 10, bg `--card`, dot icon; done = accent + check). Must stay a native `<input type="checkbox">` (`todo-done`, `aria-label='Mark "{title}" as done'`), visually hidden inside the tile label.
   - Title 13.5px, one line ellipsis; still the `todo-row-open` / `Open details for "{title}"` button.
   - Sub-line 11.5px muted: due (`--c-over` overdue, `--c-today` today/soon; keep `DueChip`, `todo-overdue`) · `#tag` per tag (`todo-tag`, `todo-row-tag-*`) · subtasks x/y (`todo-row-progress`) · end chip.
   - Priority dot 8px at row end (urgent #e5484d, high #f08c2e, medium #e0b100, low `--muted`, none transparent) = existing `PriorityIcon` menu button re-skinned, 44px hit area, name unchanged (`Priority of "{title}": High`).
   - Actions (annotate, move, delete) in the existing actions toggle, right end, on hover/focus.
   - Done: strike-through + muted.
3. **Input pill** (44px, radius 999, bg `--card`, margin-top 8): search icon, input, "More options" chevron, "Ctrl K" kbd button (opens palette).
   - Input = existing add-todo title: `data-testid="todo-input"`, `id="new-todo-title"`, sr-only label "New todo". Placeholder exactly `Add a todo, search, or type ">" for commands`.
   - Typing filters loaded rows client-side by title (case-insensitive contains). Enter adds the todo (current validation/drafts), clears text and filter.
   - `>` as first char opens the command palette with the rest as query; clears the input.
   - "More options" toggles the existing start/due/effort/note/tags fields in a `.card` above the pill, same testids (`new-todo-start-date`, `new-todo-due-date`, `new-todo-effort`, `new-todo-note`, `new-todo-tags`). Open by default only if a draft field has a value.
   - Server search (`todo-search`) stays in the Filters popover.
4. Empty/loading/error ("No todos yet", status "Loading todos") inside the panel, same type scale.

## 8. Other pages

Each route renders its current content in the same bottom-attached `.att-bot.frame` panel, re-tokened (`.card`, `--r-card`, Rubik). No behaviour change.

| Routes | Panel width |
|---|---|
| Board, Timeline, Progress, Workflow | `min(1120px, 96%)` |
| Shared with me, Profile, Settings, Help, 404 | `min(760px, 92%)` |
| Log in, Sign up, Forgot/Reset password | no rail/band/column; centred 420px `.frame` card over Dusk wallpaper |

## 9. Right column (`Drawer.tsx`, `AppearancePanel.tsx`)

320px `.side.frame`, padding 12, gap 12, own scroll; pushes the screen.

- Keep `id="shell-drawer"`, `data-testid="drawer"`, `role="dialog"`, `aria-label="Notifications and settings"`; `aria-modal="false"`, no focus trap. Open → focus moves in; Esc / bell close and return focus to bell; route change closes. Close X (36px) in the Notifications card header.
- **Notifications** (`role="region" aria-label="Notifications"`): header + text "Clear" (`notifications-clear`). Rows: 8px dot (overdue #ff6b6b, today #f0a830), "**{title}** is {n} days overdue" / "is 1 day overdue" / "is due today", right meta 11px muted "{n}d" / "Today" (D14). Rows stay links (`notification-{id}`, mark read). Empty text unchanged.
- **Quick toggles** (`role="group" aria-label="Quick toggles"`): four 44px round icon buttons, 4-col. Hide done / Focus mode / Compact: `aria-pressed`, `toggle-hideDone|toggle-focus|toggle-compact`, localStorage `shell:prefs:v1`. **Blur** (D13): `role="switch"`, `aria-checked`, `aria-label="Blur"`, `data-testid="toggle-blur"`, bound to `useAppearance().setBlur` (server). Remove `blur` from `ShellPrefs` (`Drawer.tsx:69-92`) and the Appearance Blur switch (`AppearancePanel.tsx:173-186`); ignore a stale `blur` key in old storage.
- **Appearance** (`role="group" aria-label="Appearance"`, `appearance-panel`): header + right status "Saving…" / "Saved" / "Not saved" from a new `saveState` in `useAppearance` (pending / last PUT ok / last PUT failed); existing retry toast stays.
  1. Themes 4-col: 38px thumb (`/wallpapers/{key}-thumb.webp`) + short visible name (Dusk, Autumn, Mist, Nebula, Neon, Blush, Dunes, Alpine); `aria-label` = current full name from `lib/wallpapers.ts THEMES` ("Neon Glass", "Blush (light)"…) (D9). Keep `aria-pressed`, `appearance-theme-{key}`.
  2. Mode segmented Dark / Light / Auto (D6), `role="radiogroup"` + `role="radio"`; Light disabled under Terminal with the existing note.
  3. Style segmented Solid / Glass / Material / Terminal, radios.
  4. Wallpaper: 30px swatches radius 9, `role="radio"`, `aria-label` = exact label ("Larch valley"), `appearance-wallpaper-{key}`; then dashed "+" swatch opening the file input (`appearance-upload` button, `appearance-upload-input`, JPG/PNG/WebP, title "Upload your own image (JPG, PNG or WebP, up to 5 MB)").
  5. Seed row: 14px dot, "Seed", hex in JetBrains Mono (`appearance-seed`, `appearance-seed-hex`), right text button "Reset to Dusk" (`appearance-reset`).
  6. Credit: "Photo: {label} by {by} on Unsplash" (`appearance-credit`); custom = "Your image". Below, small `<details>` "Photo credits" with the existing list (`appearance-credits`, list named "Photo credits", photographer links).

## 10. Under 900px

Follow the reference's `@media (max-width:900px)` block: desk stacks; rail = top row (views pill horizontal; dots, vertical label, clock hidden; keep `menu-toggle` for secondary links); screen margin `0 10px 10px`; attached panels static full width with plain radius; column renders below the screen full width and the bell scrolls it into view; Glass loses blur. No horizontal scroll at 390px.

## 11. Locator contract and QA suite edits

These locators are what `qa/suites/*.json` uses today (exact unless "contains"). Keep them resolving by default.

**When a suite may change:**
- The redesign deliberately changes what a step checks (a role, a name, a control that moved or went away). Then update that step to the new UI.
- The step itself is wrong (checks something the app never did, or a wrong name). Then fix it.

**How:** in the ticket's PR, list every edited step as suite · step intent · old → new · reason (spec item, or why the step was wrong). Never edit a step to make broken behaviour pass. If unsure whether the app or the suite is wrong, ask the operator instead of picking one.


| Role / testid | Name | Where |
|---|---|---|
| navigation | Primary | rail |
| link | List, Board, Timeline, Progress, Profile, Settings, Help | rail |
| button | contains "Notifications" | bell |
| dialog | contains "Settings" | column |
| region | Notifications | notifications card |
| switch | Blur | quick toggle |
| group | Appearance | appearance card |
| radio | Solid, Glass, Material, Terminal, Dark, Light, Auto, 8 wallpaper labels | appearance |
| button | Neon Glass (and other full theme names) | theme tiles |
| list / link | Photo credits / photographer names | credits |
| button | contains Collapse / Expand | band |
| checkbox | Mark "{title}" as done | rows |
| button | Open details for "{title}", Priority of "{title}": {P}, Annotate "{title}", Delete "{title}" | rows |
| dialog | Command palette | Ctrl K |
| testid | view-switcher, logout, todo-input, todo-row, todo-done, todo-tag, todo-overdue, todo-search, filters-popover-toggle, filters-clear, saved-menu-toggle, list-item, list-chip-selected, list-menu, list-share-open, new-todo-*, breadcrumb, user-name, appearance-wallpaper-larch, toast | various |

Also keep every testid named in §5–9 and all `data-tour` anchors.

## 12. Decisions applied

| # | Topic | Applied | Why |
|---|---|---|---|
| D1 | Shared/Profile/Settings/Help missing from rail | muted icon links under dots | QA clicks them as Primary links |
| D2 | Week tab content undefined | same cards scoped to this Mon–Sun | cheapest meaningful, client-side |
| D3 | "Start focus timer" | play opens focus todo; no timer | timer = separate feature |
| D4 | launcher shows only title input | keep all features; extras under "More options" | dropping features is a product call |
| D5 | Sunday-first calendar | stay Monday-first | shipped |
| D6 | Mode Dark/Light only | keep Auto | shipped default; QA picks "Auto" |
| D7 | fixed due colours | keep per-theme derived | contrast-checked on 8 themes |
| D8 | no contrast floors in design formulas | design formulas → existing floors | identical where design passes |
| D9 | short theme names | short visible, full aria-label | QA "Neon Glass" |
| D10 | column vs modal | inline column, non-modal dialog | design + QA role |
| D11 | Google Fonts link | self-host @fontsource | no third-party request |
| D12 | no overdue badge | keep small badge | shipped signal + aria-label |
| D13 | blur in two places | one server-backed switch | fixes repo bug |
| D14 | notification clock times | relative "2d"/"Today" | no timestamps |
| D15 | "Saved" label | real PUT status | mock used localStorage |
| D16 | "List · Work" | page title · selected list | lift selected list into a small shell context |

## 13. Acceptance

1. 1440×960, List page, the reference's five todos seeded: matches `docs/design/caelestia-replica.html` for Dusk·Solid·Dark, Autumn Glass (blur on and off), Mist·Material, Nebula·Terminal, Blush·Material·Light, Alpine·Glass·Light — positions, sizes, radii, font sizes, colours (colours may differ only where a contrast floor moved a token; list those in the PR).
2. Glass visibly blurs wallpaper behind rail, band, launcher, column; Blur off = opaque; survives reload.
3. Every §8 route renders in its panel without overlapping the band at 1280×720 and 1440×960.
4. 390×844: no horizontal scroll; rail top row; column below; all controls reachable.
5. Keyboard: Tab order rail → band → page → column; Esc closes column; Ctrl K, `n`, `/`, `?` work.
6. `qa/suites/qh2-170-*.json`, `qh2-178-*.json` and every other suite pass; any suite edit follows §11 and is listed in the PR.
7. Unit tests updated for new markup; new tests for next-up/focus ordering, meter categories, Week scoping, launcher `>` and filter.
8. Real app end to end (API + web + DB) before merge: sign up, add dated todos, all 8 themes, upload wallpaper, reload, sign out.

## 14. Out of scope

API/DB/OpenAPI changes · focus timer · notification timestamps · new list/filter features · content changes on Board, Timeline, Progress, Settings etc. beyond tokens · new wallpapers or themes.
