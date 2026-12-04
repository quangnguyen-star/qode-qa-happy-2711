import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { LockDock } from "./LockDock";
import { ShowcaseLayers, useSignedOutLook } from "./ThemeShowcase";
import "./shell.css";
import "./rail.css";
import "./auth.css";

/**
 * The signed-out views in the workspace's own frame (Main.dc.html 445-473, 968-1014): a rail with only the logo, and the
 * wallpaper screen. Signed out, the screen is a lock screen: a large clock and the date, the sign-in card under them,
 * and a dock at the bottom to pick the look, while the screen tours the themes (ThemeShowcase). While the session check
 * is pending or failed, the rail keeps its small clock and the screen holds a status card. A cached custom wallpaper is
 * account data and is not requested here (auth.css); the workspace restores it once /api/me confirms the session.
 */
export type AuthShellProps =
  /** The session check is pending. */
  | { state: "opening" }
  /** /api/me failed for a reason other than 401, so nothing says the user is signed out. */
  | { state: "connection"; onRetry: () => void; retrying?: boolean }
  /** Signed out: the card holds the form, which is `children`. */
  | { state?: "form"; children: ReactNode };

export const APP_NAME = "qa-happy-2711";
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

const pad = (n: number) => String(n).padStart(2, "0");

/** The app's mark (Main.dc.html 405): a ring with a tick and a dot. */
export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <path d="M20.5 9.2A9 9 0 1 1 14.8 3.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M7.6 12.2l3.1 3.1 6.6-7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="18.6" cy="4.9" r="2" fill="currentColor" />
    </svg>
  );
}

/** The rail with nobody signed in: the logo, the vertical name and, unless the lock screen shows its own, the clock. */
function SignedOutRail({ clock }: { clock: boolean }) {
  return (
    <aside className="rail auth-rail" aria-label="Rail" data-testid="auth-rail">
      <span className="rail-home auth-logo" aria-hidden="true">
        <LogoMark />
      </span>
      <div className="rail-vt">
        <span className="rail-label" aria-hidden="true">
          {APP_NAME}
        </span>
      </div>
      {clock && <RailClock />}
    </aside>
  );
}

function RailClock() {
  const now = useMinute();
  const hours = pad(now.getHours());
  const minutes = pad(now.getMinutes());
  return (
    <div className="rail-clock" role="img" aria-label={`${hours}:${minutes}`} data-testid="auth-clock">
      <span>{hours}</span>
      <span className="rail-clock-min">{minutes}</span>
    </div>
  );
}

/** The lock screen's clock and date ("Thursday, December 4"), outside every live region. */
function LockClock() {
  const now = useMinute();
  const hours = pad(now.getHours());
  const minutes = pad(now.getMinutes());
  const date = now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  return (
    <>
      <div className="lk-time" role="img" aria-label={`${hours}:${minutes}`} data-testid="auth-clock">
        <span aria-hidden="true">{hours}</span>
        <span className="lk-colon" aria-hidden="true">
          :
        </span>
        <span className="lk-mm" aria-hidden="true">
          {minutes}
        </span>
      </div>
      <p className="lk-date" data-testid="lock-date">
        {date}
      </p>
    </>
  );
}

function Brand() {
  return (
    <div className="auth-brand">
      <span className="auth-mark" aria-hidden="true">
        <LogoMark />
      </span>
      <span>{APP_NAME}</span>
    </div>
  );
}

/** Signed out: the theme tour behind, then the lock screen: clock, date, the card under the app's mark, the dock. */
function SignedOutStage({ children }: { children: ReactNode }) {
  const { look, touring, tour, canTour, pick, stop, resume } = useSignedOutLook();
  return (
    <>
      {touring && <ShowcaseLayers tour={tour} />}
      <main id="main" tabIndex={-1} className="main auth-main lock focus:outline-none">
        <LockClock />
        <div className="lk-card" data-testid="auth-form-region">
          <span className="lk-avatar" aria-hidden="true">
            <LogoMark size={30} />
          </span>
          {children}
        </div>
        <LockDock look={look} touring={touring} canTour={canTour} onPick={pick} onStop={stop} onResume={resume} />
      </main>
    </>
  );
}

export function AuthShell(props: AuthShellProps) {
  const state = props.state ?? "form";
  return (
    <div className="desk auth-desk" data-testid="auth-shell" data-state={state}>
      <SignedOutRail clock={state !== "form"} />
      <div className="screen auth-screen" data-testid="auth-backdrop">
        {props.state === "opening" ? (
          <main id="main" tabIndex={-1} className="main auth-main focus:outline-none">
            <div className="auth-wrap">
              <p role="status" aria-live="polite" className="auth-status" data-testid="auth-opening">
                Opening workspace…
              </p>
            </div>
          </main>
        ) : props.state === "connection" ? (
          <main id="main" tabIndex={-1} className="main auth-main focus:outline-none">
            <div className="auth-wrap">
              <div className="auth-card auth-notice" aria-busy={props.retrying ? true : undefined} data-testid="auth-connection">
                <Brand />
                <div role="alert" className="auth-notice-text">
                  <h1 className="h h1">Could not reach the server</h1>
                  <p>We could not check your session because the connection failed. Check your connection and try again.</p>
                </div>
                <Button type="button" onClick={props.onRetry} disabled={props.retrying} data-testid="auth-retry">
                  Retry
                </Button>
              </div>
            </div>
          </main>
        ) : (
          <SignedOutStage>{props.children}</SignedOutStage>
        )}
      </div>
    </div>
  );
}
