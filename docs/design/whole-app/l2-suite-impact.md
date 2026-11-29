# QHC-23 (L2) suite impact

`qa/suites/*.json` are not edited by this ticket. This is the list of steps the List rework changes, for the suite owner.
A step is written `scenario.step` (0-based, as in the JSON). Counted from the suites on `main` @ 62143b1.

## 1. `todo-input` exists only inside the New todo modal (plan decision 1)

Old: the bottom input pill carried `todo-input` on the List page, always on screen.
New: `todo-input` (id `todo-input`) is the Title of the New todo modal, mounted only while it is open. Open it first with a click on
role `button` name `New todo` (or press `n`). Enter in the Title submits and closes the modal.
Reason: the pill is removed (gap report section 3, item 3).

### 1a. `fill todo-input` (49 steps): insert `click button "New todo"` before the fill
- `qh2-107-design-pass-and-guideline-ui-consistency-a11y-re`: 1.10, 2.5, 2.8
- `qh2-128-plan-forms-validation-confirms-and-tour-polish`: 1.5
- `qh2-13-plan-todo-due-dates`: 0.2, 1.5
- `qh2-134-rev-1-initial-plan-epic-set-to-a-new-epic-see-be`: 0.2, 1.2
- `qh2-136-plan-compact-list-and-consistent-wording`: 0.2, 1.2
- `qh2-154-plan-qa-happy-2711-ui-ux-improvement-spec-epics`: 0.1, 3.2, 3.4
- `qh2-17-plan-shared-lists`: 0.12
- `qh2-170-plan-caelestia-style-shell-themeable-appearance`: 0.3
- `qh2-30-plan-image-attachments-on-todos`: 0.2, 1.12, 2.5, 3.5, 4.5
- `qh2-34-plan-tags-tag-filter-and-title-search-on-todos`: 0.4, 0.8, 1.7
- `qh2-42-plan-board-view-to-do-in-progress-done`: 2.1
- `qh2-47-plan-timeline-gantt-view-with-start-and-due-date`: 0.2, 1.1, 2.1
- `qh2-54-plan-progress-view-personal-todo-dashboard`: 0.15, 1.7, 2.10
- `qh2-60-plan-private-per-view-annotations-on-todos`: 0.6, 1.6, 2.6, 3.6
- `qh2-66-plan-planning-fields-on-todos-start-expected-end`: 0.1, 2.1, 3.5, 3.15
- `qh2-84-plan-priority-subtasks-sorting-and-saved-filters`: 0.5, 1.5, 1.8
- `qh2-90-todo-detail-side-panel-comments-and-activity-mcp`: 0.5, 1.5, 2.5
- `todo-auth`: 0.6, 1.5
- `todo-notes`: 0.7, 1.7, 2.12

### 1b. `assert visible todo-input` (79 steps, mostly the "todo page is shown" precondition)
Old: visible on load. New: not visible until the modal is open. Assert role `button` name `New todo` (or `heading` level 1 `Todos`) visible instead, or open the modal first when the step is a precondition for the fill that follows.
- `qh2-107-design-pass-and-guideline-ui-consistency-a11y-re`: 0.4, 1.4, 1.9, 2.4, 2.28, 3.6
- `qh2-114-see-previous-saved-text-re-filed-under-a-new-epi`: 0.10
- `qh2-128-plan-forms-validation-confirms-and-tour-polish`: 1.4
- `qh2-13-plan-todo-due-dates`: 0.1, 1.4, 1.16, 1.25
- `qh2-134-rev-1-initial-plan-epic-set-to-a-new-epic-see-be`: 0.1, 1.1
- `qh2-136-plan-compact-list-and-consistent-wording`: 0.1, 1.1
- `qh2-17-plan-shared-lists`: 0.4, 0.11, 0.40, 0.55, 0.67, 0.77
- `qh2-170-plan-caelestia-style-shell-themeable-appearance`: 2.4
- `qh2-178-plan-default-wallpapers-8-theme-presets-light-mo`: 1.4
- `qh2-30-plan-image-attachments-on-todos`: 0.1, 1.4, 1.11, 1.35, 2.4, 3.4, 4.4
- `qh2-34-plan-tags-tag-filter-and-title-search-on-todos`: 1.4, 1.17
- `qh2-47-plan-timeline-gantt-view-with-start-and-due-date`: 0.1
- `qh2-54-plan-progress-view-personal-todo-dashboard`: 0.4, 0.11, 1.4, 1.6, 2.4, 2.9
- `qh2-60-plan-private-per-view-annotations-on-todos`: 0.4, 1.4, 2.4, 2.19, 3.4
- `qh2-66-plan-planning-fields-on-todos-start-expected-end`: 3.4
- `qh2-72-plan-personal-api-keys-mcp-server-at-mcp`: 0.4, 1.4
- `qh2-78-plan-custom-stages-per-person-workflow`: 0.4, 1.4, 2.4, 3.4
- `qh2-84-plan-priority-subtasks-sorting-and-saved-filters`: 0.4, 1.4, 2.4, 2.16, 3.4
- `qh2-90-todo-detail-side-panel-comments-and-activity-mcp`: 0.4, 1.4, 2.4
- `qh2-96-mcp-parity-every-personal-todo-action-available`: 0.4, 1.4, 2.4, 3.4
- `signup`: 0.4, 1.4, 1.11
- `todo-auth`: 0.4, 0.28, 1.4, 1.15, 1.25
- `todo-notes`: 0.4, 1.4, 1.12, 1.16, 2.4, 2.11, 2.35

## 2. "More options" is gone (10 steps)
Old: click role `button` name `More options` (exact) to reveal `new-todo-start-date`, `new-todo-due-date`, `new-todo-effort`, `new-todo-note`, `new-todo-tags`.
New: delete the step. Those testids are always present in the open modal, and `new-todo-tags` is now the chip input (a comma or Enter adds a tag; text left in it is added on submit).
Reason: the "More options" card is removed (item 3).
- `qh2-13-plan-todo-due-dates`: 0.3, 1.6
- `qh2-34-plan-tags-tag-filter-and-title-search-on-todos`: 0.1, 1.5
- `qh2-47-plan-timeline-gantt-view-with-start-and-due-date`: 0.3, 1.2
- `qh2-54-plan-progress-view-personal-todo-dashboard`: 2.11
- `qh2-66-plan-planning-fields-on-todos-start-expected-end`: 2.2
- `todo-notes`: 0.5, 1.5

## 3. Deleting a todo asks first (5 steps)
Old: click `todo-delete` hides the row and raises the Undo toast.
New: click `todo-delete` opens an `alertdialog` named `Delete "<title>"?`; click its `Delete` button (Cancel is focused), then the row hides and the Undo toast shows.
Reason: every delete confirms first (gap report section 19, item 7 of section 3). `todo-delete` is now the 32px icon button (title "Delete"), no visible text.
- `qh2-13-plan-todo-due-dates`: 0.25
- `qh2-154-plan-qa-happy-2711-ui-ux-improvement-spec-epics`: 0.16, 0.22
- `qh2-170-plan-caelestia-style-shell-themeable-appearance`: 0.25
- `todo-auth`: 0.16

## 4. Done todos are hidden by default (20 steps touch the done checkbox)
Old: a ticked row stayed in the list, checked.
New: `prefs.hideDone` (default on) hides done todos in the List. A just-ticked row stays about 0.9s while it settles, then leaves. Steps that tick a todo and then expect it "still listed" or ask to un-tick it need Show done on first (the "Show done" chip L1 adds, or the drawer's Hide done toggle). The toast `Marked "<title>" done` (with Undo) or `Reopened "<title>"` follows a tick. Pager text `a-b of n, k done hidden` counts what is shown.
Steps on the Board or inside the panel (subtask ticks) are not affected by this ticket; the ones to check are the List ticks: qh2-13 0.23, qh2-54 1.15/1.17/1.59/1.61/2.34/2.36, qh2-60 3.9, qh2-66 2.16/2.20/3.14, qh2-154 3.9, qh2-128 1.14, todo-auth 0.13.
- `qh2-128-plan-forms-validation-confirms-and-tour-polish`: 1.14, 1.19, 1.20
- `qh2-13-plan-todo-due-dates`: 0.23
- `qh2-136-plan-compact-list-and-consistent-wording`: 0.7
- `qh2-154-plan-qa-happy-2711-ui-ux-improvement-spec-epics`: 3.9
- `qh2-42-plan-board-view-to-do-in-progress-done`: 2.4
- `qh2-54-plan-progress-view-personal-todo-dashboard`: 1.15, 1.17, 1.59, 1.61, 2.34, 2.36
- `qh2-60-plan-private-per-view-annotations-on-todos`: 3.9
- `qh2-66-plan-planning-fields-on-todos-start-expected-end`: 2.16, 2.20, 3.14
- `qh2-84-plan-priority-subtasks-sorting-and-saved-filters`: 0.19, 0.27
- `todo-auth`: 0.13

## 5. Empty-state "Add a todo" (3 steps)
Old: the button focused the input pill. New: it opens the New todo modal.
- `qh2-107-design-pass-and-guideline-ui-consistency-a11y-re`: 1.6, 1.8, 1.18

## 6. Smaller changes, no suite step found that depends on them
- The Overdue chip reads `Overdue (n)` (it was `Overdue n`); `quick-overdue` is kept. It is rendered by `FilterBar` (L1).
- Rows: no "Expected end:" text or `todo-row-end-chip`, tags carry no `#`, the due pill is `due-chip` with the design's labels, `todo-move` and `todo-delete` are always visible (no hover hide, no `todo-actions-toggle`).
- The Ctrl K chip, the `>` handoff in the pill and typing-to-filter are removed. The Ctrl K shortcut and the palette stay; the palette's "New todo" opens the modal.
- Paging: 10 rows per page. No suite asserts more than 1 owned todo (`owned_count` max is 1), so none depends on more than a page.
