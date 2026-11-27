# Design guidelines

Source of truth for the web app's look and behaviour. Tokens live in `apps/web/src/index.css`; shared components in `apps/web/src/components/ui/` and `apps/web/src/components/AppShell.tsx`.

## Colour tokens

Defined as `oklch` variables on `:root` (light) and `.dark` (dark). Use them as `var(--color-<name>)` or the Tailwind utilities; never a literal colour.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| background / foreground | white / oklch(0.145 0 0) | oklch(0.145 0 0) / oklch(0.985 0 0) | page and body text |
| card / card-foreground | white / oklch(0.145 0 0) | oklch(0.205 0 0) / oklch(0.985 0 0) | surfaces |
| primary / primary-foreground | oklch(0.205 0 0) / oklch(0.985 0 0) | inverted | primary button |
| secondary, muted | oklch(0.97 0 0) | oklch(0.269 0 0) | quiet fills |
| muted-foreground | oklch(0.45 0 0) | oklch(0.75 0 0) | secondary text |
| destructive / destructive-foreground | oklch(0.5 0.22 27) / oklch(0.985 0 0) | oklch(0.68 0.2 22) / oklch(0.145 0 0) | danger |
| success, warning, info | oklch(0.45 0.12 150), oklch(0.47 0.11 70), oklch(0.47 0.16 255) | oklch(0.75 0.15 150), oklch(0.8 0.14 80), oklch(0.74 0.13 250) | status text and borders |
| input | oklch(0.62 0 0) | oklch(0.55 0 0) | control borders (UI, 3:1) |
| ring | oklch(0.55 0.2 260) | oklch(0.68 0.16 260) | focus ring |
| border | oklch(0.922 0 0) | oklch(1 0 0 / 10%) | decorative dividers only |

### Contrast (WCAG 2.x, computed from the oklch values converted to sRGB)

Targets: text 4.5:1, UI components and focus rings 3:1.

Light theme

| Pair | Colours | Ratio | Target | Result |
| --- | --- | --- | --- | --- |
| foreground on background | #0a0a0a on #ffffff | 19.79:1 | 4.5:1 | pass |
| card-foreground on card | #0a0a0a on #ffffff | 19.79:1 | 4.5:1 | pass |
| muted-foreground on background | #555555 on #ffffff | 7.44:1 | 4.5:1 | pass |
| muted-foreground on muted | #555555 on #f5f5f5 | 6.82:1 | 4.5:1 | pass |
| primary-foreground on primary | #fafafa on #171717 | 17.16:1 | 4.5:1 | pass |
| destructive on background | #c20000 on #ffffff | 6.39:1 | 4.5:1 | pass |
| destructive-foreground on destructive | #fafafa on #c20000 | 6.12:1 | 4.5:1 | pass |
| success on background | #09672e on #ffffff | 7.04:1 | 4.5:1 | pass |
| warning on background | #814d00 on #ffffff | 6.99:1 | 4.5:1 | pass |
| info on background | #0058b1 on #ffffff | 6.91:1 | 4.5:1 | pass |
| ring on background | #1c69e3 on #ffffff | 5.02:1 | 3:1 | pass |
| input border on background | #868686 on #ffffff | 3.64:1 | 3:1 | pass |

Dark theme

| Pair | Colours | Ratio | Target | Result |
| --- | --- | --- | --- | --- |
| foreground on background | #fafafa on #0a0a0a | 18.96:1 | 4.5:1 | pass |
| card-foreground on card | #fafafa on #171717 | 17.16:1 | 4.5:1 | pass |
| muted-foreground on background | #aeaeae on #0a0a0a | 8.90:1 | 4.5:1 | pass |
| muted-foreground on muted | #aeaeae on #262626 | 6.79:1 | 4.5:1 | pass |
| primary-foreground on primary | #171717 on #fafafa | 17.16:1 | 4.5:1 | pass |
| destructive on background | #fb575d on #0a0a0a | 6.26:1 | 4.5:1 | pass |
| destructive-foreground on destructive | #0a0a0a on #fb575d | 6.26:1 | 4.5:1 | pass |
| success on background | #5dc879 on #0a0a0a | 9.43:1 | 4.5:1 | pass |
| warning on background | #edb345 on #0a0a0a | 10.45:1 | 4.5:1 | pass |
| info on background | #67b0f9 on #0a0a0a | 8.63:1 | 4.5:1 | pass |
| ring on background | #5b96fa on #0a0a0a | 6.78:1 | 3:1 | pass |
| input border on background | #717171 on #0a0a0a | 4.08:1 | 3:1 | pass |

Re-run the calculation whenever a token changes. Never convey meaning by colour alone: pair it with text or an icon.

## Type scale

`--text-xs` 0.75rem, `--text-sm` 0.875rem (body in dense UI), `--text-base` 1rem, `--text-lg` 1.125rem, `--text-xl` 1.25rem, `--text-2xl` 1.5rem (page `h1`). One `h1` per page; headings do not skip levels.

## Spacing, radius, shadow

- Space scale: `--space-1` 4px, `-2` 8px, `-3` 12px, `-4` 16px, `-6` 24px, `-8` 32px. Prefer Tailwind's matching steps.
- Radius: `--radius` 0.625rem; `rounded-sm`, `rounded-md` (controls), `rounded-lg` (cards).
- Shadow: `shadow-sm` for controls, `shadow-md` for floating layers such as toasts.

## Buttons

`Button` variants: `primary` (one per view), `secondary`, `danger` (destructive, only after a confirmation), `ghost` (low emphasis). `default`, `outline` and `destructive` remain as aliases. Every button has a visible focus ring and a minimum height of 44 px on touch (`pointer-coarse`). Icon-only buttons need an `aria-label`.

## Form fields

Use `Field({ id, label, error?, hint?, children })`. The label is always visible (a placeholder is not a label). The control gets `id`, `aria-describedby` (hint and error) and `aria-invalid`. Error text sits directly under the control.

## States

- **Empty**: `EmptyState({ title, body, action? })`. Say what is missing and what the user can do; at most one primary button.
- **Loading**: `Skeleton` / `ListSkeleton` shaped like the final content. Never a bare "Loading...".
- **Errors**: `ErrorNotice({ title?, message, retry? })`, `role="alert"`, next to the thing that failed. Say what happened and what to do next. No raw codes or stack text.
- **Confirmations**: one inline `ConfirmInline` (focus moves to the confirm button, Esc cancels, focus returns afterwards). After confirming, the item is hidden and an Undo toast shows for 5 s via `useUndoableDelete`; the API delete fires when the 5 s expire, on `pagehide`/`beforeunload`, or when the user navigates away. Undo cancels the call and restores the item. A failed delete restores the item and says so.
- **Toasts**: `useToast().show({ message, tone, action? })`, tones `success`, `error`, `info`. Rendered in one `aria-live="polite"` region, auto-dismissed after 5 s. Never the only place an error is reported for a form.

## Shell, skip link, focus

- `AppShell` wraps every page: brand link, primary nav (List, Board, Timeline, Progress, Shared with me, Profile, Settings) with `aria-current="page"` on the current page, breadcrumb, theme toggle and sign out. The document title follows the page.
- A skip link ("Skip to main content") is the first focusable element and targets `<main id="main">`.
- Below 768 px the nav collapses behind a 44 px menu button (`aria-expanded`, `aria-controls`); no horizontal scroll at 375 px.
- Focus ring: global `:focus-visible` 2 px outline in `--ring` with 2 px offset. Never remove it without an equivalent.
