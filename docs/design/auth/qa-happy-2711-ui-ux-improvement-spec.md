# qa-happy-2711 Todo App — Consolidated UI/UX Improvement Spec

**Date:** November 28, 2026  
**Author:** Quang Nguyen  
**Status:** Draft for implementation  
**App:** https://quang-nguyen--qa-happy-2711-5000.devfab.ai/

This spec combines the two manual QA rounds supplied by Quang with the additional Chrome/CDP review from the same day. It consolidates overlapping findings into one implementation backlog and defines the required behavior, priorities and acceptance checks.

Fix the P0 data-safety, mobile-layout and sign-out issues first. Then deliver feedback, due-state indicators, account flows and responsive improvements through the four epics below.

## 1. Scope and evidence

The supplied QA rounds covered 1054px desktop and 390px mobile in light and dark themes. The additional Chrome/CDP review covered 1440×900, 768×1024, 390×844 and 320×812 CSS-pixel viewports, using the existing QA session.

The CDP review inspected List, Board, Timeline, Progress, Profile, Settings, Help, the todo drawer, Filters and mobile navigation. It used rendered UI, accessibility snapshots, computed styles, screenshots and console output. It did not validate CRUD, upload, authorization, password reset or screen-reader flows.

Evidence labels used in the issue register:

- **QA:** reported in the supplied two-round QA spec; not necessarily independently reproduced during the CDP review.
- **CDP:** observed or measured in the additional Chrome/CDP review.
- **Design requirement:** an agreed target behavior or usability improvement, rather than an independently demonstrated defect.

The target is WCAG 2.2 AA. Heuristics and product requirements guide usability choices; they do not establish WCAG conformance. Passing an automated accessibility scan is one release check, not a complete accessibility assessment.

**Out of scope:** new product features beyond those explicitly named here.

### Priority

- **P0:** data loss, broken layout or security/privacy risk. Fix before the next epic.
- **P1:** missing expected behavior or a significant usability/accessibility issue.
- **P2:** polish and consistency.

## 2. Consolidated issue register

The original 14 issue numbers are retained. Issues 15–16 add findings from the CDP review. The oversized add form is addressed in the responsive requirements rather than duplicated as another issue.

| # | Area | Issue | Required outcome | Priority | Evidence |
| --- | --- | --- | --- | --- | --- |
| 1 | Todo drawer | Editing the title and pressing Esc silently discards the edit | Auto-save on blur or after 800ms idle; Esc/close flushes pending edits. If saving fails, keep the drawer open with the edit and an error | P0 | QA |
| 2 | List, mobile | At 390px, title shrinks to 2–3 characters; large checkbox box and metadata crowd the row; Expected-end chip overlaps controls. At 320px, titles can disappear | Title uses the remaining width beside a 24px visual checkbox with a 44px touch area; metadata wraps below; actions move into a menu | P0 | QA + CDP |
| 3 | Sign out | User stays on the current page, including a 404 with “Back to your list” | Redirect to `/login` and show “Signed out” | P0 | QA |
| 4 | Login / Signup | Auth card stretches to approximately 990px | Centered card, maximum width 400px | P1 | QA |
| 5 | List chips / Share | Opening Share inserts the panel into the chip row and pushes All down | Anchored popover/dialog from the list’s More button; bottom sheet on mobile | P1 | QA |
| 6 | List More menu | Delete always has a solid red background; menu lacks menu semantics | Danger text; tinted danger background on hover/focus; menu/menuitem roles and full keyboard behavior | P1 | QA |
| 7 | Timeline, dark | Unfinished bar is solid white without a title; Done bar is almost invisible | Visible labeled bars; title text at least 4.5:1 in both themes; distinguishable Done state | P1 | QA |
| 8 | Timeline | Inline date editors extend beyond the visible chart area and are difficult to discover | Edit dates in the drawer or a popover opened from the task; remove inline row editors | P1 | QA + CDP |
| 9 | Timeline | Switching theme resets scroll to today | Preserve scroll position and current visible date range | P2 | QA |
| 10 | Board | Cards expose stage, dates, effort and Annotate; duplicate List/Board navigation adds clutter | Compact cards with priority, title, due chip, tags and subtask count; edits in drawer; stage move in accessible menu; remove duplicate navigation | P1 | QA + CDP |
| 11 | Board near 900px | Toolbar wraps to three lines; long add labels misalign inputs | One-line tablet/desktop toolbar; one “+ Add” button per column with an accessible add flow | P2 | QA |
| 12 | Add todo form | Effort placeholder is clipped; date-field widths change when errors appear | Placeholder “0”; unit in label; stable field widths and reserved error space | P2 | QA + CDP for placeholder |
| 13 | Progress | Label casing and units differ | “Planned effort (h)” and “Done effort (h)” | P2 | QA + CDP |
| 14 | Subtasks | Parent can be completed with subtasks still open | Confirm “1 subtask still open — mark all done?” with pluralization | P2 | QA |
| 15 | Done rows / cards | Active Done title has insufficient contrast in light theme | Keep Done styling without reducing readable text below 4.5:1 | P1 | CDP, measured |
| 16 | Help | Workflow instructions direct users to Board, but the actual link is in Settings | Help links directly to Settings → Edit workflow stages and matches the final navigation | P2 | CDP |

### Evidence details

**Mobile List, issue 2:** at 390px, “Retest todo” renders as a few characters and Expected-end overlaps the controls. At 320px, titles disappear and date chips are clipped. See [390px](screenshots/mobile-list-retry.png), [320px](screenshots/list-320.png) and [tablet comparison](screenshots/list-tablet.png).

**Timeline, issue 8:** the plain screenshot shows editors clipped inside the scrollable chart, rather than visibly overlapping the Unscheduled sidebar. The initial annotated screenshot outlines offscreen controls and exaggerates the apparent overlap. Use the [plain desktop screenshot](screenshots/timeline-retry.png) as the reference. See also [mobile Timeline](screenshots/mobile-timeline.png). Horizontal scrolling within a timeline grid is not by itself a WCAG Reflow failure.

**Done contrast, issue 15:** the 16px title uses RGB 85,85,85 with an ancestor opacity of 0.6 over white. Its effective color is approximately `#999999`, producing **2.849:1** contrast. The detail-opening button remains enabled, so this is not an inactive-control exemption. See [light List](screenshots/list-light.png). This measurement applies to light theme; dark theme requires its own measurement. [WCAG 1.4.3](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) requires 4.5:1 for this normal-sized text.

**Help, issue 16:** compare [Help](screenshots/help.png), [Board](screenshots/board.png) and [Settings](screenshots/settings.png).

## 3. Auth and account

Provide a show-password toggle instead of a confirm-password field. Use the following requirements as product decisions informed by the form-design references in section 12.

### Preserve existing behavior

The supplied QA spec reports these behaviors as correct: email/current-password/new-password autocomplete, generic login errors, trimmed email with case-insensitive matching, Enter to submit, disabled submit button while pending, and the “At least 8 characters” hint. Preserve them and include them in regression checks.

| Item | Requirement | Priority |
| --- | --- | --- |
| Show password | Eye-icon button inside password fields on Login and Signup. Toggle accessible name between “Show password” and “Hide password”; `aria-pressed` reflects visibility | P1 |
| Forgot password | Link under Login password field. Email reset link; token valid 30 minutes and single use. Always respond “If that email has an account, we sent a link” | P1 |
| Change password | Profile form with current and new password, with visibility toggles. Success toast; invalidate other sessions | P1 |
| Delete account | Profile danger zone. Require typed email confirmation. Delete the account’s todos, lists, shares and API keys | P1 |
| Rate limit | Five failed logins per email in 15 minutes, then “Too many attempts, try again in N min” | P1 |
| Session expiry | On mid-session 401, redirect to `/login?next=<path>` with “Session expired, log in again”; return to the intended app path after login | P1 |
| Auth card | Centered, maximum width 400px, responsive side padding | P1 |
| Submit feedback | Spinner and “Logging in…” / “Creating account…” while pending | P2 |
| Autofocus | Focus email on initial Login/Signup load | P2 |
| Input names | `name="email"` and `name="password"` for reliable password-manager matching | P2 |
| Password strength | Reject passwords present in breach lists, for example through HIBP’s k-anonymity API. Strength meter optional | P2 |

Sign-out must invalidate the session and redirect from every route to `/login`, where the “Signed out” toast appears.

## 4. Toasts and action feedback

Destructive actions use Undo without a confirm step, except the irreversible operations explicitly listed below. Async actions give feedback. Visible inline edits use a saved state rather than success toasts.

### Global behavior

- Bottom-center on mobile and bottom-left on desktop, above fixed controls and safe-area insets.
- Maximum three stacked toasts, newest on top.
- Info/success: 5 seconds. Actionable toasts: 8 seconds. Pause timers on hover or focus. Errors remain until dismissed.
- Every toast has a close button.
- Status announcements use `role="status"` / polite live updates; errors use `role="alert"`. Avoid duplicate announcements.
- Use past tense and quote object names, truncating the displayed name to 40 characters, for example `Todo “Write QA report” deleted`.
- Never move focus to a toast. Action buttons are reachable with Tab.
- Ctrl/Cmd+Z invokes the latest available app Undo when the user is not editing text; preserve native text Undo in inputs, textareas and editable content.

| Action | Feedback | Action button | Confirmation |
| --- | --- | --- | --- |
| Delete todo | `Todo “{title}” deleted` | Undo | None; remove inline confirm |
| Delete list | `List “{name}” deleted · {n} todos moved to No list` | Undo | None |
| Delete subtask / tag / image / comment | “Subtask deleted”, etc. | Undo | None |
| Mark todo done, including bulk | “Marked done”, only if it leaves the current filtered view | Undo | None, except the open-subtask check in section 8 |
| Move todo to list/stage, by drag or select | `Moved to {list/stage}`, only if it leaves the current view | Undo | None |
| Share list | `Invite sent to {email}` | — | None |
| Stop sharing | `Stopped sharing with {email}` | Undo | None |
| Save filter | `Filter “{name}” saved` | — | None |
| Create API key | Show key once in a dialog with Copy; “Key copied” after copy | Copy in dialog | None |
| Revoke API key | Result shown in the key list; failure feedback if needed | — | Confirm dialog; cannot Undo |
| Delete account | Account deletion flow | — | Type email to confirm |
| Copy URL / key | “Copied” / “Key copied” | — | None |
| Profile save / change password | “Profile saved” / “Password changed” | — | None |
| Sign out | “Signed out” on Login | — | None |
| Failed save, network/5xx | “Couldn’t save — check your connection”; preserve edit locally | Retry | — |
| Offline | Persistent banner: “You’re offline. Changes will sync when you reconnect.” | — | — |

Undo restores the prior state, including subtasks, tags, list membership and ordering where applicable. The offline message is valid only when edits are retained and actually retried on reconnect.

### Inline saves in the drawer

Title, dates, effort, priority and tags auto-save on blur or after 800ms idle. Show “Saving…” and then “Saved” next to the drawer title. Do not show a toast for each successful inline edit.

## 5. Overdue and due-soon indicators

Compute due state from Expected end in the user’s local timezone. Use color, icon and text together; do not rely on color alone.

| State | Rule | Chip in List, Board, Timeline row and drawer | Color |
| --- | --- | --- | --- |
| Overdue | Not Done; Expected end before today | Alert icon + “Overdue · 3d”; minimum “1d” | `--danger` tinted background and readable text |
| Due today | Not Done; Expected end is today | Clock icon + “Due today” | `--warning` |
| Due soon | Not Done; Expected end in the next two days | Clock icon + “Due Tue” | Lighter warning tint |
| Upcoming | Not Done; Expected end more than two days away | Calendar icon + localized short date; include year only outside current year | Neutral |
| Done late | Done; Actual end after Expected end | Check icon + “Done 2d late” | Neutral text with a small danger dot |
| Done | Done and not Done late | No due chip; completed styling that preserves text contrast | Neutral |

Done-late takes precedence over the general Done rule. An item without Expected end has no due chip and is never overdue.

### Behavior by view

- **List:** “Overdue (n)” quick filter next to Filters, applying Expected end = Overdue. Ascending Expected-end sort puts overdue items first.
- **Navigation:** show overdue count on List when greater than zero, for example “List • 3”, with accessible name “List, 3 overdue”.
- **Board:** overdue cards have a 3px danger left border plus the chip.
- **Timeline:** extend overdue bars from Expected end to today with a hatched danger segment. Keep the today line above bars.
- **Progress:** Overdue KPI links to List with the overdue filter applied.
- Recompute at local midnight and on window focus, without reload.

All chip text must meet the applicable contrast requirement in both themes.

## 6. Responsive layout

Use breakpoints below 640px, 640–1023px and at least 1024px. Test at 360, 390, 768, 1024 and 1440px, plus a 320px Reflow regression check. Include 900px Board and 1054px desktop regression checks for the reported layouts.

No horizontal **page** scrolling. Board and Timeline may have intentional internal horizontal scrolling with a visible affordance.

Maximum content widths: app views 1120px, auth cards 400px, settings/profile forms 640px, all constrained by viewport padding.

| View | Mobile <640px | Tablet 640–1023px | Desktop ≥1024px |
| --- | --- | --- | --- |
| Header / navigation | App name + hamburger. Full-height menu sheet contains navigation, email, theme and Sign out | Mobile pattern, or inline navigation only if it fits on one line | Inline navigation; email and Sign out on the right |
| Add todo | Title + Add. More options expands dates, effort, description and tags. 56px floating + at bottom-right focuses title | Title + dates in one row; other fields collapsed | Title + dates + effort in one row; description/tags under More options |
| Toolbar | Full-width search; Filters and Sort icon buttons open bottom sheets | One row | One row |
| Todo row | First row: checkbox and wrapping title. Second row: priority, due chip, tags and subtask count. Move/Delete in ⋯ menu; swipe actions optional | Single row; actions in ⋯ menu | Single row; actions appear on hover or focus |
| Todo drawer | Full-screen sheet; sticky header with Back, title and saving state | 480px right drawer with backdrop | 480px right drawer with backdrop |
| Board | One column at a time; stage tabs with counts; horizontal snap scrolling | Columns at least 280px wide; internal scroll and visible scrollbar | All columns visible, equal widths |
| Timeline | Agenda grouped by week by default. Timeline toggle opens grid with sticky 120px name column | Grid with sticky 180px name column | Grid with sticky 220px name column |
| Progress | Two KPI cards per row; full-width seven-day chart | Three–four KPI cards per row; 14 days | Four–seven KPI cards per row; 14 days |
| Dialogs / menus | Bottom sheets | Centered dialogs; anchored popovers | Same as tablet |

### Global responsive rules

- On coarse pointers, use at least 44×44px hit areas. On fine pointers, use at least 24×24px hit areas. Checkbox visual size stays approximately 24px; larger hit areas must not consume the title’s layout width.
- The 44px touch target is a project requirement. WCAG 2.5.8 AA specifies 24×24px with exceptions, including spacing; the 44px threshold belongs to 2.5.5 AAA. Do not label a 20px-tall navigation link a confirmed AA failure from height alone. [Minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html), [enhanced](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html).
- Mobile inputs use at least 16px font size to avoid iOS focus zoom.
- Respect safe-area insets for floating controls and toasts.
- Long List titles wrap and never truncate mid-word. Board/Timeline may clamp to two lines; expose the full title in the drawer and in an accessible tooltip on hover/focus.
- Keep list creation secondary so returning users can reach existing tasks without passing a large creation form.

## 7. Forms and data safety

### Save and navigation behavior

- No user input may be discarded without warning.
- Drawer fields follow section 4. Esc/close flushes pending edits before closing. If saving fails, preserve the edit, keep the drawer open and show an inline error with Retry.
- Retain unsaved Add-todo drafts and unsent comments in session memory across app navigation; restore them when the user returns.
- Show a `beforeunload` warning only while a save is in flight.
- Check, priority, move and delete use optimistic UI. On server rejection, roll back the optimistic change and show an error toast; retain entered text for retry.

### Validation

- Validate on blur and submit, not on each keystroke before the first blur. After an error is shown, clear it as soon as the value becomes valid.
- Place errors under fields, linked by `aria-describedby`; set `aria-invalid` appropriately.
- On invalid submit, focus the first invalid field.
- Reserve error space and stabilize date-field widths to avoid layout shifts.
- Show counters from 80% of the limit. Enforce limits on the server and with `maxlength` where applicable.

| Field | Limit |
| --- | --- |
| Todo title | 200 characters |
| List name | 60 characters |
| Tag | 30 characters; maximum 10 tags per todo |
| Display name | 60 characters |
| Description | 2000 characters |
| Comment | 2000 characters |
| Effort | 0–999h, step 0.25; no negatives |

Preserve existing tag normalization: trim, case-insensitive deduplication and removal of empty values. Effort placeholder is “0”; units belong in the label.

## 8. View behavior and consistency

### Board

Cards contain priority, title, due chip, tags and subtask count. Move stage, edit dates/effort and Annotate remain available through the drawer or accessible action menu. Removing inline fields must not remove the keyboard alternative to drag and drop.

Remove duplicate List/Board navigation. Each column has a “+ Add” button that reveals or focuses its title input. The input has an accessible label without a long visible label causing column misalignment. Empty states focus this same input rather than adding a second form.

### Timeline

Show titles on bars in both themes. Edit dates through a drawer/popover. Preserve visible date range and scroll position when theme changes. Keep internal scrolling discoverable and the name column sticky. Provide the mobile agenda layout specified in section 6.

### Subtask completion

When a parent has open subtasks, show “1 subtask still open — mark all done?” or the plural equivalent. Confirming completes the parent and its remaining subtasks; cancelling preserves their states. This specific confirmation takes precedence over the general no-confirm rule for marking done. Undo must restore the prior parent and subtask states.

### Shared consistency rules

| Topic | Required behavior |
| --- | --- |
| Date field names | “Start date”, “Expected end”, “Actual end” across labels, sorting, Timeline and API documentation |
| Date display | Browser-locale short format, such as “20 Dec” or “Dec 20”; include year when needed. Activity uses relative time such as “2h ago”, with full localized timestamp in an accessible tooltip |
| Stages | Read names and order from the same workflow configuration in filters, Board, drawer and API |
| Capitalization | Sentence case for labels, buttons and headings |
| Units | “(h)” in labels, never units in placeholders |
| Progress | “Planned effort (h)” and “Done effort (h)” |
| Empty states | One per view, with one primary action focusing the existing input |
| Image upload | One Add image button and drop zone; native file input visually hidden while remaining operable through the button |
| Help | Match final navigation and behavior. Link Workflow instructions directly to Settings → Edit workflow stages |

## 9. Accessibility and polish

Preserve the existing skip link, per-item accessible names, filter-chip pressed states, dialog semantics, Escape behavior, focus return and polite live feedback. The CDP review confirmed Escape/focus return for the todo drawer and observed accessibility names and landmarks; other reported existing behavior remains subject to regression testing.

- Normal text: at least 4.5:1 in both themes. UI boundaries and icons needed to identify controls: at least 3:1 where the non-text contrast criterion applies. Recheck Timeline bars, Done titles and placeholders.
- Done styling uses checkmark/strikethrough and contrast-safe colors. Do not apply opacity to the entire row in a way that dims active text below threshold.
- Menus use `role="menu"` / `menuitem`, move focus into the menu on open, support arrow keys, Home/End and Esc, and return focus to their trigger.
- List and Board drag-and-drop have keyboard alternatives and announce results such as “Moved to In progress”.
- Every interactive element has a visible focus ring, 2px with offset; never remove it without a replacement.
- Honor `prefers-reduced-motion` for drawer, toast and tour animations.
- 404 title: “Page not found – qa-happy-2711”.
- Add SVG and 32px PNG favicons, an apple-touch-icon, theme-color values for light/dark and a meta description.
- Tour steps follow top-to-bottom order; popovers do not cover the described element; Esc skips the tour.
- P2 keyboard shortcuts: `n` new todo, `/` search, `?` shortcut help, Ctrl/Cmd+Z Undo. Single-character shortcuts must not fire while typing in editable fields and must be disableable or remappable for WCAG 2.1.4.

## 10. Implementation plan

Ship four independently releasable epics. Each epic must pass its acceptance checks at 390px and 1440px in light and dark themes, plus any additional sizes or states named below.

### Epic A — P0 fixes and data safety

**Scope:** issues 1–3; drawer auto-save and saved state; pending-save close behavior; optimistic UI with rollback; draft retention; mobile todo row layout. Include the minimal feedback needed for these behaviors, then complete the global toast system in Epic B.

- [ ] Edit title in drawer, press Esc, reload: change persists.
- [ ] Close while a save is pending: latest value is flushed before closing.
- [ ] Simulate failed save: edit remains, drawer stays open, error and Retry are available.
- [ ] Add-todo drafts and unsent comments survive app navigation within the session.
- [ ] Rejected optimistic changes roll back with error feedback.
- [ ] At 360px and 390px, ordinary test titles have room for at least 15 characters per line; genuinely shorter titles remain fully visible.
- [ ] At 320px, titles and controls remain accessible without overlap, disappearing text or horizontal page scroll.
- [ ] Sign out from List, Board, Timeline, Settings and 404 lands on `/login` with “Signed out”.

### Epic B — Feedback and due-state indicators

**Scope:** full toast system, Undo, removal of reversible-delete confirms, overdue/due-soon chips, Overdue filter/nav badge and cross-view due-state behavior.

- [ ] Verify every feedback-table row available at this stage; verify account/API rows when their flows ship.
- [ ] Undo restores exact prior state, including subtasks, tags, list and ordering where applicable.
- [ ] Toast timers, stacking, dismissal, focus behavior and keyboard reachability follow section 4.
- [ ] Ctrl/Cmd+Z invokes app Undo outside text editing and preserves native text Undo inside editors.
- [ ] Failed saves keep edits available for retry.
- [ ] Offline edits are retained and sync on reconnect; banner matches actual behavior.
- [ ] Expected end yesterday produces “Overdue · 1d” in List, Board, Timeline and drawer.
- [ ] Due today, due soon, upcoming, Done late and no-date cases follow the state table.
- [ ] State updates at local midnight and on window focus without reload.
- [ ] Overdue count, filter, Board border, Timeline extension and Progress link agree.

### Epic C — Auth and account

**Scope:** show password, forgot/reset password, change password, delete account, rate limit, session-expiry redirect, auth card width and the P2 auth-form improvements listed in section 3.

- [ ] Chrome and 1Password offer to save credentials on Signup and fill them on Login.
- [ ] Show/Hide password buttons expose the correct accessible names and pressed states.
- [ ] Reset works end to end; response never reveals account existence; token expires after 30 minutes and cannot be reused.
- [ ] Change password succeeds with a toast and invalidates other sessions.
- [ ] Delete account requires typed email and removes the specified owned data and credentials.
- [ ] Login rate limiting and remaining-time feedback match section 3.
- [ ] Mid-session 401 redirects to Login with expiry feedback and returns to the intended app path after login.
- [ ] Login and Signup cards remain centered and no wider than 400px.
- [ ] Preserve the existing auth behaviors listed in section 3.
- [ ] Verify account-related feedback rows from Epic B.

### Epic D — Responsive views, accessibility and polish

**Scope:** issues 5–16 not already delivered; compact Board, responsive Board/Timeline, header sheet, Share, menus, both-theme contrast, consistency rules, validation polish, Help, subtask completion, favicon/meta, tour and shortcuts. Issue 4 ships in Epic C.

- [ ] No horizontal page scroll on any route at 360, 390, 768, 1024 and 1440px; internal chart/board scrolling remains usable.
- [ ] Run 320px Reflow, 900px Board and 1054px desktop regressions.
- [ ] List titles wrap correctly; mobile quick add leaves existing tasks discoverable without a large expanded form.
- [ ] Board cards expose only summary content; edit and move actions remain keyboard-accessible.
- [ ] Toolbar stays on one line at tablet/desktop sizes; column add flows align.
- [ ] Timeline has readable bar titles, no inline date editors, a working mobile agenda and preserved theme-switch scroll position.
- [ ] Measured Done-title contrast is at least 4.5:1 in both themes; active content does not inherit harmful row opacity.
- [ ] Share opens without shifting the chip row; menus work with keyboard and touch.
- [ ] Error messages do not resize date fields; labels, counters and limits match sections 7–8.
- [ ] Open-subtask confirmation and Undo preserve the defined parent/subtask behavior.
- [ ] Help routes users to the correct Workflow screen.
- [ ] Terms, casing, units and localized dates match on every screen.
- [ ] axe DevTools reports zero serious/critical issues on List, Board, Timeline, Progress and Settings.
- [ ] Manually verify keyboard navigation, focus visibility/return, live announcements, contrast and reduced motion; do not rely only on axe results.

## 11. Preserved behavior and review limits

The additional CDP review observed functioning mobile navigation, theme switching, drawer Escape handling and focus return. It recorded no JavaScript console/page errors during the inspected interactions. These observations do not establish correctness of mutations or other untested flows.

The original QA spec reports existing auth semantics, tag normalization, effort validation and several accessibility behaviors as correct. Preserve them and run regression checks while changing surrounding UI.

## 12. References

### QA evidence

- [Additional Chrome/CDP review](report.md)
- [Mobile List at 390px](screenshots/mobile-list-retry.png)
- [Mobile List at 320px](screenshots/list-320.png)
- [Tablet List](screenshots/list-tablet.png)
- [Light-theme List](screenshots/list-light.png)
- [Dark-theme List](screenshots/dark-list.png)
- [Timeline desktop, plain screenshot](screenshots/timeline-retry.png)
- [Mobile Timeline](screenshots/mobile-timeline.png)
- [Board](screenshots/board.png)
- [Help](screenshots/help.png)
- [Settings](screenshots/settings.png)

### Standards and usability guidance

- [WCAG 2.2 quick reference](https://www.w3.org/WAI/WCAG22/quickref/)
- [WCAG 1.4.3 — Contrast Minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- [WCAG 1.4.10 — Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html)
- [WCAG 2.5.8 — Target Size Minimum, AA](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- [WCAG 2.5.5 — Target Size Enhanced, AAA](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)
- [NN/g — 10 Usability Heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/)

### Form-design references supplied with the QA spec

- [web.dev — Sign-in form best practices](https://web.dev/articles/sign-in-form-best-practices)
- [web.dev — Sign-up form best practices](https://web.dev/articles/sign-up-form-best-practices)
- [Baymard — Show password feature](https://baymard.com/guidelines/665-show-password-feature)
- [UX Movement — Why the confirm password field must die](https://uxmovement.com/forms/why-the-confirm-password-field-must-die/)
- [NN/g — Web form design](https://nngroup.com/articles/web-form-design/)
- [Userfocus — Forms usability checklist](https://userfocus.co.uk/resources/formschecklist.html)
