import { CalendarRange, CircleHelp, Menu, Settings, Share2, User, X, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import { Link } from "wouter";
import "./rail.css";

export interface RailItem {
  href: string;
  label: string;
}

/** The first PILL_SIZE items are the view pill; the rest are the secondary links under the dots. */
const PILL_SIZE = 4;
const DOT_COUNT = 3;
const CLOCK_TICK_MS = 30_000;

const ViewIcon = ({ children }: { children: ReactNode }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const LIST_ICON = (
  <ViewIcon>
    <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
  </ViewIcon>
);

const PILL_ICONS: Record<string, ReactNode> = {
  "/": LIST_ICON,
  "/board": (
    <ViewIcon>
      <rect x="3" y="4" width="5" height="16" rx="1.5" />
      <rect x="10" y="4" width="5" height="11" rx="1.5" />
      <rect x="17" y="4" width="4" height="7" rx="1.5" />
    </ViewIcon>
  ),
  "/timeline": (
    <ViewIcon>
      <path d="M4 6h9M8 12h12M4 18h7" />
    </ViewIcon>
  ),
  "/progress": (
    <ViewIcon>
      <path d="M5 20V12M12 20V5M19 20v-6" />
    </ViewIcon>
  ),
};

const SECONDARY_ICONS: Record<string, LucideIcon> = {
  "/shared": Share2,
  "/profile": User,
  "/settings": Settings,
  "/help": CircleHelp,
};

export interface RailProps {
  items: readonly RailItem[];
  location: string;
  isActive: (href: string, location: string) => boolean;
  title: string;
  overdueCount: number;
  signedIn: boolean;
  unread: number;
  drawerOpen: boolean;
  onBell: () => void;
  bellRef: RefObject<HTMLButtonElement | null>;
  menuOpen: boolean;
  onMenu: () => void;
  onSignOut: () => void;
  signingOut: boolean;
}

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
  if (!p.signedIn) return null;

  const pillItems = p.items.slice(0, PILL_SIZE);
  const secondaryItems = p.items.slice(PILL_SIZE);
  const onView = pillItems.some((item) => p.isActive(item.href, p.location));
  const hours = pad(now.getHours());
  const minutes = pad(now.getMinutes());
  const weekday = now.toLocaleDateString([], { weekday: "long" });

  return (
    <aside className="rail frame" data-testid="rail">
      <Link href="/" className="rail-home" aria-label="qa-happy-2711 home">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z" />
        </svg>
      </Link>
      <button
        type="button"
        className="rail-ctl rail-menu-toggle"
        aria-label={p.menuOpen ? "Close menu" : "Open menu"}
        aria-expanded={p.menuOpen}
        aria-controls="rail-more"
        data-testid="menu-toggle"
        onClick={p.onMenu}
      >
        {p.menuOpen ? <X size={17} strokeWidth={2.2} aria-hidden="true" /> : <Menu size={17} strokeWidth={2.2} aria-hidden="true" />}
      </button>
      <nav id="primary-nav" aria-label="Primary" data-tour="view-switcher" data-testid="view-switcher" className="rail-views">
        <div className="rail-pill">
          {pillItems.map((item) => {
            const active = p.isActive(item.href, p.location);
            const overdue = item.href === "/" ? p.overdueCount : 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                className="rail-pill-btn"
                aria-current={active ? "page" : undefined}
                aria-label={overdue > 0 ? `List, ${overdue} overdue` : item.label}
              >
                {PILL_ICONS[item.href] ?? LIST_ICON}
                {overdue > 0 && (
                  <span className="rail-overdue" aria-hidden="true">
                    {overdue}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
        <div className="rail-dots" aria-hidden="true">
          {Array.from({ length: DOT_COUNT }, (_, i) => (
            <i key={i} className={i === 0 && onView ? "on" : undefined} />
          ))}
        </div>
        <div id="rail-more" className="rail-more" data-open={p.menuOpen}>
          {secondaryItems.map((item) => {
            const Icon = SECONDARY_ICONS[item.href] ?? CalendarRange;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                className="rail-ctl"
                aria-current={p.isActive(item.href, p.location) ? "page" : undefined}
                aria-label={item.label}
              >
                <Icon size={17} strokeWidth={2.2} aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      </nav>
      <div className="rail-vt">
        <span className="rail-label" aria-hidden="true">
          qa-happy · {p.title}
        </span>
      </div>
      <div className="rail-clock" role="img" aria-label={`${weekday} ${now.getDate()}, ${hours}:${minutes}`} data-testid="rail-clock">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <rect x="4" y="5" width="16" height="15" rx="3" />
          <path d="M4 10h16M9 3v4M15 3v4" />
        </svg>
        <span>{hours}</span>
        <span className="rail-clock-min">{minutes}</span>
      </div>
      <button
        ref={p.bellRef}
        type="button"
        className={p.drawerOpen ? "rail-ctl rail-ctl-on" : "rail-ctl"}
        aria-label={p.unread > 0 ? `Notifications, ${p.unread} unread` : "Notifications"}
        aria-expanded={p.drawerOpen}
        aria-controls="shell-drawer"
        data-testid="bell"
        onClick={p.onBell}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" />
        </svg>
        {p.unread > 0 && <span className="rail-unread" data-testid="bell-dot" aria-hidden="true" />}
      </button>
      <button type="button" className="rail-ctl rail-signout" title="Sign out" aria-label="Sign out" data-testid="logout" disabled={p.signingOut} onClick={p.onSignOut}>
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M12 3v9" />
          <path d="M6.3 6.3a8 8 0 1 0 11.4 0" />
        </svg>
      </button>
    </aside>
  );
}
