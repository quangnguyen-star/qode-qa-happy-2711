import { useEffect, useState, type RefObject } from "react";
import { Link } from "wouter";
import { Icon, type IconName } from "@/components/ui/icon";
import type { ProfileUser } from "@/lib/api";
import "./rail.css";

export type DrawerTab = "notes" | "appearance";

export interface RailItem {
  href: string;
  label: string;
  icon: IconName;
  /** Overdue todos, shown as a badge and read out in the accessible name. */
  overdue?: number;
}

export interface RailProps {
  /** The Primary nav. Board and Timeline are tabs of the view switcher and Profile is the avatar, so none is here. */
  items: readonly RailItem[];
  location: string;
  isActive: (href: string, location: string) => boolean;
  user: Pick<ProfileUser, "displayName" | "email">;
  unread: number;
  /** Which tab of the right column is open, if any: the Appearance and bell buttons report it. */
  drawerTab: DrawerTab | null;
  onBell: () => void;
  onAppearance: () => void;
  bellRef: RefObject<HTMLButtonElement | null>;
  menuOpen: boolean;
  onMenu: () => void;
  onSignOut: () => void;
  signingOut: boolean;
}

const CLOCK_TICK_MS = 30_000;
const APP_NAME = "qa-happy-2711";

function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function Rail(p: RailProps) {
  const now = useNow();
  const hours = pad(now.getHours());
  const minutes = pad(now.getMinutes());
  const name = (p.user.displayName || p.user.email).trim();
  const profileCurrent = p.isActive("/profile", p.location);

  return (
    <aside className="rail" aria-label="Rail" data-testid="rail">
      <Link href="/" className="rail-home" aria-label={`${APP_NAME} home`} title="Home">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" data-testid="rail-mark">
          <path d="M20.5 9.2A9 9 0 1 1 14.8 3.4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M7.6 12.2l3.1 3.1 6.6-7" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="18.6" cy="4.9" r="2" fill="currentColor" />
        </svg>
      </Link>
      <button
        type="button"
        className="rail-ctl rail-menu-toggle"
        aria-label={p.menuOpen ? "Close menu" : "Open menu"}
        aria-expanded={p.menuOpen}
        aria-controls="primary-nav"
        data-testid="menu-toggle"
        onClick={p.onMenu}
      >
        <Icon name={p.menuOpen ? "close" : "menu"} size={20} />
      </button>
      <nav id="primary-nav" aria-label="Primary" data-tour="view-switcher" data-open={p.menuOpen} className="rail-pill">
        {p.items.map((item) => {
          const active = p.isActive(item.href, p.location);
          const overdue = item.overdue ?? 0;
          return (
            <Link
              key={item.label}
              href={item.href}
              title={item.label}
              className="rail-pill-btn"
              aria-current={active ? "page" : undefined}
              aria-label={overdue > 0 ? `${item.label}, ${overdue} overdue` : item.label}
            >
              <Icon name={item.icon} size={20} filled={active} />
              {overdue > 0 && (
                <span className="rail-overdue" aria-hidden="true">
                  {overdue}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="rail-vt">
        <span className="rail-label" aria-hidden="true">
          {APP_NAME}
        </span>
      </div>
      <div className="rail-clock" role="img" aria-label={`${hours}:${minutes}`} data-testid="rail-clock">
        <span>{hours}</span>
        <span className="rail-clock-min">{minutes}</span>
      </div>
      <button
        type="button"
        className="rail-ctl"
        title="Appearance"
        aria-label="Appearance"
        aria-expanded={p.drawerTab === "appearance"}
        aria-controls="shell-drawer"
        data-testid="appearance-toggle"
        onClick={p.onAppearance}
      >
        <Icon name="palette" size={20} />
      </button>
      <button
        ref={p.bellRef}
        type="button"
        className="rail-ctl"
        title="Notifications"
        aria-label={p.unread > 0 ? `Notifications, ${p.unread} unread` : "Notifications"}
        aria-expanded={p.drawerTab === "notes"}
        aria-controls="shell-drawer"
        data-testid="bell"
        onClick={p.onBell}
      >
        <Icon name="notifications" size={20} />
        {p.unread > 0 && <span className="rail-unread" data-testid="bell-dot" aria-hidden="true" />}
      </button>
      <Link
        href="/profile"
        className="rail-avatar"
        title="Profile"
        aria-label={name ? `Profile, ${name}` : "Profile"}
        aria-current={profileCurrent ? "page" : undefined}
      >
        {name.charAt(0).toUpperCase() || "?"}
      </Link>
      <button type="button" className="rail-ctl" title="Sign out" aria-label="Sign out" data-testid="logout" disabled={p.signingOut} onClick={p.onSignOut}>
        <Icon name="logout" size={20} />
      </button>
    </aside>
  );
}
