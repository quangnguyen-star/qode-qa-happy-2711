# qa-happy-2711 — Celestia-Inspired Shell and Todo Workspace

**Date:** November 29, 2026  
**Owner:** Quang Nguyen  
**Status:** Proposed visual direction  
**Companion:** [Consolidated UI/UX improvement spec](qa-happy-2711-ui-ux-improvement-spec.md)

## 1. Design intent

Keep the Celestia-inspired desktop-shell identity: a compact icon rail, a rounded application frame, a Today/calendar widget and clearly layered surfaces. Make the todo workspace feel like an application inside that shell, with controls, spacing and density that belong to the same system.

The current mismatch is between a desktop-style shell and a large, conventional web form inside it. Resolve that mismatch while preserving the shell. Task content must remain the primary working area; the calendar and summary support it.

This is a proposed interpretation of the inspiration based on the current app. No specific Celestia screenshot, version or design file has been supplied, so this spec does not claim to reproduce Celestia exactly. The dimensions and tokens below are product choices for this app.

### Scope and precedence

This spec governs visual composition, component treatment and responsive presentation. The companion spec continues to govern persistence, Undo, authentication, account operations, due-state rules, validation and accessibility behavior.

Where the earlier spec calls for a plain header/navigation arrangement, use the shell layout in this document instead. Preserve the earlier functional requirements, including keyboard alternatives, full mobile titles, save feedback and responsive views. This spec adds no backend features or new dashboard data.

## 2. Principles

1. **Shell remains recognizable.** Keep the rail, rounded frame and Today widget as the app’s identity.
2. **Tasks dominate the workspace.** At desktop sizes, the task area occupies more space than shell utilities and expanded widgets.
3. **Hierarchy comes from surfaces and spacing.** Avoid giving every container the same border, shadow and corner radius.
4. **One control family.** Buttons, fields, menus and drawers share geometry and interaction states.
5. **Compact by default, detail on demand.** Keep quick add and task summaries small; open the drawer for detailed editing.
6. **Restrained color.** Use one cool accent for selection and focus. Reserve semantic colors for due state, errors and stage indicators.

## 3. Application composition

### Desktop, 1024px and wider

Use an outer shell inset 8px from the viewport. Inside it, a 64px navigation rail sits beside a flexible workspace. The rail and workspace remain aligned to the same application frame.

The workspace has a compact Today region, then a page header, toolbar and content area. Center the content within the available workspace, rather than within the full browser width.

```text
╭──────────────────────────────────────────────────────────────────────╮
│ Q  │ Today                       Overdue  Due today  Effort   Expand │
│    ├─────────────────────────────────────────────────────────────────┤
│ ◉  │ List                                             + Add todo   │
│ □  │ All   Work   Personal   …                                      │
│ ≡  │ Search tasks…                  Filters   Sort   Saved          │
│ ↗  │                                                               │
│    │ □ Task title                                  Due chip   ⋯    │
│    │ □ Task title                                  Due chip   ⋯    │
│    │ □ Task title                                  Due chip   ⋯    │
│    │                                                               │
│ ⚙  │                                                               │
│ ?  │                                                               │
│time│                                                               │
╰──────────────────────────────────────────────────────────────────────╯
```

The drawing illustrates hierarchy, not additional navigation items or data. Render only lists and tasks that exist.

### Layout dimensions

| Element | Target |
| --- | --- |
| Outer frame | 8px viewport inset; 20px radius; subtle 1px edge |
| Rail | 64px wide; fixed within shell; its own vertical overflow when needed |
| Rail item | 44×44px hit area; 20–22px icon |
| Workspace content | Maximum 1120px; centered within remaining workspace |
| Content horizontal padding | 24px desktop, 20px tablet, 16px mobile |
| Page header | Approximately 56px; title and primary action aligned |
| Toolbar controls | 36px high on fine pointers; 44px hit areas on coarse pointers |
| Standard section gap | 24px; related controls 8px; grouped content 16px |
| Drawer | 480px desktop/tablet, constrained by viewport; full screen on mobile |

Avoid nesting a large Todos card inside the workspace. The workspace itself is the surface for the list. Cards are reserved for actual task cards, widgets, dialogs and other discrete content.

## 4. Navigation rail and shell utilities

- Keep the Q mark at the top and the existing view icons below it.
- Use a filled rounded active item with strong icon contrast. Inactive icons remain quieter but readable.
- Keep icon sizes and spacing consistent; do not make the active icon larger than its neighbors.
- Show tooltips on hover and keyboard focus. Every icon has an accessible name; current route uses `aria-current="page"`.
- Keep Profile, Settings and Help visually grouped toward the lower rail, distinct from the working views.
- Keep the clock as a quiet bottom-rail utility. Notification and Sign out controls must fit without clipping or pushing navigation offscreen.
- Account email belongs in the Profile/account surface, or in the mobile menu. Remove the bold email line competing with the page title above every view.
- A rotated active-view caption may remain as a small shell motif. It is optional, visually secondary and decorative to assistive technology when it duplicates the navigation label.
- Remove the duplicate `List | Board` navigation inside Board. Avoid simultaneous sidebar, rotated caption, breadcrumb and page title all acting as equally prominent location indicators.
- Use one page title. Keep breadcrumbs only on genuinely nested pages, such as Settings → Workflow.

## 5. Today and calendar widget

Keep Today as a shell feature. Its default presentation is compact; expansion reveals the existing calendar and summary without leaving a wide empty region.

### Compact state

- Height approximately 56px.
- Today label on the left; the existing Overdue, Due today and Effort left summary on the right, followed by Expand.
- Use one line of labels and values with clear grouping. Do not show a large progress ring in this state.
- On mobile, show Today, a short existing summary where space permits, and the expansion control. Do not squeeze three KPIs into unreadable widths.
- Persist the expansion preference for the current user/device. Changing views should not reset it.

### Expanded state

- Desktop layout: calendar approximately 252px wide; the existing progress and KPI summary uses the remaining width in a balanced grid.
- Align both sections to the same top edge; use a 24px gap and shared content width with the workspace below.
- Target height 280–320px. Avoid stretching the widget across the entire workspace while placing all its content in the left half.
- The progress ring must have an accessible label explaining its value. Keep it proportionate to the KPI group rather than treating it as a hero graphic.
- Calendar: compact seven-column grid, consistent cell sizes, visible today state and distinct focus state for any interactive dates.
- Mobile: stack the calendar and summary. Keep the collapsed state as the initial default so tasks remain reachable.
- Use existing data only. Empty summary values render quietly; do not invent additional widgets to fill space.

## 6. Visual tokens

The following palette is the starting implementation target. Validate contrast in the browser after applying opacity, overlays and interaction states.

### Color

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--shell-bg` | `#F3F5F8` | `#10141B` | Outer shell/rail base |
| `--workspace-bg` | `#FFFFFF` | `#151A22` | Main work surface |
| `--surface-raised` | `#FFFFFF` | `#1E2530` | Popover, widget, dialog |
| `--surface-hover` | `#EDF2F8` | `#273142` | Hover and quiet selection |
| `--text-primary` | `#172033` | `#E8EDF5` | Titles and task content |
| `--text-secondary` | `#526176` | `#A9B6C9` | Metadata and secondary labels |
| `--border-subtle` | `#DEE4ED` | `#354154` | Decorative separators |
| `--control-border` | `#7C8798` | `#7C8CA5` | Required field/control boundaries |
| `--accent` | `#315CCF` | `#A5BCFF` | Focus, selection and links |
| `--danger-text` | `#B42318` | `#FFB4AB` | Error and overdue text |
| `--warning-text` | `#805500` | `#F4D58A` | Due-today and due-soon text |

Use a dark neutral primary button with light text in light mode, and a light neutral primary button with dark text in dark mode. This keeps the shell’s monochrome character; the cool accent identifies focus and selection.

Semantic chips use a light tint behind semantic text, with colors verified in both themes. A subtle separator token must not be used as the sole required boundary of an interactive control when its contrast is insufficient.

### Typography

Use one sans-serif family throughout: the system UI stack initially, to preserve desktop-shell familiarity and avoid a new font dependency.

| Role | Size / line-height | Weight |
| --- | --- | --- |
| Page title | 24 / 32px | 600 |
| Section/widget title | 16 / 24px | 600 |
| Task title/body | 16 / 24px | 400–500 |
| Button/field label | 14 / 20px | 500 |
| Metadata/helper text | 13 / 18px | 400 |
| KPI value | 24 / 32px | 600 |
| Mobile input text | At least 16px | 400 |

Avoid all-caps section labels and bold metadata competing with task titles. Use tabular numerals for the clock and KPI values.

### Geometry and depth

- Outer shell: 20px radius.
- Widget/dialog/drawer: 12–16px radius where appropriate.
- Field/button/task card: 8px radius.
- Small chips: 6px radius; pills only for compact count/filter indicators.
- Shell and content use minimal shadow. Reserve a soft elevated shadow for popovers/dialogs.
- Focus ring: 2px accent with 2px offset. Preserve visibility against both adjacent surfaces.
- Avoid heavy blur, large decorative shadows and nested outlined cards.

## 7. List workspace

### Page structure

1. Page title and primary Add todo action.
2. Existing list selectors, with a secondary Create list action.
3. Search/filter/sort toolbar.
4. Compact quick-add control and task list.

Quick add consists of title + Add. More options reveals dates, effort, description and tags. It must not expand by default on every visit. The page-level Add action focuses or reveals this same input; it does not create a second form.

### Task rows

- Desktop rows are approximately 56–64px minimum, growing naturally with wrapped titles or metadata.
- Visual checkbox approximately 24px; touch hit area 44px without taking extra width away from the title.
- Title has highest visual priority; due chip and other metadata remain secondary.
- Use a quiet divider or hover surface rather than a rounded outlined card around every List row.
- Show actions on hover/focus on desktop and in a visible ⋯ menu on mobile.
- Mobile: title wraps beside checkbox; priority, due state, tags and subtask count wrap below. No clipped or overlapping badges.
- Completed titles may use strikethrough and a checkmark. Keep the text readable; do not fade the entire row with opacity.

### Empty List

Use one small empty state in the task region, with a short explanation and one action that focuses quick add. Remove large dashed containers and repeated Add buttons. Keep search/filter controls visually secondary when there are no tasks.

## 8. Board workspace

- Use the same page header and toolbar as List.
- Column headers: stage color indicator, stage name, count and one quiet + Add action.
- Columns use a subtle background or boundary. Avoid a thick outer border plus another dashed empty-state box inside.
- Cards contain priority, title, due chip, tags and subtask count. Open the drawer for editing; provide accessible stage movement through the card menu.
- One empty column message and one add entry point per column. Do not show both a header + Add and an equally prominent Add a todo button in the empty state.
- Desktop: equal-width columns with consistent gutters. Tablet: intentional internal horizontal scroll. Mobile: stage tabs and one visible column at a time.
- Stage names, counts and add actions align across columns even when content is empty.

## 9. Timeline, Progress and secondary pages

### Timeline

Use the same shell and page header. Keep the date navigation and Day/Week controls grouped. Grid headers and task rows use consistent typography and row height. Keep the name column sticky and show readable titles on bars. Move date editors into a drawer/popover. Mobile defaults to the agenda presentation from the companion spec.

### Progress

Use compact KPI widgets with consistent number alignment, labels and units. The chart receives more visual space than individual KPI decoration. Reuse Today’s KPI typography rather than introducing another card style. Avoid showing the same large dashboard twice: Today remains compact by default on Progress.

### Settings, Profile and Help

Keep the shell. Limit form width to 640px, aligned to the same workspace grid. Use section headings and whitespace instead of wrapping every field group in another card. Danger actions remain visually separated. Help must match the actual navigation and name its destination clearly.

### Drawer and popovers

- Reuse the raised-surface token, radius and border system.
- Drawer header is sticky: title, Saving/Saved state and close action.
- Group fields with spacing and short section headings; avoid a large inventory of equally prominent labels.
- Use a backdrop for modal drawers, with focus containment, Escape and focus return.
- Mobile drawer becomes a full-screen sheet with a stable header and scrollable body.
- Menus/popovers share the same treatment; danger items use text color and hover/focus tint rather than a permanently solid red block.

## 10. Mobile shell

At widths below 640px, replace the rail with a compact top bar: Q mark, current view and menu. Put the account email and Sign out inside the menu sheet. Notifications may remain in the top bar if they fit; avoid crowding it with clock and multiple utility icons.

The menu sheet preserves the desktop navigation order, with icon and text labels. Keep Today compact beneath the top bar. Use 16px content padding and avoid an extra outer card around the page.

The app must remain usable at 320px. At 360/390px, quick add and the first task or compact empty state should be visible without scrolling through expanded optional fields when Today is collapsed. Floating controls must respect safe-area insets and never obscure rows or toasts.

## 11. Motion and states

Use short, functional transitions for hover, popover and drawer changes. Avoid animated entry effects on every row or widget. Respect reduced-motion preferences.

Every component needs default, hover, focus, disabled, pending and error states where applicable. Pending saves use the companion spec’s Saving/Saved feedback. Empty, loading and error states keep the same layout grid and avoid large shifts.

## 12. Delivery sequence

### Pass 1 — Shell composition

- Align Today and workspace to one content grid.
- Implement compact Today default and balanced expanded state.
- Normalize rail sizing, utility placement and active state.
- Remove the competing account-email line and duplicate view navigation.

### Pass 2 — Workspace and components

- Remove the outer Todos card and oversized empty-state borders.
- Convert add forms to quick add + More options.
- Apply shared typography, spacing, radii and field/button tokens.
- Normalize List, Board and drawer presentation.

### Pass 3 — Responsive and state review

- Review populated and empty views at 320, 360, 390, 768, 1024 and 1440px.
- Verify light/dark states, contrast, keyboard focus and reduced motion.
- Confirm the companion spec’s data-safety and feedback behavior survives visual changes.

## 13. Acceptance checklist

### Composition

- [ ] Rail, rounded frame and Today retain the shell-inspired identity.
- [ ] Today is compact on initial load; expansion does not create a large unused horizontal region.
- [ ] Page header, Today content and main content follow the same grid.
- [ ] The task area remains the primary working region.
- [ ] No large Todos card surrounds the entire List workspace.
- [ ] No duplicate List/Board navigation or bold account-email line competes with the title.
- [ ] Clock, notification and account controls fit without clipping at shorter viewport heights.

### Components

- [ ] Buttons, fields, chips, menus and drawer share the specified geometry and typography.
- [ ] Quick add is compact; optional fields stay collapsed until requested.
- [ ] Empty states have one add entry point and no nested dashed frame.
- [ ] Board columns align; cards contain summary information rather than inline edit forms.
- [ ] Done content remains readable and task metadata is visually secondary.

### Responsive and accessibility

- [ ] No horizontal page scroll at 320–1440px; intended Board/Timeline scrolling stays inside their containers.
- [ ] At 360/390px with Today collapsed, optional form fields do not push all task content below the initial viewport.
- [ ] Mobile titles wrap without disappearing or overlapping chips/actions.
- [ ] Coarse-pointer hit areas remain at least 44px without enlarging the visual checkbox box.
- [ ] Text and relevant control contrast meet the companion spec in both themes.
- [ ] Keyboard focus is visible; navigation, menus and drawers remain operable.
- [ ] Modal focus containment, Escape and focus return work.
- [ ] Reduced motion and safe-area insets are respected.

### Visual review fixtures

Capture the same scenes in light and dark at 390px and 1440px, with additional 320px checks:

- [ ] Empty List with Today compact and expanded.
- [ ] Populated List with a long title, overdue task, tags and Done task.
- [ ] Board with populated and empty stages.
- [ ] Timeline with scheduled and unscheduled tasks.
- [ ] Drawer with saved, saving and error states.

Use QA fixtures to verify populated states; the current empty account does not establish how the updated task cards or drawer look with real content.

## 14. Current design evidence

These screenshots show the app inspected on November 29, before the changes proposed here:

- [Desktop, Today expanded](screenshots/design-list-1440.png)
- [Desktop, Today collapsed](screenshots/design-list-collapsed.png)
- [Desktop Board](screenshots/design-board-current.png)
- [Mobile List](screenshots/design-mobile-list.png)
- [Mobile Board](screenshots/design-mobile-board.png)

The additional November 28 [QA report](report.md) and [consolidated behavior spec](qa-happy-2711-ui-ux-improvement-spec.md) remain companion references.
