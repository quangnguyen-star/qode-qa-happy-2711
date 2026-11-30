import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import "./auth.css";

/**
 * The signed-out views on the workspace's own look: the wallpaper under a theme-aware scrim, and one of three things on
 * it. It paints with the look theme-boot.js put on <html> before first paint, so it never forces a look of its own.
 * A cached custom wallpaper is account data and is not requested here (auth.css); the workspace restores it once
 * /api/me confirms the session.
 */
export type AuthShellProps =
  /** The session check is pending. */
  | { state: "opening" }
  /** /api/me failed for a reason other than 401, so nothing says the user is signed out. */
  | { state: "connection"; onRetry: () => void; retrying?: boolean }
  /** Signed out: a clock and date above the form, which is `children`. */
  | { state?: "form"; children: ReactNode };

const MINUTE_MS = 60_000;

/** The current time, refreshed on each minute boundary; the clock does not show seconds. */
function useMinute(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const arm = () => {
      id = setTimeout(() => {
        setNow(new Date());
        arm();
      }, MINUTE_MS - (Date.now() % MINUTE_MS));
    };
    arm();
    return () => clearTimeout(id);
  }, []);
  return now;
}

/** Atmosphere, not a control or a status: it is in no live region, so a minute change is never announced. */
function AuthClock() {
  const now = useMinute();
  const iso = now.toISOString();
  return (
    <div className="auth-clock" data-testid="auth-clock">
      <time className="auth-time" dateTime={iso}>
        {now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
      </time>
      <time className="auth-date" dateTime={iso}>
        {now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
      </time>
    </div>
  );
}

export function AuthShell(props: AuthShellProps) {
  const state = props.state ?? "form";
  return (
    <div className="auth-shell" data-testid="auth-shell" data-state={state}>
      <div className="auth-backdrop" data-testid="auth-backdrop" aria-hidden="true" />
      <div className="auth-stage">
        {props.state === "opening" ? (
          <main id="main" tabIndex={-1} className="auth-opening focus:outline-none">
            <p role="status" aria-live="polite" className="auth-status" data-testid="auth-opening">
              Opening workspace…
            </p>
          </main>
        ) : props.state === "connection" ? (
          <main
            id="main"
            tabIndex={-1}
            className="card auth-surface auth-notice focus:outline-none"
            aria-busy={props.retrying ? true : undefined}
            data-testid="auth-connection"
          >
            <div role="alert" className="auth-notice-text">
              <h1>Could not reach the server</h1>
              <p>We could not check your session because the connection failed. Check your connection and try again.</p>
            </div>
            <Button type="button" onClick={props.onRetry} disabled={props.retrying} data-testid="auth-retry">
              Retry
            </Button>
          </main>
        ) : (
          <>
            <AuthClock />
            <main id="main" tabIndex={-1} className="card auth-surface focus:outline-none" data-testid="auth-form-region">
              {props.children}
            </main>
          </>
        )}
      </div>
    </div>
  );
}
