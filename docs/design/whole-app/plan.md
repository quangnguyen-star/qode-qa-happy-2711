# Whole-app design port: plan

Target repo `quangnguyen-star/qode-qa-happy-2711`, base `main`. Frontend only (`apps/web`). No API, DB or OpenAPI change.

This **replaces** `docs/design/caelestia-redesign-plan.md` and `docs/design/caelestia-replica.html`. Those were built from the wrong artboard ("Redesign — closer to Caelestia"). The target is the "Whole app" artboard below. The QHC-4…QHC-14 work (launcher List, 5-card Today band, column drawer) is replaced where this plan says so. Keep the theme engine fix in `bef69ef` (`public/theme-boot.js`, the store painting the cached look on start): it is correct for this design too.

## Sources (all in this folder)

| File | What |
|---|---|
| `Main.dc.html` | **The design.** CSS lines 13–310 are the source of truth for every px, radius, font size, weight and colour. Markup 311–985 (`{{hole}}` = value from the script, `<sc-for>`/`<sc-if>` = loop/condition), sections marked `<!-- LIST -->`, `<!-- BOARD -->` … `<!-- TOASTS -->`. Script 986–1600 = mock data and behaviour. A comment in it says it "mirrors … @ df2fef2": it is the app as it was before the launcher work, re-skinned. |
| `gap-report.md` | Region-by-region diff, design line (`D:<line>`) → code `file:line` @ `bef69ef` → change. Token map in §0, shared building blocks and S/M/L sizes at the end. **Use it as the work list.** Where it says "Needs a decision", the decisions below apply. |
| `design/*.jpg` | Design screenshots, 1440×903: `list`, `board`, `timeline`, `progress`, `shared`, `profile`, `settings`, `details` (Todo panel), `newtodo` (modal), `notifications` (bell drawer, over Help), `appearance` (Appearance drawer, over Help), `help`. |
| `current/*.jpg` | The app on `main` @ `bef69ef`, same screens, same viewport, seeded with the same todo names. |

Open `Main.dc.html` in the Design canvas to click through it if you have it; otherwise the CSS and markup are enough.

## Decisions (apply these; do not re-ask)

1. **Follow the design** where it moves or changes a control. Then update the QA suite step that checked the old UI (rule below). This covers:
   - Appearance opens from its own rail button, not the bell.
   - The bell drawer shows Notifications and Quick toggles.
   - The todo title field lives in the New todo modal (opened by the "New todo" button or `n`).
   - The New list input appears after clicking "New list"; its submit says "Create".
   - Board / Timeline are tabs in the view switcher above the page panel.
   - Profile is the avatar at the bottom of the rail.
   - The Primary nav holds Todos / Progress / Shared / Settings / Help.
   - Blur becomes the "Glass blur" switch inside Appearance, enabled only for Glass.
2. **Keep these testids on the new elements**, so most steps keep working:
   - `todo-input` on the modal's Title
   - `new-list-name` and `new-list-submit` on the revealed input and its button
   - `view-switcher` on the List/Board/Timeline tablist
   - `stat-overdue`, `stat-today`, `stat-effort` on the Today tile values (put the testid on a span holding "{n}h" if a suite asserts "3h")
   - `progress-ring`, `today-collapse`, `toggle-blur`, `logout`, `todo-row`, `todo-done`, `bell`
   - The accessible names `Mark "{t}" as done`, `Open details for "{t}"`, `Priority of "{t}": {P}`
   - Region "Notifications"
   - Radios Solid / Glass / Material / Terminal / Dark / Light / Auto and the 8 wallpaper labels
   - Theme buttons by full name. The design shows the full name, e.g. "Neon Glass".
   - The drawer keeps `role="dialog"`; its name includes "settings" ("Notifications and quick settings").
3. **Features the code has and the design does not draw stay reachable, but leave the cards and bars.**
   - Board cards and Timeline bars show only what the design shows: title, flag, due badge, subtask count, move control. Today they render inline planning fields (start, end, effort) and Annotate buttons. On Timeline these overlap the bars, see `current/timeline.jpg`, which is a visible bug.
   - Move those controls to the Todo panel, which already has them, and keep Annotate as a row/card action on hover or in a menu.
   - Keep Timeline bar drag, Day/Week, the unscheduled list, Board filters/saved and Settings tool descriptions. Style them with the design's building blocks.
4. Progress uses the design's tiles, chart, pipeline, by-list, by-priority, due-this-week and recently-completed. Compute these on the client from the todo list (and the existing stats endpoint where it already has the number). No new endpoint. If a figure cannot be computed from existing data, show the tile without it and list it in the PR.

## QA suites (`qa/suites/*.json`)

Keep locators resolving by default. A suite step may change when this design deliberately changes what it checks (decision 1) or when the step itself is wrong. List each edited step in the PR: suite · step intent · old → new · reason. Never edit a step to make broken behaviour pass. If unsure whether the app or the suite is wrong, ask.

## Order

1. **Foundation** (`gap-report.md` §0 and "Shared building blocks"):
   - token outputs: opaque `--border`, the derived status colours, `--R` per style, the Terminal font and headings, the glass-blur model, the 14px base;
   - the building blocks: button, input, field, chip, pill badge, popover, checkbox, empty state, confirm dialog, scrim.
2. **Shell** (frame, rail, Today band) and the **view switcher**.
3. **List** and the **New todo modal**, then the **Todo panel**.
4. **Drawer** (Notifications + Quick toggles) and the **Appearance** panel.
5. **Board** and **Timeline** (decision 3), then **Progress**.
6. **Shared, Profile, Settings, Workflow, Help, Auth, Command palette, Tour, Toasts**, and the under-900px rules.

Steps 1–2 block the rest. After them, 3, 4, 5 and 6 can run in parallel if they keep to their own files.

## Acceptance

1. At 1440×903, every screen in `design/` matches the app with the same data in the same theme (Dusk · Solid · Dark): positions, sizes, radii, font sizes, colours, copy. Attach before/after screenshots for each screen in the PR.
2. Glass, Material, Terminal, and at least one light theme also render per the design's CSS.
3. 390px wide: no horizontal scroll; the design's under-900px rules hold.
4. Reload keeps the theme (the `bef69ef` fix stays).
5. All web unit tests pass, except the 5 already failing on `main` @ `bef69ef`:
   - `App.test` "signed-in reload…"
   - `AppShell.test` "keeps the signed-in chrome…"
   - `Rail.test` "under 900px…"
   - two in `seams.test`

   Fix those too if this work touches them.
6. QA suites pass. Every edited step is listed in the PR as above.
7. Run the real app (API + web + Postgres) end to end before merge: sign up, add todos through the modal, open details, switch views, open both drawers, change theme, reload, sign out.

## Out of scope

API/DB/OpenAPI changes · new features beyond the design · new themes or wallpapers.
