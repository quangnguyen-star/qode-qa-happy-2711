# Gap report: Main.dc.html (target) vs apps/web/src @ bef69ef

Read-only. I read the whole design file: CSS 13–310, markup 311–985, and the script where a hole or click needed it. I read every frontend file named below. Code paths are relative to `apps/web/src/`, and design lines are given as `D:<line>`.

A design comment says it "mirrors quangnguyen-star/qode-qa-happy-2711 @ df2fef2". So the target is roughly the pre-launcher app, re-skinned onto a "Caelestia" shell. Several pages (Settings, Workflow, Todo panel) are therefore already close in structure.

---

## 0. Tokens: design name → code variable (stated once)

| Design (D:32–36, derive D:1003–1016) | Code (`lib/appearance.ts:336–364`, `index.css`, `appearance.css`) | Note |
|---|---|---|
| `--background` = frame, solid-dark L .10 | `--background` = frameSolid L .085; `--frame` / `--frame-solid` also exist | Same idea; the lightness differs a little. |
| `--card` = surface L .14 (glass .12, opaque) | `--card` (glass = translucent `tone(h,.4,.9,.07)`) | Glass card is see-through in code and opaque in design. Design glass translucency comes only from `.glass-blur` (D:228). |
| `--muted` = surface2 (.19/.17/.23/.12) | `--muted` = surface2, same table (`appearance.ts:179–184`) | Matches. |
| `--border` = opaque line L .27 | `--border` = **transparent** except Terminal (`:345`); `--line` = white 9% alpha | **Every design `var(--border)` must map to code `--line`** (or derive must emit an opaque border). This covers the Today-head divider, pager top, thread top, theme/wall tile borders, Terminal outlines, and the mobile rail bottom. |
| `--foreground` | `--foreground` / `--text` | Same. |
| `--muted-foreground` | `--muted-foreground` | Same. |
| `--primary`, `--ring` | `--primary`, `--accent`, `--ring` | Same. |
| `--primary-foreground` | `--primary-foreground` / `--ink` | Same. |
| `--due-over`, `--due-today` | same names (+ `--c-over` / `--c-today` aliases) | Same formula. |
| `--destructive` = due-over, `--warning` = due-today, `--info` = `--success` = `--due-soon` = accent (D:1016) | `--destructive/--warning/--info/--success` are **static oklch** in `index.css:19–23,51–55`, not derived; `--due-soon` = hue 200 | Derive should emit these 5 so delete buttons, flags and toasts follow the theme. |
| `--input` oklch(.55 0 0) dark / (.62) light | same (`index.css:25,57`) | Matches. |
| `--radius` 10 / glass 16 / material 12 / terminal 2 | `.625rem`, `1rem`, `.75rem`, `.125rem` | Matches. |
| `--R` 20px, terminal 3px (D:32,43) | `--R` 20, **material 24**, **terminal 4** (`appearance.css:46,54`) | Set material to 20 and terminal to 3. |
| `calc(var(--R) - 4px)` (cards 16) | `--r-card` 16, **material 20**, terminal 3 | Use R-4 everywhere. |
| `--font` Rubik; terminal `ui-monospace,"SFMono-Regular",Menlo,Consolas` | Rubik; terminal "JetBrains Mono" first | Change the terminal stack. |
| base font-size **14px** (D:32) | `.desk` 13px (`shell.css:15`), `.lh` 13px, `.side` 13px | Use 14. |
| Icons: Material Symbols Rounded, opsz 20, FILL 0, FILL 1 when on (D:12,188–189) | lucide-react + hand-made SVGs | Load the font (Google Fonts is allowed) or map each glyph to lucide. Glyphs used: done_all, menu/close, checklist, view_kanban, view_timeline, trending_up, group, hub, help, palette, notifications, logout, keyboard_arrow_up/down, more_horiz, edit, share, delete, add, check, flag, swap_horiz, chevron_left/right, search, person, shield, lock, warning, content_copy, upload, image, send, check_circle, error, info. |
| Terminal headings: `.h::before "[ "` / `::after " ]"`, **no lowercase**, only on `.h` (D:37–38) | all `h1,h2,h3,.h`, plus `text-transform: lowercase` (`appearance.css:65–75`), `.side-h` lowercase (`column.css:51`) | Narrow to `.h` and drop the lowercase. |
| Glass: `.glass-blur .plain,.card,.col,.dsec{bg card 72%; blur(18px) saturate(140%)}`, and `.main` mask removed (D:228–229). Frame stays `--background`. | Glass blurs **frames** (`--fx: blur(22px) saturate(150%)` on `.desk`, rail, att panels, `appearance.css:81–108`); the wallpaper sits behind the desk | Different model. The design blurs content cards over the wallpaper, not the frame. |

---

## 1. Shell: frame, rail, Today band — **major diffs**

### Frame / content
- Layout. Design D:39,61,79 puts the frame in a flex row: rail (transparent) | `.content` (margin `10px 10px 10px 0`, radius R, `background-color:var(--muted)`, wallpaper class `wp-*` **on .content**, cover/center). Inside it: Today band on top, then `.main`, which scrolls with padding `20px max(20px,(100% - 1024px)/2) 32px`, a 28px top / 20px bottom fade mask, and thin scrollbar `color-mix(foreground 28%)`. Pages render as floating `.card` / `.plain` blocks on the wallpaper.
  - Code: `.screen` holds two absolutely-positioned frame panels, `att-top` and `att-bot`. The bottom panel's width is chosen per route (640/1120/760) and the page lives inside a frame-coloured panel (`AppShell.tsx:180–206`, `shell.css:32–145`).
  - Change: replace att-top/att-bot with a column layout (band + scrolling `.main`). Drop `data-panel` widths, `--band-h` and the ResizeObserver (`AppShell.tsx:56–64,126–140`).
- `.screen::before` overlay. Code adds rgb(0 0 0/.12), or white .08 in light (`shell.css:52–63`). The design has no overlay, so remove it.
- `.drawer-on .content{margin-right:0}` (D:62). Matches `.drawerOpen .screen` (`shell.css:46`).
- Terminal. The design has no outline on .content; code has `outline:1px solid var(--border)` (`shell.css:49`). Remove it.
- Focus ring is `2px solid var(--ring)`, offset 2 (D:191). Code uses `--accent`, which is the same value. OK.

### Rail (D:45–60, 316–340)

Design order, top to bottom: logo → (mobile menu) → `nav[aria-label=Primary]` pill → spacer holding the vertical label → clock → **Appearance** (palette) → **Notifications** bell → **avatar (Profile)** → Sign out.

| Item | Design | Code now | Change |
|---|---|---|---|
| Rail box | width **56px**, gap 10, padding `12px 0 14px`, bg **transparent** (D:45) | width 52, bg `var(--frame)` (`rail.css:3–16`, `shell.css:23–30`) | 56px; transparent. |
| Logo | button 36×36, radius 12, bg primary, colour primary-fg, glyph `done_all` 22px FILL 1 (D:46,74,317) | 20×20 accent-coloured star SVG link (`Rail.tsx:97–101`, `rail.css:48–55`) | Rebuild as a filled 36px tile. Keep aria-label "qa-happy-2711 home". |
| Nav pill | `.rnav` bg card, radius 999, padding 5, **gap 3**; buttons **34×34**, colour **foreground**, hover bg muted; on = primary bg + primary-fg, icon FILL 1 (D:47–54) | pill gap 4, buttons 30×30, colour muted-fg, hover changes colour only (`rail.css:63–91`) | Sizes and colours as in the design. |
| Nav items | **Todos** (checklist, active on /, /board and /timeline, returns to the last todo view), **Progress** (trending_up), **Shared with me** (group), **Settings** (hub), **Help** (help). Board, Timeline and Profile are **filtered out** (D:1472). All are buttons with `title=label`. | 4 pill links (List/Board/Timeline/Progress) + 3 dots + secondary links (Shared/Profile/Settings/Help) in `#rail-more` (`Rail.tsx:113–159`) | One pill of 5 items. **Locator conflict, see §Locators #1.** |
| Overdue badge | on Todos: top 2 right 2, min-w 18, padding 0 4, line-height 18, font 11, bg `--destructive`, colour `--background` (`#fff` in light) (D:55–56); aria "Todos, N overdue" | 16px, #ff6b6b, top/right −2, font 10/600 (`rail.css:100–115`); aria "List, N overdue" | Restyle. Keep the "List" accessible name per the locator. |
| Dots | **not rendered** (CSS exists at D:59, no markup) | 3 dots (`Rail.tsx:137–141`) | Remove. |
| Vertical label | text "qa-happy-2711", letter-spacing **.08em**, hidden when height ≤720 (D:41,58,329) | "qa-happy · {title}", .06em, no height rule (`Rail.tsx:160–164`) | Change the copy, spacing and media rule. |
| Clock | two spans: HH (foreground) / MM (primary), 13px/600 tabular, **no icon**, aria-label "11:06"; hidden at height ≤600, where the rail gap becomes 6 and padding 8 (D:42,60,330) | calendar SVG on top, role=img, label "Weekday d, hh:mm" (`Rail.tsx:165–172`) | Drop the icon. Add the max-height rules. |
| Appearance button | `.rbtn` **44×44**, icon palette, `aria-expanded`, opens the drawer on its **Appearance tab** (D:332, 1478) | **missing** (Appearance renders inside the bell drawer) | Add it. **See §Locators #4.** |
| Bell | `.rbtn` 44×44, colour foreground; `[aria-expanded=true]` colour primary + bg muted; unread dot top 9 right 10, **9×9**, `--destructive`, no ring (D:51–57,333–336) | 36×36, muted-fg; dot 7×7 at 7/7 #ff6b6b with frame ring (`rail.css:144–185`) | Resize and recolour. |
| Avatar | 34×34 circle, bg primary, initial 14/700; `.on`/hover = ring `0 0 0 2px bg, 0 0 0 4px primary`; aria "Profile, {name}", `aria-current` on /profile; terminal radius 3 (D:75–77,337) | **missing** (Profile is a secondary nav link) | Add it. Needs the user's displayName/email in Rail props. |
| Sign out | `.rbtn` 44×44, glyph `logout`, colour **foreground** (D:338) | 36px power SVG, colour #ff8f8f (`Rail.tsx:188–193`, `rail.css:168–171`) | Restyle. Keep `data-testid="logout"`. |
| Terminal | `.rnav` radius 3 + 1px border (D:48) | same (`rail.css:92–98`) | OK. |
| Desktop overflow | rail `overflow-y:auto`, scrollbar hidden (D:40) | none | Add. |

Behaviour:
- The design's Appearance and bell buttons switch the **same drawer** between two tabs. Clicking the active one closes the drawer (D:1478).
- Opening the drawer closes the Todo panel.

### Today band (D:63–69, 190, 344–385)

Verdict: **major. Rebuild from scratch.**

- **Container.** The band is in normal flow, `align-self:center`, width **min(880px, calc(100% − 80px))**, bg `--background`, radius `0 0 R R`, padding `10px 14px 14px`, with concave corners from radial-gradient ::before/::after (none in Terminal).
  - Code: `.att-top`, width min(800px, 92%), `.band` padding `4px 14px 14px` (`shell.css:103–113`, `band.css:5–8`).
- **Head row** (D:345–351): flex, space-between, gap 8, padding 0 2.
  - Left: `h2.h` "Today" (13px/600, primary), then a `.dbox` pill (radius 999, padding 4 12, 600, baseline gap 8). The pill holds "11:06" at 16px primary tabular (the ":" at opacity .6) and "Sun, 29 Nov" at 12px `--due-over`, with aria-label "11:06, Sunday 29 November".
  - Right: `.btn.ghost.sm` with chevron icon 16 + "Collapse"/"Expand", `aria-expanded`.
  - When open, the head gets `padding-bottom:10px; border-bottom:1px solid var(--border)` (→ `--line`).
  - Code has Today/Week **tabs** plus a "Collapse" tab with a bar icon (`TodayDashboard.tsx:213–256`, `band.css:17–52`). Remove the tabs and the Week scope. Put `data-testid="today-collapse"` on the ghost button.
- **Body** (D:353–383): flex wrap, gap 10, margin-top 12. Two `.dbox` cards: bg card, radius R−4, padding 12 14; Terminal adds a 1px border (D:68–69).
  1. **Calendar.** Grid of 7 cols × **28px**, gap 2, 12px, centred. Title row "November 2026" (600, left, full-row). Weekday headers muted (Mo…Su). Days are 28px tall, line-height 28, round. Today = primary bg / primary-fg. Dot 4px at bottom 1, primary; overdue = `--due-over`; on today the dot is primary-fg. `role=group aria-label="Calendar"`.
     - Code: grid of `minmax(0,1fr)` cells, 22px tall, 11.5px, no month title, week highlight, `aria-label="Calendar, {Month Year}"` (`TodayDashboard.tsx:68–123`, `band.css:271–318`).
  2. **Stats card**, `flex:1 1 380px`, gap 18:
     - **Ring.** 120×120, r 50, stroke 10, track `--muted`, progress primary with round caps. Centre text is pct at 26px/700 and "X of Y done" at 11.5 muted. Aria "{pct}% done, {done} of {total} todos".
       - Code: 104px ring, r 44, stroke 6, track `--line`, aria "{pct}% done" (`:125–154`). Keep `data-testid="progress-ring"` on the svg.
     - **3 tiles.** Grid of 3 × 1fr, gap 8. Each tile: bg muted, radius 12, padding 8 10. Label 11.5: "Overdue" in due-over, "Due today" in due-today, "Effort left" muted. Value 22/700.
       - The effort value carries a `<span> h</span>` at 13/500, plus a sub-line "of {planned} h planned" (11, muted) and `title="Sum of Planned effort (h) on todos that are not done"`.
       - Code shows these as text lines in a "Summary" card (`:287–317`). Move testids `stat-overdue`, `stat-today` and `stat-effort` onto the value divs. **See §Locators #6.**
     - **Stage bar.** 8px, radius 999, bg muted, one segment per stage, coloured by `stageTone` (D:1054–1055). Default hex colours are replaced by category tones from the theme: backlog = muted-fg 45%/muted, not_started = muted-fg, in_progress = primary 55%/muted, done = primary, cancelled = due-over 55%/muted. Legend 11.5 muted, 8px rounded swatches, "{name} {count}", `role=img` with aria "{name} {n}, …".
- **Remove from code:** "Next up" card, "Summary" card, Focus card (ring + prev/play/next), date stamp, To do/Doing/Done meters (`TodayDashboard.tsx:259–369`, `band.css:70–363`). This also makes `lib/today.ts` focusOrder/meterCounts/scope unused.

Behaviour:
- **Default open state is per page group.** The band is open on List/Board/Timeline and collapsed elsewhere, and the choice is remembered per group (D:1281). Code starts collapsed only on mobile.
- **Auto-collapse on scroll.** It collapses when `.main` scrolls past 48px and reopens at ≤2px. Clicking Expand while auto-collapsed pins it open (D:1478 onMainScroll/toggleDash). Code lacks this.
- Focus mode (`.focus .today{display:none}`, D:305) matches `:root[data-focus] .att-top`.

---

## 2. View switcher — **missing in code**

- Design (D:70–73, 392–397). Shown only on /, /board and /timeline, above the page in a flex row with margin-bottom 12.
  - `.vseg`: role=tablist, aria-label "Todo views". inline-flex, padding 4, gap 2, radius 999, bg `--background`.
  - Buttons: role=tab with `aria-selected`; min-height 34, padding 0 14, radius 999, transparent, muted-fg, 13px, gap 6, icon 16 (checklist / view_kanban / view_timeline). Labels "List", "Board", "Timeline".
  - On: primary bg / primary-fg / 600. Terminal radius 2.
- Code: none. Board has its own text nav "List | Board" (`BoardPage.tsx:371–379`), which should be removed. Timeline has none.
- The tour's "Switch views" step anchors to the rail nav in the design (`tour.nav`, D:320). Code anchors `data-tour="view-switcher"` on the rail nav (`Rail.tsx:113`), so that can stay.
- **Locator: `data-testid="view-switcher"` currently sits on the rail `nav`.** See §Locators #2.

---

## 3. List — **major diffs**

The design's List is the pre-launcher layout inside a `.card`: radius R (20), bg card, padding 24, gap 16 (D:80, 401–539). Code is the "launcher" (`HomePage.tsx:262–580`, `pages/launcher.css`).

Structure, in order:

1. **Heading.** `h1.h.h1` "Todos" at **24px/600, −.01em** (D:82, 402). Code `.lh-h` is 14px/600 (`launcher.css:21–26`).
2. **Lists nav** (`nav aria-label="Lists"`, column, gap 12; row wrap gap 8) (D:403–451):
   - **"All"** and each list name are `.btn.sm`: min-h 32, padding 0 10, 12px, 500, radius `radius−2`. Selected is `.sel` (border primary, bg background, fg foreground, 600); unselected is `.ghost` (D:86,89,93,1478).
     - Code `.lh-chip` is 6px radius, 11.5px, bg `--line`, and selected is accent-filled (`launcher.css:54–74`). Restyle.
   - **More (⋯) per list.** `.btn.sm.ghost.ib` 32×32, icon more_horiz 16, aria "{moreAria}" with `aria-haspopup=menu`, title "More".
     - The menu is `.pop` (abs, top 36, left 0, w 144, bg card, radius 14, shadow `0 8px 24px -6px rgb(0 0 0/.55)`, padding 4). Items are `.mi` (min-h 34, padding 0 12, radius 10, 13px, icon 15 with margin-right 8, opacity .8): Rename (edit), Share (share), Delete (danger colour `--destructive`) (D:260–264, 419–425).
     - Code uses a fixed-position tailwind menu with bordered ghost Buttons and no icons (`ListsPanel.tsx:291–345`).
   - **Rename inline.** Labelled field "List name" (`.inp.sm`) + Save (`.btn.sm`) + Cancel (`.btn.sm.ghost`). Code is similar; restyle only.
   - **Share popover.** `.pop.pad` (padding 12, gap 12, w 320, top 36): email field "Email address" (+ placeholder), Share button with icon, Close icon button. Below it: "Not shared with anyone" (`.small`) or rows "{email} [Stop sharing]" (D:426–437). Code uses `SharePopover.tsx`; check its copy and restyle it to `.pop`.
   - **New list.** A `.btn.sm.ghost` "+ New list" (add icon 14). Clicking it opens an inline form: input 160px `.inp.sm`, placeholder "List name", aria "New list name"; then **Create** (`.btn.sm`) and **Cancel** (ghost) (D:440–447).
     - Code shows an always-present 20px chip input "+ New list" plus a "Create list" button that appears once text is typed (`ListsPanel.tsx:188–205`, `launcher.css:100–146`). **See §Locators #9.**
   - The list error shows as `.err` 12px destructive.
3. **Add row** (D:453–456): `.small` "Press N or use New todo to add one." on the left; primary `.btn` "+ New todo" (`aria-haspopup=dialog`) on the right, which opens the **New todo modal**. Code has the bottom input pill "Add a todo, search, or type '>' for commands" + chevron + "Ctrl K" (`HomePage.tsx:540–570`, `launcher.css:422–501`). Remove the pill.
4. **Filter row** (D:458–496). Flex wrap, gap 8, position relative, in this order:
   - `.chipt` "Overdue ({n})": min-h 32, padding 0 14, radius 999, bg muted, 12px; on = primary/primary-fg (D:256–257). It is `aria-pressed` and keeps `data-testid="quick-overdue"`.
   - `.chipt` "✓ Show done ({n})" / "Hide done": check icon 14, disabled when a Done-stage filter is active. **Missing in code.**
   - Search: `input#todo-search.inp` type=search, placeholder "Search by title", **224px**, with an sr-only label "Search todos". Code hides search inside the Filters popover when compact (`FilterBar.tsx:183`), so the `/` shortcut targets a hidden field.
   - `.btn.sm.sec` "Filters" / "Filters (n)" with `aria-expanded`. Code is an icon button with a badge (`FilterBar.tsx:150–168`). The **non-compact branch of FilterBar already matches** this text-button form (`FilterBar.tsx:169–179, 355–375`).
   - Sort group (`role=group aria-label="Sort todos"`, gap 8): two `select.inp.sm`. The first has aria "Sort by" and options Manual order / Priority / Expected end / Actual end / Created / Title. The second has aria "Sort direction", Ascending/Descending, and is disabled when Manual order is selected. Code uses `SortMenu compact` (an icon + popover). Use the non-compact SortMenu and check its option labels and order.
   - `.btn.sm.sec` "Saved" with `aria-expanded`. Code is an icon button.
   - **Filters popover**: `.pop.pad` at top 40, left 0, w 288. Sections Priority (chipt per level) / Stage (select "Add a stage filter") / Expected end (chips "Overdue", "Expected end today") / Tag (chips) / "Clear filters" `.btn.sm.sec` (D:470–476). Code content matches; restyle the chips to `.chipt` and the box to `.pop`. Code wraps options in `<optgroup>` per category, but the design is a flat list.
   - **Saved popover**: `.pop.pad` at top 40, **right 0**, w 320. Contains a select "Choose a saved filter"; a delete icon button (`.ib.del`, hover due-over 14%) when one is selected; `.btn.sm.out` "Save current filters"; and an inline form "Saved filter name" (maxlength 60) + "Save filter" (D:479–487). Code has rename as well; keep or drop it. Restyle.
   - **Active filters row** (`role=group aria-label="Active filters"`): `.chipt` "{label} ×" (close icon 13) + `.btn.sm.ghost` "Clear all". Code is close; restyle. Chip labels: "Search: x", "Tag: x", "Priority: x" (none → "No priority"), "Stage: x", "Overdue" / "Expected end today" (D:1319–1323).
5. **Confirm done inline**: `.confirm` (bg muted, radius R−6, padding 8 12, gap 8) "{n} subtasks are still open. Mark done anyway?" with buttons [Mark done] (`.btn.sm.danger`) and [Cancel] (`.btn.sm.sec`) (D:498–500, 243, 1357). Code `ConfirmInline` is unstyled (`confirm-inline.tsx`). Add the `.confirm` box styling. Code copy comes from `lib/confirm-done.tsx:14`; check it matches.
6. **Empty state.** `.empty`: bg muted, radius R−4, padding 32, centred, gap 6, **no border**. h2 18px, body muted, `.btn` margin-top 8 (D:242, 502–504).
   - Three variants: "No todos match" / "Nothing fits the current search and filters." / [Clear filters]; **"All caught up" / "{n} done todos are hidden. Use Show done to see them." / [Add a todo]**; and "No todos yet" / "Add your first todo to start planning." / [Add a todo] (D:1478 emptyTitle).
   - Code `EmptyState` has a dashed `--line` border, p-8, h2 text-lg (`ui/empty-state.tsx`) and lacks the "All caught up" variant.
7. **Rows** (`ul` column gap 8; `li.item`; D:244–259, 505–524):
   - **Item.** Radius 14, bg **muted**, padding 8 12. Clicking the row opens the panel. Done rows dim `.rowx` to opacity .6.
     - Code `.lh-item` is transparent with a card bg on hover, radius r-sm (`launcher.css:237–244`).
   - **Row.** `.rowx` flex, gap 12, in this order: **checkbox → flag → body → move select → delete**.
     - Code order is tile-checkbox → body → priority dot (CSS `order:10`, after actions) → mobile ⋯ → move → "Delete" text (`HomePage.tsx:358–457`, `launcher.css:359–362`).
   - **Checkbox** `input.ck`: native, appearance none, **20×20 circle**, border 2px foreground 40%. Hover border primary; checked bg + border primary with a white check drawn by ::after (8×4, border 2px primary-fg, rotated −45°). `.just` gives the pop + ring animation and the row settles to .4 opacity over .9s (D:194–212).
     - Code is a 32px rounded-square tile with a lucide Check (`HomePage.tsx:364–383`, `launcher.css:300–355`). Keep `data-testid="todo-done"` and aria `Mark "{title}" as done`.
   - **Flag.** `button.flag` 28×28 holding a material `flag` icon 16, filled unless priority is none. Colours: urgent due-over, high due-today, medium primary, low muted-fg, none muted-fg 60% (D:258–259). Menu `.pop` at top 30, w 112, `.mi` `role=menuitemradio`; `.mi.on` gets bg muted.
     - Code `variant="dot"` is an 8px dot with hard-coded #e5484d/#f08c2e/#e0b100 (`launcher.css:363–402`, `PriorityIcon.tsx:88–94`). Use `variant="flag"` restyled. Its COLOR map (`PriorityIcon.tsx:17–23`) uses destructive/warning/info/success, which is wrong per the design: medium should be primary and low muted-fg. Aria `Priority of "{title}": {P}` already matches.
   - **Body.** flex 1, wrap, column-gap 12, row-gap 4:
     - Title `button.ttl-btn.tt` at `flex:1 1 192px` (14px, inherits). Done = line-through + muted. Aria "Open details for "{title}"" (`OpenTodoButton` matches; restyle).
     - **Due pill** `.pill` (radius 999, 1px `--input` border, padding 0 8, 12px, line-height 20). Kinds: `k-overdue` due-over border+text; `k-today` due-today + 500; `k-soon` primary 55% border + primary text; `k-upcoming` / `k-doneLate` muted text. Labels: "{n}d overdue", "Due today", "Due in {n}d" (≤3), "Due {Mon d, yyyy}", "Done {n}d late" (D:1205–1213).
       - Code shows a plain "Expected end: {date}" text plus a plain DueChip separated by "·" (`HomePage.tsx:386–402`). Drop the "Expected end:" text and use the pill. Check that `DueChip` label strings match.
     - **Tags** `.tag`: radius 999, bg `--muted`, padding 0 8, 12px, line-height 22, **no "#"**. Code renders "#tag" text.
     - **Subtasks** "{done}/{total}" at 12px muted, plain text. Code uses the `SubtaskProgress` component; check it renders the same.
   - **Move select.** `select.inp.sm`, max-width **128px**, options "No list" + lists, aria `Move to list for "{t}"`, **always visible** (D:520).
     - Code shows it only on hover/focus (opacity 0), max-w-24 (96px), and behind a ⋯ toggle on mobile (`HomePage.tsx:416–431`, `launcher.css:404–412`). Remove hover-hide and the mobile actions toggle.
   - **Delete.** `.btn.sm.ghost.ib.del` 32×32, icon `delete` 16, title "Delete", aria `Delete "{t}"`; hover colour due-over on bg due-over 14%. Code is a text "Delete" ghost button.
8. **Pager** (D:138–141, 526–538). **Missing in code.**
   - `nav.pager aria-label="Todo pages"`: border-top 1px `--border`, padding-top 12, margin-top 4. Left: `.small` "{a}–{b} of {n}[, {k} done hidden]".
   - Right: prev/next `.btn.sm.ghost.ib` (chevrons; aria "Previous page"/"Next page") and `.pnum` page buttons (32px round; on = primary, 600, `aria-current=page`) with "…" gaps. Then select "Todos per page" offering 10/20/50, default 10.
   - Client-side paging over the filtered list.

Behaviour (List):
- **Done todos are hidden by default** (`showDone:false`). "Show done ({n})" reveals them. A just-ticked row stays visible ~0.9s with the settle animation (D:1313–1316). The drawer's "Hide done" toggle mirrors `!showDone`. Code shows done rows by default and hides them only through the drawer pref.
- **Ticking done** shows toast "Marked "{t}" done" with Undo. Unticking shows "Reopened "{t}"" (D:1226–1235). Check that code's messages match.
- **Every delete** asks the **confirm modal** first, then hides the row with an Undo toast (D:1155). Code does the Undo toast only, with no modal (`use-undoable-delete.ts`). See §Confirm dialog.
- **Not in the design; remove from code:** typing in the pill quick-filters rows (`HomePage.tsx:243–245`); ">" in the input opens the palette (`:251–260`); the inline "More options" card (`:465–539`); the "Ctrl K" chip; `.lh-item.is-open` highlight.

---

## 4. Todo panel (details) — **minor diffs** (structure matches; styling and a few controls differ)

- **Shell** (D:265, 269, 886). Fixed right, **width 448**, padding 16, gap 16, bg `--background`, **border-left 0**, **radius `R 0 0 R`**, shadow `0 6px 16px -2px rgb(0 0 0/.7)`, z 21, slide-in animation `m-slide .2s` (D:208,215).
  - Code: `max-w-md` (448), `border-l` input, no radius, `shadow-lg`, z-40, no animation (`TodoPanel.tsx:386–395`).
- **Header.** `h2.h.h2` "Todo details" at **16px/600**, plus a status `.small` "Saved". **Close is an icon-only** `.btn.ghost.ib` 36×36 (close 16), aria "Close details", title "Close" (D:887).
  - Code: `text-lg` heading and a text "Close" button (`TodoPanel.tsx:195–209`).
- **Section headings** `h3.h3s`: **12.5px/600 muted, not uppercase** (D:84). Code: `text-xs font-medium uppercase tracking-wide` (`TodoPanel.tsx:144`, `TodoThread.tsx:305`).
- **Fields.** Title `.inp` (h 36, radius `radius+2`, **border transparent**, bg foreground 7%, focus border primary, D:192,233). Description textarea rows 4 with hint "Up to 2000 characters". Stage select.
  - Code inputs use a visible `--input` border and `rounded-[var(--r-sm)]` (`ui/input.tsx`), and the description is a click-to-edit `NoteEditor` with Edit/Clear buttons (`NoteEditor.tsx:65–90`). The design shows an always-editable textarea.
- **Priority.** Flag button + label text + `.pop` menu. Code renders flag + label (`showLabel`). Restyle the flag.
- **Tags.** `.tag` pills with a 12px close icon. The add input is `.inp.sm` 128×28 with placeholder "Add tag" and aria "Tag", **no visible label** (D:893).
  - Code: bordered pills, and the input sits under a visible "Tag" Field label (`TagEditor.tsx:69,83–89`).
- **Schedule and effort.** `.inp.sm` dates with 13px field labels; effort width 96 with hint "0 to 999". Code `PlanningFields` matches labels and hint; restyle inputs.
- **Subtasks.** `.small` "{d} of {t} done".
  - Empty: `.empty` padding 16 "No subtasks yet" / "Break this todo into smaller steps."
  - Rows: "::" grip, `.ck.sm` 18px, title, up/down `.ib` ghost (keyboard_arrow icons), delete `.ib.del`.
  - Add: field "New subtask", placeholder "Subtask title", `.btn.sm.sec` "Add" (D:895–901).
  - Code `Subtasks.tsx` also has rename; check its empty copy; restyle.
- **Attachments.** `.empty` padding 16 "No images yet" / "Attach a PNG or JPEG up to 2 MB." + `.btn.sm.out` "🖼 Add image" (D:902). Code has "No images yet" (`Attachments.tsx:178`); check the body copy; restyle.
- **Progress.** Due `.pill` + "Actual end: …" + "Annotations: n" inline in one wrap row, 14px (D:903). Code uses three stacked elements. Make them inline.
- **Thread** (D:904–915). Border-top 1px `--border`, padding-top 12, gap 10. **h3 "Thread" 15px/600** (not small uppercase). Textarea min-h 96, placeholder "Write a comment (Markdown supported)". `.btn.sm.sec` "➤ Post" with aria "Post comment".
  - Comments: bg muted, radius 12, padding 10 12, timestamp `.small`, text pre-wrap, delete `.ib.del`. Activity: `.small` "{text} · {at}".
  - Code has an Edit comment flow and a "No comments yet" empty state (not in the design). Keep them unless told otherwise.
- **Confirm-done inline** inside the panel uses `.confirm` (D:891). Same as the List.

---

## 5. New todo modal — **missing in code**

Design (D:301–303, 933–955):
- `.scrim.center`: fixed, z 30, bg rgb(0 0 0/.4), centred, padding 16, fade animation. Clicking the scrim closes it.
- Dialog `role=dialog aria-modal aria-labelledby="new-todo-title"`: width min(560px, 92%), bg `--background`, radius R, padding 20, gap 14, shadow `0 10px 30px rgb(0 0 0/.5)`, `m-pop` animation.
- Header: `h2.h.h2` "New todo" + ghost 36px close button (aria "Close").
- Form: wrap, gap 12.
  - **Title** (full width): `input#todo-input`, placeholder "What needs doing?", aria "New todo".
  - **Start date**, **Expected end** (date `.inp`), **Planned effort (h)** (number, 112px, placeholder same).
  - **Description**: textarea rows 2, placeholder "Description (Markdown supported)", full width.
  - **Tags**: chip-input inside an `.inp` box (min-h 36, padding 4 6). It shows `.tag` chips with remove buttons and an inner input aria "Add tag" (placeholder `form.tagPh`). Hint: "Enter or comma adds a tag · Backspace on an empty field removes the last one".
  - Footer right: `.btn.sec` "Cancel" + `.btn` "Add".
  - Errors under each field (`.err`).
- Opens from: the "New todo" button, the **N** key, and the palette "New todo". Focus goes to #todo-input. **Esc** closes (D:1478 onKey).
- Code today: the same fields live in the List's inline "More options" card + pill (`HomePage.tsx:464–576`). Tags there are a comma-separated text input with hint "Separate tags with commas". The validation/mutation logic and drafts (`useDraft`) can move into the modal.
- **See §Locators #3.**

---

## 6. Drawer (notifications, quick toggles, appearance) — **major diffs**

**Container** (D:266–268, 855–881): `aside.drawer`, **not role=dialog**, aria-label "Notifications and quick settings" or "Appearance". Width 320, padding **10**, gap 12, relative column in the frame, thin scrollbar.
- Code: `div#shell-drawer role=dialog aria-modal=false aria-label="Notifications and settings"`, padding 12, sticky (`Drawer.tsx:189–198`, `column.css:4–19`). **See §Locators #4/#5.**

**Two tabs:** the bell shows Notifications + Quick toggles; the rail palette button shows **Appearance alone**. Code shows all three cards stacked (`Drawer.tsx:199–240`).

**Notifications card** (`.dsec`: bg card, radius R−4, padding 14, gap 12; Terminal border):
- Header `h2.h` "Notifications" 14/600 (code `.side-h` 13px).
- Buttons: `.btn.sm.out` **"Clear"** (32px tall, border `--input`, bg background, radius radius−2, 12px; disabled when empty) and **"Close drawer"** `.btn.out.tall` **44×44** with close icon 16.
  - Code: Clear is an 11.5px muted text link; close is a 36px round ghost (`column.css:64–99`).
- `section aria-label="Notifications"` holds either the empty text "You are all caught up. Overdue and due-today tasks show up here." (`.small` at 14px; code 12.5px, same copy) or rows.
  - Rows are `button.ditem`: min-h 44, padding 4 8, radius 8, 14px, hover muted. Text is **"{title} is overdue"** / **"{title} is due today"**, plain.
  - Code rows are Links with a coloured 8px flag, bold title, "is N days overdue" and a right-hand meta "2d"/"Today", separated by `--line` dividers (`Drawer.tsx:214–228`, `column.css:102–146`). Change the copy and drop the flag, meta and dividers.
- Clicking a notification marks it read and goes to "/". Code does the same.

**Quick toggles card** (`.dsec role=group aria-label="Quick toggles"`, grid **2 cols**, gap 8, no heading):
- `.dtog` text buttons: min-h 44, radius 14, bg muted, 14px; on = primary/primary-fg. `aria-pressed`. Labels **"Hide done"** (on by default, mirrors the List's show-done), **"Focus"**, **"Compact"**. Only **3** toggles (D:272–273, 863, 1478).
- Code: a "Quick toggles" heading, 4 icon-only round buttons (Hide done, Focus mode, **Blur**, Compact) in 4 columns (`Drawer.tsx:231–239`, `column.css:149–174`). Move Blur to Appearance as "Glass blur" (see below; **§Locators #5**). Rename "Focus mode" to "Focus".

**Appearance card** (`.dsec#ap-sec role=group aria-labelledby=ap-h`, gap **18**, D:866–878). Code: `AppearancePanel.tsx:35–186`, `column.css:176–328`.
- **Header.** `h2#ap-h.h` "Appearance" (focus target on open) + `.btn.ghost.ib` close (aria "Close appearance", icon 18). Code has a save-state status ("Saving…/Saved") and no close button. The design has no save status; keep the status or drop it.
- **Sections** are `.sec` (column, gap 8) headed by `h3.h` at 14px/500: "Themes", "Mode", "Style", "Wallpaper". Code uses `<p class="side-lbl">` at 11px muted.
- **Themes.** Grid of **2 cols**, gap 8. `button.theme`: min-h 44, column gap 4, radius radius−2, **border 2px `--border`**, padding 4, 12px/500, left-aligned. Thumbnail `<i>` is **48px** tall, radius 4, cover. The **visible label is the full name**. `aria-pressed`; on = border primary + `0 0 0 2px ring` (D:276–278).
  - Code: 4 cols, 38px img, 10.5px centred, short name visible + full name as aria-label.
- **Mode.** `role=radiogroup aria-label="Mode"`, grid of 3, gap 4. `.radio`: min-h 32, radius 999, **bg muted per button**, 12px; on = primary. Light is disabled in Terminal with title "Terminal is dark-only" (D:279–281).
  - Code: a segmented track (bg `--line`, 30px buttons, 11.5px) plus an extra note line when Terminal hides Light (`AppearancePanel.tsx:84–86`). The design has no note line.
- **Style.** Same as Mode, with 4 columns.
- **Wallpaper.** Radiogroup, grid of **4 cols**, gap 8. `.wall`: height 40, full cell width, radius radius−2, border 2px `--border`; on = primary + ring. The aria-label is the wallpaper label (D:282).
  - Code: 30×30 swatches in a flex wrap plus a "+" dashed upload tile.
- **Upload** is a separate `.btn.sm.out` "⬆ Upload wallpaper", followed by `.small` "JPG, PNG or WebP, up to 5 MB." Code uses a "+" tile whose title holds the hint.
- **Credit.** `.small` "Photo by **{by}** (link) on Unsplash". Code: "Photo: {label} (link) by {by} on Unsplash". Change the copy.
- **Photo credits** `<details>`, summary min-h 44, padding 12 0. Code is the same idea; restyle.
- **Accent colour row.** "Accent colour" (14/500) on the left; on the right a 20px circle (1px `--border`) + `<code>` 12px hex.
  - Code: a "Seed" label, a 14px dot, and "Reset to Dusk" in the same row. Rename to "Accent colour" and move Reset.
- **Glass blur row.** Label "Glass blur" (14/500, `for=ap-blur`) + `.small` hint: "Frosts cards over the wallpaper" in Glass, "Only applies to the Glass style" otherwise. Right side is an `.hp-sw` toggle switch (32×18 track, 14px knob, on = primary) with `input#ap-blur role=switch`, **disabled unless the style is Glass** (D:151–153, 227, 876). **Missing in code** (Blur is a quick toggle).
- **Reset.** `.btn.sm.out` "Reset to Dusk" on its own row at the bottom. Code shows it as a text link in the seed row.
- Opening Appearance scrolls #ap-h into view and focuses it.

---

## 7. Board — **major diffs** (page frame + card content)

- **Frame** (D:543–581). `main` is a column with gap 16. Top `.plain` card (bg card, radius R, padding 20, gap 16): `h1.h1` "Board" (24px); a row with a **search** `.inp` (224px, "Search by title") and a **Sort by** select only; then the confirm-done `.confirm`.
  - Code: h1 `text-2xl` with no card, a "List | Board" nav (remove it), and a toolbar with the full FilterBar + SortMenu + SavedFilters (`BoardPage.tsx:369–405`). The design has **no Filters/Saved and no sort direction on Board**. Removing them is a behaviour reduction; default is to follow the design but confirm.
- **Columns.** Grid of **3 × minmax(0,1fr)**, gap 16, at all widths (D:553). `section.col`: radius R−4, bg card, padding 12, gap 10, min-h 200, **no border**, aria-label = stage name.
  - Code: `card border border-[--line] border-t-4` with a coloured top border, `space-y-3`, `md:grid-cols-3` (`BoardPage.tsx:197–205`).
- **Column header.** `h2.h` 14/600 flex gap 8. It starts with an **8px `.dot2` in stageTone**, then the name, then the count (muted, 400). Right side: `.btn.sm.ghost.ib` add icon (aria "Add to {name}", title "Add").
  - Code: no dot (colour is the top border) and a text "+ Add" button (`:213–224`).
- **Add form.** Inline `.inp.sm` placeholder "Title" with an sr-only label "New todo title in {name}" + `.btn.sm` "Create". The error shows as `.err`. Code uses a visible Field label, a secondary button and `mt-6`. Restyle and hide the label visually.
- **Empty column.** `.empty` padding 20, h3 15px "No todos", "Nothing in {name} yet." 13px, `.btn.sm` "Add a todo". Code copy matches; restyle.
- **Card** `article.bcard`: radius 14, **bg muted**, padding 10, gap 6, **no border**, cursor pointer, draggable; done = line-through.
  - Row 1: a static flag span 20×20 (icon 14, not a button), title 14px flex 1, sub "{d}/{t}" muted 12.
  - Row 2: due `.pill` (align-self start).
  - Row 3: **one** `.btn.sm.ghost.ib` "swap_horiz" (aria "Move "{t}" to", title "Move") opening a `.pop` menu (w 150, top 34) listing the other stages.
  - Code card (`BoardPage.tsx:259–311`): bordered (`--line`), with a destructive 3px left border when overdue. It holds an interactive PriorityIcon, a text "Move" button, an **AnnotateControl**, a **SubtasksToggle**, and full **PlanningFields** (dates + effort) inside every card. The design shows none of annotate, subtasks toggle or planning fields on cards. Remove them, or confirm before removing.
- **Cap.** Show 5 cards per column, then `.btn.sm.ghost` "Show {n} more" / "Show fewer". The **Done column lists newest first** (D:1373–1376). Missing in code.
- **Mobile column tabs** (`BoardPage.tsx:434–455`) are not in the design. The design defines no mobile rule for Board.

---

## 8. Timeline — **major diffs** (container styling, header controls, bar content)

- **Frame.** `main.plain`: card bg, radius R, padding 20, gap 16 (D:585). Code has no card.
- **Header** (D:586–591):
  - `h1` "Timeline".
  - **Scroll group:** `.btn.sm.sec.ib` chevron_left (aria/title "Previous"), `.btn.sm.sec` "Today", `.btn.sm.sec.ib` chevron_right ("Next"). Code uses text buttons "Previous"/"Next" (`TimelinePage.tsx:330–340`).
  - **Zoom:** Day/Week `.btn.sm`; the active one is the primary variant and the inactive `.sec`. Code is equivalent; restyle.
- **Chart box.** Flex, **bg muted, radius R−4, overflow hidden, no border** (D:594). Code: `border border-[--line] rounded-[r-sm]` (`:386`).
  - Names column: 176px, border-right 1px foreground 8%. Header spacer 48px. Rows 36px with flag icon 14 + title 13px (**plain text, not buttons**). Code has PriorityIcon buttons + OpenTodoButton (`:387–398`). This is a structure choice; the design does not make the names interactive.
  - Headers: 2 rows of 24px, 11px, border-left foreground 8%. Week label "Week of {Mon d, yyyy}" when ≥120px (day zoom) or "{Mon d}" when ≥56px (week zoom). Day number row muted. Code: borders `--line`, sticky bg frame-solid; otherwise matches.
  - Today line: 2px `--destructive`, **full height including the header** (top 0) (D:603). Code starts below the header (`:419`).
  - Bar `.tl-bar`: top 4, h 28, radius radius−2, padding 0 10, gap 6, 12px/500.
    - bg: primary, **destructive when overdue with fg #111**, muted/foreground when done.
    - Contents: title + an inline `.pill` due label (border currentColor, line-height 16). The `title` attribute is a tooltip.
    - Code: `barClass` uses destructive-foreground and `text-sm`, has **drag handles** at both ends (`:166–170, 441–479`), and places **EffortField + AnnotateControl** after the bar (`:485–492`). The design has no handles and no per-row effort/annotate. Removing drag-to-reschedule is a behaviour loss; confirm.
  - Overdue extension: stripes `45deg destructive 0 4px, transparent 4px 8px`, opacity .45, border 1px destructive with border-left 0, **no radius**. Code stripes are 2px/6px with `rounded-r-md`.
  - Finished marker: 20px rotated square, border 2px `--background`. Matches (`:470–478`).
- **Unscheduled aside.** 256px, **bg muted**, radius R−4, padding 14, gap 10. h2 15/600 "Unscheduled". Empty `.small` "Every todo has a date."
  - Each item is a **card**: bg card, radius 12, padding 10, gap 6. Title `ttl-btn` 500, then "Start date" / "Expected end" `.inp.sm` with 12px labels.
  - Code: `card border p-3 md:w-64`, and items are bare `li`s with an extra **EffortField** (`:503–540`). Remove the effort field or confirm.
- **Empty state** "Nothing scheduled yet" (`:376–382`) is not in the design. Keep it as the code-only empty case.
- **Mobile Agenda** (`:181–, 500`) is not in the design.
- Behaviour: the design centres on today when the view opens (D:1401). Code centres on `focusDay`. Close enough.

---

## 9. Progress — **major diffs. Rebuild.**

Design (D:101–141, 631–678) is a `main.plain.pg` card (radius R, padding 20, gap 16):

1. **`.pg-head`.** h1 "Progress" + `.small` range "Nov 16 – Nov 29". Right side: legend (12px muted) with a bar swatch "Completed" (10×10 radius 3, primary 60%/muted) and a dashed-line swatch "7-day average".
2. **`.pg-kpis`.** Grid `auto-fit minmax(180px,1fr)`, gap 10. Each `.pg-kpi`: bg muted, radius R−4, padding 14 16, gap 6. Label 12 muted; value **28px/700** (with `small` at 13/500 muted); delta 11.5 (`.up` primary / `.down` due-over).
   - **Completed**: done in the last 14 days, delta "{n} more/fewer than the 14 days before" / "Same as the 14 days before".
   - **Throughput**: "{x} / week" and "{y} per day on average".
   - **On time**: "{p}%" with a 6px `.pg-bar` and "{n} of {m} finished by their due date".
   - **Effort burned**: "{b} / {planned} h" with a bar and "{left} h left".
3. **`.pg-box` "Completed per day"**. Box: bg muted, radius R−4, padding 14 16, gap 12; h2 13.5/600. Custom chart 170px tall:
   - y-axis labels max/mid/0 at 10.5px; 3 grid lines (7% / 16% foreground).
   - Bars width 62%, max 28px, radius 6 6 2 2, primary 60% (today and hover = primary), with the count above each bar at 10.5/600.
   - A dashed SVG 7-day average line (`stroke-dasharray 4 4`, opacity .55).
   - x labels: day number 11/600 + weekday 10.5; today in primary.
   - `role=img` "Todos completed per day over the last 14 days".
4. **`.pg-3`** (auto-fit 240px):
   - **Pipeline**: 10px segmented bar + rows of dot / name / "{h} h" muted / count bold.
   - **By list**: rows name / "{left} h left" / "{d}/{n}" + 6px bar; includes "No list".
   - **Open by priority**: flag / label ("No priority" for none) / mini bar 38% in the priority colour / count.
5. **`.pg-2`** (auto-fit 300px):
   - **Due this week**: `.pg-item` buttons (min-h 38, radius 10, hover foreground 6%) with flag / title / `.tag` list name / when ("{n}d overdue" due-over 600, "Today" due-today 600, "Tomorrow", "Wed, Dec 2"); max 6; empty text "Nothing due in the next 7 days."
   - **Recently completed**: check_circle in primary / title / status ("On time", or "{n}d late" in due-over) / date; max 6; empty text "No completed todos yet."
   - Items open the todo panel.

Code (`ProgressPage.tsx:80–196`):
- 4 tiles: Overdue (link) / Planned / Done effort / Late.
- "Todos per stage" cards with coloured top borders.
- A Completion progressbar.
- A **recharts** BarChart 224px tall with an sr-only list.
- A "Recently completed" list with AnnotateControl.
- Empty state "No todos yet".

Remove recharts usage; build the chart in HTML/SVG per the design. **Data:** the stats API (`api.ts:251–254`) gives `completedPerDay`, `byStage`, effort and lateCount only. The previous-14-day delta, on-time %, by-list, open-by-priority, due-this-week and 21-day series for the 7-day average all need **client-side computation from `api.listTodos`**. That is possible without backend changes as long as todos carry endDate, dueDate, effortHours, listId and priority, which they appear to.

---

## 10. Shared with me — **major diffs** (row design + inline expand)

- Design (D:193, 682–693): `main.card` + h1. Each list is a `button.sh-row` (`aria-expanded`): full width, padding 12 14, radius R−4, bg muted, gap 12. Contents: checklist icon 20 in primary, `.sh-t` (bold 14/600 name + `.small` "Shared by {email}"), muted 12 "{n} todos", chevron 20.
- Expanding shows `section aria-label="Todos in {name}"` **inline under the row**, with `.item` rows (muted bg, radius 14). Done rows are `.tt.done` + muted "Done".
- Code (`SharedWithMePage.tsx:25–89`): rows are `card` li with a ghost-button name + owner email. The opened list renders in a separate card below all rows, with an h2 and Note rendering.
- Change: accordion rows. The "{n} todos" count is **not in the `SharedList` type** (`api.ts:232`), so either fetch per list or drop the count. Shared rows in the design are not clickable to the panel; code opens the read-only panel. Keep that.
- Empty state (code only): restyle to `.empty`.

---

## 11. Profile — **major diffs** (layout + structure)

Design (D:171–187, 696–729), `main.plain.pf`:
- **`.pf-hero`**: bg muted, radius R−4, padding 18, gap 18. A 64px avatar circle (primary, initial 26/600), h1 = **display name** (not "Profile"), and `.small` email beneath.
- **`.pf-2`** two columns (auto-fit 300px, gap 12, align start), each `.pf-box` (bg muted, radius R−4, padding 16, gap 12):
  - **Account**: header with person icon in primary, h2 14/600 "Account", `.small` "How you appear in shared lists." Then Display name `.inp` with `.err`. Then **Email read-only** `.pf-ro` (h 36, radius radius−2, bg card, muted, lock icon 14) with hint "Used to sign in. Contact support to change it." Footer right: `.pf-ok` "✓ Saved" (12.5 primary) + `.btn` **"Save changes"**.
  - **Password**: header with shield icon, h2 "Password", and on the right a `.btn.sm.ghost` **Show/Hide toggle for all fields** (visibility icon). Fields: Current password; then a grid (auto-fit 160px) of New password (hint "At least 8 characters") and **Confirm new password**. Footer: "✓ Password changed" + `.btn` "Change password".
- **`.pf-danger`**: bg muted, radius R−4, padding 14 16. Header with warning icon in due-over, h2 "Delete account" in due-over, `.small` "Permanently removes your account and all of your todos.", and `.btn.sm.out` toggle (`aria-expanded`) on the right. When open, the form appears: "Type {email} to confirm" + `.btn.danger` "🗑 Delete my account" (disabled until the email matches).

Code (`ProfilePage.tsx:54–218`):
- h1 "Profile".
- A card with "Email: x", the Display name field, "Profile saved" and **"Save"**.
- A "Change password" card with **per-field Show buttons** (`PasswordInput`, `AuthPage.tsx:50–73`) and **no confirm field**.
- An always-open danger card with a destructive border and long copy.

Changes:
- Add the confirm-password field with client-side match validation. The backend is unchanged because only current and new are sent.
- Collapse the delete form behind the toggle.
- Copy: "Save changes", "Saved". Keep the testids.

---

## 12. Settings — **minor diffs**

- Design (D:733–771) is **one `main.card`** containing h1 + "API keys" section + "Workflow" section. Code has an h1 outside and two separate cards (`SettingsPage.tsx:148–310`).
- h2 `.h2` 16px/600 (code `text-lg`). h3 "Connect Claude" 14/600; matches.
- Step 2: "MCP URL: `<code>`" + `.btn.sm.sec` "⧉ Copy URL" inline in one flex row, then `<code class=muted 12px>` "Authorization: Bearer <key>". Code is close. Check that CopyButton is `.btn.sm.sec` with an icon.
- "More about API keys in Help" is a `.link` button (underlined, 14px). Code uses an `<a>`. OK.
- Key form: "Key name" `.inp` + "Create key" (`.btn`, `.sec` when there are no keys, margin-top 24). Matches.
- Created key box: bg muted, radius R−4, padding 14, gap 6, **no border**. "Copy key" is `.btn.sm.out` with a copy icon. Code has a `--line` border.
- Empty state: `.empty` "No API keys yet" / "Name a key above and choose Create key to connect an MCP client." with **no button**. Code body is "Create a key to connect an MCP client to your todos." and has a "Create a key" action. Change the copy and remove the button.
- Key row "**name** `prefix` Last used: Never" + Revoke `.btn.sm.sec`, with confirm `.confirm` (muted box). Matches apart from the `.confirm` styling.
- **Tools.** `<details>` summary (14px, min-h 32) "Tools Claude can use". Body is a grid of **3 cols** of `<code>` chips (bg muted, radius 8, padding 6 8, 12px) showing **names only** (D:764). Code shows a list of bordered cards with description + a Parameters `<details>`. Simplify, or keep descriptions as a judgement call; the default is to follow the design.
- Workflow section: h2, muted p, `.link` "Edit workflow stages". Matches.

---

## 13. Workflow — **minor diffs**

- `main.card` wrapper (D:776). Code has no card (`WorkflowPage.tsx:377`).
- New-stage form: same fields and labels. The colour input is 36×44 with border `--input`, radius radius−2, padding 4. Matches.
- Stage `li`: bg muted, radius R−4, padding 14, 14px, gap 12. A **16px colour dot** (margin-bottom 10) precedes the Name field (input 160px); then Colour; then the category label in muted (D:787–793).
  - Code: no colour dot; check whether the li has a muted bg.
- Actions: `.btn.sm` "Save", **icon** up/down `.btn.sm.sec.ib` (keyboard_arrow_up/down; aria "Move up"/"Move down"), **icon** delete `.btn.sm.ghost.ib.del` (aria "Delete").
  - Code: text buttons "Up", "Down", "Delete", with aria `Move stage "x" up` and so on. Keep the code's more specific aria-labels.
- Allowed-next: fieldset, legend `.small` (`s.legend`), checkboxes **`.ck.sq`** (20px, radius 6, custom), labels 13px. Code uses native checkboxes.
- Delete goes through the confirm modal + Undo toast (D:1155). Code goes straight to the Undo toast, plus the 409 move-to panel, which is code-only. Keep it.

---

## 14. Help — **major diffs**

Design (D:143–170, 219–227, 803–826), `article.plain.hp` (gap 18):
- **Hero** `.hp-hero`: h1 "Help" (flex 1); a `.hp-search` pill (36px, radius 999, bg muted, 240px, search icon 18, input "Search help", focus ring) that filters topics; `.btn.sec` **"Take the tour"**.
  - Code: h1, subtitle "How each part of the app works, step by step.", outline button "Take the tour again" (`HelpPage.tsx:157–165`).
- **Body** `.hp-body`: grid `minmax(160px,220px) | 1fr`, gap 24.
  - Left: sticky `nav aria-label="Help topics"` of `.hp-link` pills (padding 8 12, radius 999, 13.5px muted; on = bg muted, foreground, 600, `aria-current`).
  - Right: **one article at a time** `.hp-art` (max 60ch, `aria-live=polite`): h2 18/600, muted summary p, `ol` with markers in primary 600.
  - No match: "No topics match. Try another word."
  - Under 720px it becomes a single column and the nav wraps (D:226).
  - Code: a "Help contents" card of anchor links in 2 cols, then **every topic as its own card**, all visible (`:166–222`).
- **Topic titles** differ (D:1061): Todos · Lists and sharing · Notes · Attachments · Tags and filters · Priority and subtasks · **Views** · Workflow stages · Planning · Comments and activity · **Theme and wallpaper** · **API keys and Claude** (12 topics).
  - Code adds **Annotations** and **Dark mode**, and names others "List, Board, Timeline and Progress views" and "API keys and Connect Claude".
  - Copy the summaries and steps from D:1061. For example, the code's "Dark mode" steps ("Find the theme toggle in the page header") are stale. Each topic also has a Material icon in the data, but the markup doesn't render it.
- **Keyboard shortcuts** `.hp-keys` box sits **after** the topics: bg muted, radius R−4, padding 14 16. Header "Keyboard shortcuts" (b 13.5/600) with an `.hp-sw` switch labelled "Enabled" on the right. Below, a grid of `kbd` chips (28px, radius 8, bg card, 600 12px): **N** New todo · **/** Search todos · **?** Open Help · **Esc** Close panel or dialog.
  - Code: a card **before** the topics with a bullet list and a checkbox "Enable keyboard shortcuts".
- Code-only links (Edit workflow stages / Go to Settings inside topics): not in the design.

---

## 15. Auth — **minor diffs** (shell placement + form copy)

- **Signed-out shell.** The design keeps the frame: the **rail shows the logo only** (nav and action buttons are behind `signedIn`), and `.content` shows the wallpaper with no Today band. The card is `main.card`, max-width 400, **margin 48px auto 0 (top-aligned)**, padding 24 (D:316–340, 830).
  - Code: no rail; a centred `auth-card frame` over the Dusk wallpaper (`AppShell.tsx:158–161`, `shell.css:148–163`).
- **Form.** h1 "Log in"/"Sign up" (24px); "Email"; "Password" with `.btn.sec` Show/Hide (aria from `auth.showAria`). The signup hint is "At least 8 characters". The submit `.btn` repeats the heading.
  - Login: `.link` "Forgot password", then `p.muted` "{footer}" + `.link` swap button. Code matches apart from styling. Code's swap control is a `<Link>`; the design uses a button. OK either way.
- **Forgot.** "Reset your password", Email, "Send reset link". Sent copy: "If that email has an account, we sent a link". "Back to log in" link. Check `FORGOT_CONFIRMATION` in `lib/messages.ts`.
- On sign-out the design shows an info toast "Signed out". Check what code does (it navigates to `?signedout=1`).

---

## 16. Command palette — **minor diffs**

- Scrim: rgb(0 0 0/.4), padding-top 15vh, z 30, fade. Code: bg-black/40, pt-[15vh], z-60. OK.
- Dialog: width **min(512px, 90%)**, **bg `--card`**, **no border**, radius R, shadow `0 10px 30px rgb(0 0 0/.5)`, `m-pop` animation (D:960). Code: `max-w-lg` (512), **bg `--background`, border `--input`, `rounded-lg`, shadow-lg** (`CommandPalette.tsx:179`).
- Input: `.inp` 100% width, **h 48**, border-bottom 1px `--border`, radius 0, **15px**. Code: py-3, text-sm, border-b input.
- Results: listbox max-h 288, padding 4. Options `.mi` (min-h 34, padding 0 12, radius 10, 13px); active = **bg muted** (`.mi.on`, D:263); hint `.small`. Code active = accent bg / ink.
- Empty texts: "Type to search todos, or start with > for commands." / "No matching commands." / "No matching todos." Check code (`:214`).
- Commands: New todo, Go to Board/Timeline/Progress, Filter: Overdue, Switch style ×4, Theme ×8, Mode ×3, Change wallpaper, Toggle blur. Code has the same set. "New todo" should open the **modal** (code focuses todo-input, `:68`).

---

## 17. Tour — **minor diffs**

- Card: fixed **right 16, bottom 16 (always bottom)**, w 320, z 35, **bg `--card`, no border**, radius R, padding 16, gap 8, shadow `0 10px 30px` (D:972).
  - Code flips between top and bottom placement, uses bg background, a border `--input`, `rounded-lg` and `space-y-3` (`Tour.tsx:127–135`).
- Highlight: `.tour-on` is `outline 2px ring, offset 4, radius 8` applied **to the anchor element itself** (D:304). Code uses a separate fixed ring div (`:118–125`). Visually close; can keep.
- Copy:
  - Step 1 body in the design: "Type a title and press Add. Dates, effort, notes and tags are optional." Code: "Type a title and press Enter. Open More options for dates…" (`lib/tour.ts:8`). Update it, because the modal replaces the pill.
  - Step 1 anchor = the "New todo" button (`tour.add`) instead of the add-todo form.
- The tour runs on "/" only, and navigating away ends it (D:1237).

---

## 18. Toasts — **major styling diffs**

- Stack: fixed, bottom 16, centred, z 40, gap 8 (D:297). Code: `bottom-4` (16), z-50. OK.
- **Toast pill.** **radius 999**, bg `--card`, **no border**, padding `6px 6px 6px 14px`, 13.5px, gap 10, max-w min(480px, 100vw−32), shadow `0 8px 24px -8px rgb(0 0 0/.5)`, pop animation (D:298).
  - Code: `rounded-[r-sm]`, a **tone-coloured border** (`toneClass`), bg frame-solid, `px-4 py-3`, `text-sm`, `shadow-md` (`toast.tsx:51–55, 103`).
- **Leading icon** (Material, FILL 1, 20px): `check_circle` (success) / `error` (error, due-over) / `info`, in primary. **Missing in code.**
- **Action.** `.toast-act`: h 32, padding 0 12, radius 999, transparent, **primary text 13/600**, hover primary 14%. Code uses a ghost Button.
- **Dismiss.** `.btn.sm.ghost.ib` 32×32 with close icon, aria "Dismiss notification", title "Dismiss". Code uses ghost sm with "×" text; check that `TOAST_DISMISS` = "Dismiss notification".
- Message truncation: 40ch / ellipsis. Matches (`TOAST_NAME_MAX_CH`).
- Behaviour matches: max 3, newest first, 5s / 8s with action / errors stay, Ctrl+Z undoes the latest. The offline banner is code-only; keep it.

---

## 19. Confirm destructive action — **missing in code**

- Design (D:919–930, 1155): `.scrim.center` z 50; clicking the scrim cancels.
- `role=alertdialog aria-modal`, labelled by `#ask-title` and described by `#ask-body`. Width min(420px, 92%), bg `--background`, radius R, padding 20, gap 12, shadow `0 10px 30px`.
- Row: a 36px circle (destructive 18% bg, destructive delete icon 18) + h2 16/600 **"Delete {label}?"** (overflow-wrap anywhere) + muted 14px **"You can still undo for a few seconds after deleting."**
- Footer right: `.btn.sec` "Cancel" (autofocus) + `.btn.danger` "Delete".
- **Esc** cancels.
- On confirm, the item hides and the "{label} deleted" Undo toast shows (D:1160). Code goes straight to hide + toast.
- Applies to deletes of todos, lists, comments, subtasks, stages and saved filters. This is a new shared component that wraps `useUndoableDelete`.

---

## 20. Under 900px — **major diffs**

Design (D:309):
- `.frame` becomes a column, auto height; `.main` gets `overflow:visible` (page scroll).
- **Rail becomes a top row**: flex-wrap, auto width, padding `4px 8px`, **border-bottom 1px `--border`** (→ `--line`).
- **`.rnav`, label, dots and clock are hidden**, and the menu button shows. With the menu open, `.rnav.open` renders as a full-width wrapped row (order 10).
  - Code keeps the 4-icon pill visible and the menu toggles only the secondary links (`rail.css:228–266`).
- The row shows: logo, menu, [nav], spacer, Appearance, Bell, Avatar, Sign out.
- `.main` padding `12px 12px 32px`; `.today` padding 8 12, width 100%, radius `0 0 R R`, no concave corners.
- `.content` margin **`0 8px 8px`**. Code `.screen` uses `0 10px 10px` (`shell.css:190`).
- **Drawer and Todo panel become bottom sheets**: fixed, top auto, left/right/bottom 0, z 20, max-height 80%, bg `--background`, radius `16px 16px 0 0`.
  - Code: the drawer is static below the screen at full width (`column.css:331–338`, `shell.css:210–213`); the panel is a full-height right sheet.
- `.s-glass{--panel:var(--card)}`, i.e. no translucency, matching code's glass fallback.
- Height rules (desktop): ≤720px hides the rail label; ≤600px hides the clock and sets the rail gap 6, padding 8 (D:41–42).
- Help: ≤720px single column (D:226).
- The design has **no** rules for: Board column tabs, the Timeline agenda, the 44px touch-target floor (`index.css:148–164`), or `.lh` tweaks. Keeping code's mobile Board tabs, agenda and touch floor is a judgement call; default is keep (unsure ⇒ keep current).

---

## §Locators — conflicts between the design and the QA suite

1. **nav "Primary" with links List/Board/Timeline/Progress/Profile/Settings/Help.**
   - In the design, Primary holds only Todos/Progress/Shared/Settings/Help, **as `<button>`s**. Board and Timeline are **tabs** in the view switcher, outside the nav. Profile is the **avatar**, outside the nav. The Todos item's accessible name is "Todos" / "Todos, N overdue".
   - Option A: keep `Link` elements (role link) in the rail, give the Todos item aria-label "List" (title "Todos"), and render Board/Timeline/Profile links inside the Primary nav (for example in the mobile menu row, or visually hidden). The visually-hidden route is clickable in Playwright only if the element has a non-zero, unobscured box. Risky.
   - Option B: update the QA locators.
   - **Needs a decision.** It cannot be pixel-exact and keep this locator as written.
2. **testid `view-switcher`.**
   - In code it sits on the rail Primary nav. In the design the "view switcher" is the `.vseg` tablist with role=tab buttons. Moving the testid there breaks any test that looks for `link "Board"` inside it. Keeping it on the rail nav keeps the old meaning.
   - Recommendation: put it on `.vseg` and, if tests need links, render the vseg items as `<a role="tab">`. Confirm which the suite expects.
3. **testid `todo-input`.**
   - In the design it is the Title field **inside the New todo modal**, which is closed by default. Tests that fill it directly on "/" will fail unless they press N or click "New todo" first.
   - Keep `data-testid="todo-input"` (and id `todo-input`) on the modal's title input. Flag it to the suite owner.
4. **"button containing Notifications" → then dialog "Settings" / group "Appearance" / radios / theme buttons / wallpapers.**
   - In the design the bell drawer shows Notifications + Quick toggles only. **Appearance opens from a separate rail "Appearance" button**, which closes the notes tab. Tests that open the bell and expect the Appearance group will fail.
   - The design drawer is also an `<aside>`, not `role=dialog`, and its label "Notifications and quick settings" (or "Appearance") does not contain "Settings" as visible text.
   - To keep "dialog containing Settings" resolvable, keep `role="dialog"` on the drawer with aria-label "Notifications and quick settings". Whether "containing" means name or text decides whether that is enough.
   - **Needs a decision**: either keep Appearance stacked under the bell drawer (deviates from the design) or update the suite to click "Appearance".
5. **switch "Blur".**
   - In the design it is the "Glass blur" switch, only inside the Appearance tab, and **disabled unless the style is Glass**. `getByRole('switch',{name:'Blur'})` matches "Glass blur" with default substring matching but not with `exact:true`. Toggling it in Solid is impossible.
   - Flag it. Keep `data-testid="toggle-blur"` on the new switch.
6. **testids `stat-overdue` / `stat-today` / `stat-effort`.**
   - Put them on the tile value divs. The design's effort value renders "{n}<span> h</span>", so the text becomes "3 h", not code's "3h". If tests assert "3h", put the testid on an inner span around the number plus "h", or check the suite.
7. **testid `progress-ring`.** Keep it on the 120px svg. Its aria changes to "{pct}% done, {d} of {t} todos". Fine if tests use the testid.
8. **testid `today-collapse`.** Fine on the ghost Collapse/Expand button. It is **open by default on List** and auto-collapses on scroll, so tests that scroll before clicking may see "Expand".
9. **testids `new-list-name` / `new-list-submit`.**
   - The design hides the input until "New list" is clicked, and the submit label is **"Create"** (code: "Create list"). Tests that fill `new-list-name` without clicking "New list" fail.
   - Keep both testids on the revealed input and button. Flag it.
10. **Fine as designed:** checkbox `Mark "{t}" as done`; `Open details for "{t}"`; `Priority of "{t}": {P}`; testids `todo-row` (on `li.item`), `todo-done` (on `.ck`), `logout` (Sign out button); region "Notifications" (`section aria-label`); radios Solid/Glass/Material/Terminal/Dark/Light/Auto; wallpaper radios by label; theme buttons by full name (the design shows the full name as visible text, which is better than code's aria-label override); group "Appearance" (`role=group aria-labelledby=ap-h`).

---

## Shared building blocks (build once)

| Block | CSS (design) | Used in |
|---|---|---|
| `.card` / `.plain` page surface | `border-radius:var(--R); background:var(--card); padding:24px` (`.plain` 20px); flex column, gap 16 (D:80–81) | every page |
| `.dbox` / `.dsec` / `.pg-box` / `.pf-box` / `.hp-keys` inset box | `background:var(--card)` or `var(--muted)`; `border-radius:calc(var(--R) - 4px)`; padding 12–16; Terminal `1px solid var(--border)` (D:68,106,110,149,177,267) | Today, Drawer, Progress, Profile, Help, Timeline, Workflow items |
| `.btn` + modifiers | min-h 36, padding 0 14, `radius:calc(var(--radius) - 2px)`, 14/500, primary bg. `.sm` 32/0 10/12px; `.sec` muted; `.out` bg background + border input; `.ghost` transparent; hover muted; `.danger` destructive / colour background (#fff light); `.sel` border primary + 600; `.tall` 44; `.ib` 36 square (sm 32); `.ib.del:hover` due-over on 14% (D:85–97,230) | everywhere (replace `ui/button.tsx` variants) |
| `.inp` | h 36, padding 0 12, `radius:calc(var(--radius) + 2px)`, **border transparent**, `bg color-mix(foreground 7%, transparent)`, 14/400; focus border primary, no outline; `.sm` 32/12px; textarea padding 8 10 (D:192,233–236) | all inputs/selects (replace `ui/input.tsx`) |
| `.fld` / `.hint` / `.err` | column gap 4, 14/500; hint 12 muted; err 12 destructive (D:232,237–238) | `ui/field.tsx` |
| `.chipt` toggle chip | inline-flex, min-h 32, padding 0 14, radius 999, bg muted, 12px; `.on` primary/primary-fg; disabled .5 (D:142,256–257) | filters, Overdue/Show done, active-filter chips |
| `.pill` due/status pill + `k-*` | radius 999, 1px `--input` border, padding 0 8, 12px, lh 20; overdue/today/soon/upcoming colours (D:249–254) | list rows, board cards, timeline bars, panel |
| `.tag` | radius 999, bg muted, padding 0 8, 12px, lh 22, gap 4 (D:255) | rows, panel, modal, Progress |
| Flag icon + `.p-*` colours | urgent due-over · high due-today · medium primary · low muted-fg · none muted-fg 60%; filled unless none; `.flag` 28×28 button (D:258–259) | List, Board, Timeline, Panel, Progress |
| `.pop` + `.mi` popover menu | abs, z 6, bg card, radius 14, shadow `0 8px 24px -6px rgb(0 0 0/.55)`, padding 4 (`.pad` 12/gap 12); `.mi` min-h 34, padding 0 12, radius 10, 13px, hover/on muted, `.danger` destructive; `m-drop .12s` (D:260–264,216) | list menu, share, filters, saved, priority, board move |
| `.ck` round checkbox (`.sm` 18, `.sq` radius 6) | D:194–201, 202–212 | list rows, subtasks, workflow |
| Segmented control `.vseg` | padding 4, gap 2, radius 999, bg background; buttons 34 high, padding 0 14, 13px; on primary/600 (D:70–73) | view switcher |
| `.radio` pill radio | min-h 32, radius 999, bg muted, 12px; on primary; disabled .45 (D:279–281) | Mode/Style; reuse for Timeline zoom if desired |
| `.hp-sw` toggle switch | 32×18 track `--input`, 14px knob foreground; checked primary / knob primary-fg (D:151–153,227) | Glass blur, Help shortcuts |
| `.empty` | bg muted, radius R−4, padding 32 (16/20 variants), centred, gap 6, no border (D:242) | every empty state (replace `ui/empty-state.tsx`) |
| `.confirm` inline confirm | flex wrap, gap 8, padding 8 12, bg muted, radius R−6 (D:243) | `ui/confirm-inline.tsx` |
| `.scrim` + modal card | scrim rgb(0 0 0/.4), z 30; card bg background (palette: card), radius R, padding 20, shadow `0 10px 30px rgb(0 0 0/.5)`; `m-fade` / `m-pop` (D:205–206,214,301–303) | New todo, Confirm, Palette |
| `.item` row surface | radius 14, bg muted, padding 8 12 (D:244) | List, Shared |
| `.toast` | see §18 | toast |
| Material Symbols `.ms` icon | D:188–189 | everywhere |
| Animations | `m-slide` panel, `m-pop` toast/modal, `m-drop` pop, `m-up` expanders, `ck-pop/ck-ring/row-settle`; all off under reduced motion (D:202–218) | global |

---

## Size estimate per region

| Region | Verdict | Size |
|---|---|---|
| Tokens / theme-engine outputs (`--border` opaque or map to `--line`, derived destructive/warning/info/success/due-soon, `--R` per style, terminal font and headings, glass-blur model, 14px base, icon font) | major | M |
| Shell frame + rail | major | L |
| Today band | major (rebuild) | M |
| View switcher | missing | S |
| List | major | L |
| Todo panel | minor | M |
| New todo modal | missing | M |
| Drawer (notes, toggles, appearance tabs) | major | M |
| Board | major | M |
| Timeline | major | M |
| Progress | major (rebuild + client-side stats) | L |
| Shared with me | major | S |
| Profile | major | M |
| Settings | minor | S |
| Workflow | minor | S |
| Help | major | M |
| Auth | minor | S |
| Command palette | minor | S |
| Tour | minor | S |
| Toasts | major styling | S |
| Confirm dialog | missing | S |
| Under 900px | major | M |
| Shared building blocks (button/input/field/chip/pill/pop/ck/empty/confirm/scrim) | foundation, do first | M |

**Decisions needed before building:**
- §Locators #1, #2 and #4 (nav contents, the view-switcher testid, and where Appearance opens).
- Whether to drop code-only features the design omits:
  - Board: card planning fields, annotate, subtasks toggle, filters/saved.
  - Timeline: drag handles, effort fields, agenda.
  - Settings: tool descriptions.
  - Mobile: Board tabs.
- Default if undecided is to keep the current behaviour.
