# Design adjustments, 29 Nov (after the whole-app port)

`Main.dc.html` in this folder is now the **updated** design (canvas version `1795969105-69b4`). The port (QHC-17…QHC-35) was built from the earlier version. This file lists everything that changed between the two. Line numbers `D:<n>` refer to the updated `Main.dc.html`.

`main` @ `d995f33` matches the design well apart from the items below; check them against the screenshots in `design/` (updated) and `current/` (the app at `d995f33`).

Frontend only. No API, DB or OpenAPI change.

## 1. Today band: sticky, with an "under" look while content scrolls beneath it

- **Layout** (D:40–41, D:64, D:80, D:395–397):
  - The band now sits **inside** the page scroller (`.main`), as its first child, with `position: sticky; top: 0; z-index: 4; margin: 0 auto 16px; width: min(880px, 100%)`.
  - `.main` loses its top padding (`padding: 0 max(20px, calc((100% - 1024px) / 2)) 32px`) and gets `overscroll-behavior: none`. So do `html, body` at ≥900px.
  - The rail scrolls only when the window is 560px tall or less (D:41); otherwise it does not scroll.
- **State**: add class `under` to the band while the scroller's `scrollTop > 4`, and remove it at ≤ 4 (D:1554). The existing auto-collapse at > 48px and the re-expand at ≤ 2px stay as they are.
- **`.today.under` look** (CSS D:250–262; copy it verbatim):
  - Background: a vertical gradient from solid `--background` at the top edge to `color-mix(in srgb, var(--background) 40%, transparent)` over the first 34px. Add `backdrop-filter: blur(18px) saturate(150%)`.
  - The two concave corners (`::before` / `::after`) use the same gradient, masked to the corner shape. They get no backdrop blur, so the drop-shadow can follow their curve.
  - Outline: 1px in `color-mix(in srgb, var(--foreground) 14%, transparent)` on the left, right and rounded bottom. The concave arcs carry the same 1px line, so it reads as one continuous line. There is no line on the top edge.
  - `filter: drop-shadow(0 6px 14px rgb(0 0 0 / .26)) drop-shadow(0 1px 2px rgb(0 0 0 / .16))`.
  - `transition: background .2s ease` on the band and both corners.
  - **Terminal**: none of the above; solid `var(--background)`, no filter, no backdrop.

## 2. Workflow page: a straight flow instead of the form + stage list

Markup D:825–862, CSS D:231–281, behaviour in the script around `flow` (D:1509–1519) and `wfInsert` (D:1629). Screenshots: `design/workflow.jpg`, `design/workflow-edit.jpg`, `design/workflow-insert.jpg`. The current page is `current/workflow.jpg`.

- **Header**:
  - `h1` "Workflow".
  - A small line under it: "How a todo moves from start to finish. Select a stage to edit it, or choose + on an arrow to add a stage there."
- **Track** (`.wf-track`, `role="list" aria-label="Stages in order"`):
  - The stages, in order, as pill buttons (`.wf-stage`, 38px tall, a 10px dot in the stage tone, name 13.5px/600). The selected stage has a 2px `--primary` ring and `aria-pressed`.
  - Between every two stages there is an arrow button (`.wf-arrow`, flexible width, min 48px) named "Add a stage between {A} and {B}". On hover or focus a 24px `+` appears in its middle.
  - A round 32px `+` button at the end is named "Add a stage at the end".
  - The arrows share the free width, so adding a stage re-spaces the flow.
- **Edit section** (`.wf-edit`, `aria-label="Edit stage"`): shown when a stage is selected; selecting it again hides it. It contains:
  - a colour swatch that opens the colour picker;
  - the name input, aria-label `Name of stage "{name}"`, max 40;
  - a category tag;
  - an icon button "Go back to the theme colour" (only when the colour is custom);
  - "Save" (only when the name changed);
  - Move earlier / Move later / Delete stage icon buttons.

  Below that is a `<details>` "Allowed moves", closed by default. It holds checkbox chips with the existing names `Stage "{name}" can move to {other}`.
- **Insert dialog**: a modal titled "New stage between {A} and {B}" or "New stage after {last}". It contains:
  - a name input, aria-label "Stage name", placeholder "Stage name, e.g. In review";
  - a Category select, defaulting to In progress; keep aria-label "Stage category" on it;
  - Cancel and "Add stage" buttons.

  The new stage is inserted at that position. Its colour follows the theme (see 3). Validation is unchanged: 1–40 characters.

Keep all existing API calls (create, rename, recolour, reorder, delete, allowed moves).

## 3. Stage colours follow the theme

D:1114–1117. A stage whose colour is one of the old defaults (`#9ca3af`, `#3b82f6`, `#22c55e`) or empty is drawn in its category's theme tone:

| Category | Tone |
|---|---|
| backlog | `color-mix(in srgb, var(--muted-foreground) 45%, var(--muted))` |
| not_started | `var(--muted-foreground)` |
| in_progress | `color-mix(in srgb, var(--primary) 55%, var(--muted))` |
| done | `var(--primary)` |
| cancelled | see D:1116 |

A custom colour the user picked is kept. Apply this everywhere a stage colour is drawn (Board columns, Progress pipeline and by-stage, the Workflow page).

## 4. Terminal has a light mode

- `LIGHT_PALETTES` gains `terminal: { frame: 0.97, card: 1, surface2: 0.93, border: 0.7, satK: 0.5, satMax: 0.35 }` (D:1064).
- `derive()` uses the light palette whenever the mode is light, Terminal included (D:1066).
- `effectiveMode()` no longer forces Terminal to dark (D:1335).
- In Appearance, Light is no longer disabled for Terminal, and the "Terminal is dark-only" title/note goes (D:1652).
- `public/theme-boot.js` no longer forces dark for Terminal.
- `useAppearance` no longer forces dark for Terminal in its scheme observer.
- Terminal keeps its mono font, square corners, `[ … ]` headings and drawn borders in both modes.

## QA suites

Same rule as `plan.md`.

- The Workflow change moves controls:
  - adding a stage now goes through the `+` and the dialog;
  - the name input appears after selecting the stage;
  - the "can move to" checkboxes sit inside "Allowed moves".

  Update the suite steps that add, rename or set moves on stages accordingly, and list each edited step in the PR.
- Any step asserting "Terminal is dark-only" or a disabled Light radio under Terminal changes too.

## Acceptance

1. At 1440×903, Workflow matches `design/workflow*.jpg`: track, the selected stage's edit section, the insert dialog.
2. Scroll the List page: the band sticks, turns translucent with blur, outline and shadow, and goes back to solid at the top. Terminal stays solid.
3. Board, Progress and Workflow draw default stages in the theme tones; a custom colour stays.
4. Terminal + Light renders a light terminal look and persists after reload.
5. Unit tests and QA suites pass. Every edited step is listed in the PR. Run the real app end to end before merge.
