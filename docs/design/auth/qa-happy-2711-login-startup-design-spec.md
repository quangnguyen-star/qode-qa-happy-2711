# qa-happy-2711 — Login and Startup Experience

**Date:** November 30, 2026  
**Owner:** Quang Nguyen  
**Status:** Draft for implementation  
**Design direction:** Caelestia-inspired shell  
**Companion:** [Shell visual design spec](qa-happy-2711-celestia-shell-visual-design-spec.md)

## 1. Goal

Make entering the todo app feel continuous with its customizable desktop-shell workspace. The login screen should share the wallpaper, tonal colors, typography and restrained motion of the app rather than introduce an unrelated SaaS login card.

This is an app sign-in experience inspired by a desktop lock screen. Keep email/password terminology and real authentication behavior. Do not simulate Linux authentication, OS boot progress or a device-unlock security model.

This draft proposes a direction; it is not a pixel-exact reproduction of a particular Caelestia version.

## 2. Scope and precedence

Adjust Login, Signup, session restoration, session-expiry presentation and the transition into the workspace. Reuse the existing authentication routes and backend behavior.

The [consolidated UI/UX spec](qa-happy-2711-ui-ux-improvement-spec.md) continues to govern password reset, rate limiting, session invalidation, validation, generic errors and other account requirements. This document changes presentation and interaction composition, not their security contracts.

Out of scope: biometric login, multiple local OS accounts, a new account-selection service, fake lock/unlock controls, new identity providers, authentication backend rewrites and forced splash screens. Do not add any of these just to resemble a desktop shell.

## 3. Visual composition

Use a full-viewport wallpaper with a theme-aware scrim. Place a quiet clock/date above a compact sign-in region. Keep the region in the central portion of the screen, positioned slightly below center on larger displays. Constrain it to approximately 360–400px wide.

```text
                 09:41
             Monday, 30 November

                   [Q]
           Sign in to your workspace

             Email
             [you@example.com       ]

             Password
             [••••••••          eye]
                      Forgot password?

             [       Sign in       ]

             New here? Create account
```

The clock/date is atmospheric context, not the primary action. Use moderate sizing that leaves the complete form visible on a typical laptop. App identity, field labels and the sign-in action must remain clear.

### Surface treatment

- Reuse the shell's existing theme tokens and wallpaper treatment; do not introduce a separate auth palette.
- Prefer a single quiet tonal surface or a localized scrim behind the form. Do not stack an avatar card, form card and button card.
- A form without an enclosing panel is acceptable only when text and controls stay readable against every supported wallpaper. Otherwise use one stable reading surface.
- Light mode uses the theme's light surface and dark text; it must not inherit a dark overlay treatment that makes the form muddy.
- Match field, button, focus-ring and corner-radius styling to the workspace.
- No gradient headline, feature badges, productivity slogans, testimonials, feature grid or decorative icon rows.
- Avoid power, fingerprint, face-scan and shield icons that imply unavailable device capabilities.

## 4. Wallpaper and theme continuity

Use an existing locally retained appearance preference when available; otherwise use the app's default theme and wallpaper. Do not fetch private account data before authentication to decorate the screen.

The wallpaper and selected appearance should carry into the workspace without a white flash, abrupt palette reset or a second visual identity. Resolve stored appearance early enough to avoid rendering a visibly incorrect theme first.

A returning session may use a small local wallpaper preview or cached appearance state, but access to the actual account still requires valid authentication. Never treat a retained theme or display name as proof that the user is signed in.

If an image is unavailable, immediately use a theme-colored fallback. Authentication must work without wallpaper assets. Keep photos subordinate to the form with sufficient scrim or an opaque surface; test bright, dark and high-detail backgrounds.

Do not add a full customizer to the sign-in screen in this change. Theme customization remains in the existing app controls. If an auth theme toggle already exists, keep it in a quiet utility position and synchronize it with the existing appearance state.

## 5. Login behavior

### Default state

Show Email and Password together with persistent visible labels. Do not require clicking a clock or swiping a lock screen to reveal the form. Do not introduce a username-only step.

Keep the normal signed-out screen generic. Do not show another user's name, avatar, email or task information from a previous session. The small Q/app mark supplies identity without implying an authenticated account.

Use native email/password inputs, meaningful `name` attributes and `autocomplete="username"` or the existing compatible email autocomplete, plus `autocomplete="current-password"` for Login. Preserve password-manager integration and paste support. Enter submits.

### Password visibility

Provide an eye button inside the password field. Toggle accessible name between Show password and Hide password, with the visibility state represented consistently. The button must not submit the form or clear the value. Keep the existing current/new-password autocomplete behavior on related account screens.

### Feedback

- Pending: disable duplicate submission; show a small spinner and “Signing in…”. Keep form dimensions stable.
- Invalid credentials: use the existing generic login error near the form. Preserve email; follow the existing password-retention policy. Do not reveal which credential was wrong.
- Network failure: explain that the connection failed and offer Retry. Do not replace it with an incorrect-password message.
- Validation: errors sit under fields; submit focuses the first invalid field.
- Forgot password: visible text link near the password field, using the existing reset flow when available. Do not render a dead link as if the flow works.
- Signup: quiet Create account link under the main action; no competing second primary button.

## 6. Signup and related auth screens

Reuse the same backdrop, form width, labels, controls and typography. Replace the heading and fields appropriate to the route; do not invent another layout for Signup or password reset.

Use email and new password with the visibility control. Keep the existing minimum-length hint. Do not introduce a confirm-password field where the companion spec calls for visibility instead.

Keep password reset instructions and token errors within this same auth presentation. Existing backend behavior determines whether a reset is successful, expired or invalid.

## 7. Startup and session transitions

| Situation | Required presentation |
| --- | --- |
| Fresh visit, no session | Show the complete login form immediately after local appearance resolves |
| Valid session | Restore the workspace directly; do not flash Login first |
| Session status pending | Show the stable themed backdrop with a quiet “Opening workspace…” status only while an actual check is pending |
| Successful login | Move into the requested workspace route, preserving wallpaper and palette |
| Expired session | Show the themed login form with “Session expired. Sign in again.”; retain the intended internal destination |
| Explicit sign out | Navigate to the themed login screen with the existing Signed out feedback; remove account/task content from view |
| Session-check network failure | Show a retryable connection state; do not assert that the user is signed out solely because the network failed |

Never add a fixed timer or fake percentage to make startup look cinematic. If the workspace is ready, show it. Never animate a door-unlock sequence before the server confirms authentication.

### Motion

Use a short opacity transition or a subtle surface transition, approximately 150–200ms, when authentication completes. Avoid large zooms, wallpaper parallax or chained animations. Keep input feedback immediate.

With reduced motion enabled, use an immediate transition or a simple minimal fade. Do not delay focus or route activation for animation. On arrival, place focus meaningfully in the workspace, following the app's existing navigation accessibility behavior.

## 8. Responsive and accessible behavior

- Full-height layout uses dynamic viewport sizing. Respect safe-area insets.
- At 360/390px, use 20px side padding and a form that fits within the available width.
- Reduce or hide the atmospheric clock/date when vertical space is limited. Keep email, password and Sign in as the priority.
- When the software keyboard opens, the focused field, its error and the submit action remain reachable by scrolling. Do not lock the body to an unscrollable height.
- Input text is at least 16px on mobile. Touch targets are at least 44×44px.
- Text contrast is at least 4.5:1 for normal text; relevant control boundaries and indicators meet the applicable 3:1 requirement.
- Keyboard order follows the visual order. Show focus rings; do not create an artificial focus trap on the login page.
- Announce submission status and errors accessibly without repeatedly announcing the clock.
- Clock/date uses the browser locale and remains excluded from live announcements.
- Use autofocus on desktop only when it will not interrupt an existing interaction; avoid automatically opening the mobile keyboard.
- Password managers must be able to fill and submit the genuine form. Visual styling must not replace fields with imitation controls.

## 9. Implementation order

1. Reuse the existing appearance bootstrap, wallpaper fallback and surface tokens on auth routes.
2. Replace the current Login/Signup composition with the shared compact form.
3. Normalize pending, validation, connection and session-expiry states.
4. Add the confirmed-auth transition into the shell; preserve immediate startup for valid sessions.
5. Verify themes, keyboard/mobile behavior and existing authentication flows.

Keep this change scoped to auth presentation and startup continuity. New backend requirements from the larger account spec should remain separate work unless already implemented.

## 10. Acceptance checks

### Visual continuity

- [ ] Login, Signup and workspace share theme tokens, typography and wallpaper treatment.
- [ ] No white flash or wrong-theme frame appears on startup or successful login.
- [ ] The auth form is no wider than 400px and does not stretch across the page.
- [ ] Wallpaper remains visible but never reduces form readability.
- [ ] No marketing hero, decorative badge grid or unrelated SaaS card treatment appears.
- [ ] A signed-out screen exposes no prior user's account identity or todo data.

### Interaction and startup

- [ ] Login is immediately actionable without a reveal gesture or extra click.
- [ ] Enter, paste, password-manager fill and Show/Hide password work.
- [ ] Pending submission prevents duplicates without shifting the layout.
- [ ] Invalid credentials and network failure display distinct, appropriate messages.
- [ ] Valid sessions restore the workspace without a Login flash.
- [ ] Expired sessions retain the intended internal destination through reauthentication.
- [ ] Successful authentication, rather than a timer, triggers the workspace transition.
- [ ] Explicit sign out returns to the themed login screen without leaving task content visible.

### Theme, responsive and accessibility verification

- [ ] Review Dusk dark, Neon dark and a light preset such as Mist or Blush.
- [ ] Review Solid, Glass and Material; if Terminal is supported on auth routes, verify its declared mode constraints explicitly.
- [ ] Test at 360, 390, 768 and 1440px, plus a short-height laptop and an open mobile keyboard.
- [ ] Text, fields and focus indicators remain readable on bright/high-detail wallpapers and when the wallpaper fails to load.
- [ ] Keyboard-only navigation and reduced-motion behavior pass.
- [ ] Status/error announcements are meaningful and the clock does not cause recurring announcements.

## 11. Review evidence required

Provide screenshots of Login in dark and light, Signup, a validation error, a pending request and the destination workspace. Include one narrow-viewport capture with the software keyboard where a real device or suitable emulator is available.

Report separately what was visually inspected and what was functionally tested. A desktop resize alone does not verify mobile keyboard behavior, and a prototype animation does not verify real authentication.
