import { Bell, CalendarRange, CircleHelp, GanttChart, KanbanSquare, ListTodo, LogOut, Menu, Settings, Share2, TrendingUp, User, X } from "lucide-react";
import { useEffect, useState, type ComponentType, type RefObject } from "react";
import { Link } from "wouter";

export interface RailItem {
  href: string;
  label: string;
}

const ICONS: Record<string, ComponentType<{ "aria-hidden"?: boolean | "true" }>> = {
  "/": ListTodo,
  "/board": KanbanSquare,
  "/timeline": GanttChart,
  "/progress": TrendingUp,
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

function useClock(): string {
  const fmt = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const [time, setTime] = useState(fmt);
  useEffect(() => {
    const id = setInterval(() => setTime(fmt()), 30_000);
    return () => clearInterval(id);
  }, []);
  return time;
}

export function Rail(p: RailProps) {
  const time = useClock();
  return (
    <aside className="rail" data-testid="rail">
      <Link href="/" className="rail-logo" aria-label="qa-happy-2711 home">
        Q
      </Link>
      {p.signedIn && (
        <button
          type="button"
          className="rail-btn rail-menu"
          aria-label={p.menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={p.menuOpen}
          aria-controls="primary-nav"
          data-testid="menu-toggle"
          onClick={p.onMenu}
        >
          {p.menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>
      )}
      {p.signedIn && (
        <nav id="primary-nav" aria-label="Primary" data-tour="view-switcher" data-testid="view-switcher" data-open={p.menuOpen} className="rail-nav">
          {p.items.map((item) => {
            const active = p.isActive(item.href, p.location);
            const Icon = ICONS[item.href] ?? CalendarRange;
            const overdue = item.href === "/" ? p.overdueCount : 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                className="rail-btn"
                aria-current={active ? "page" : undefined}
                aria-label={overdue > 0 ? `List, ${overdue} overdue` : item.label}
              >
                <Icon aria-hidden="true" />
                {overdue > 0 && (
                  <span className="rail-badge" aria-hidden="true">
                    {overdue}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      )}
      <span className="rail-label" aria-hidden="true">
        {p.title}
      </span>
      <span className="rail-spacer" />
      <span className="rail-clock" data-testid="rail-clock">
        {time}
      </span>
      {p.signedIn && (
        <>
          <button
            ref={p.bellRef}
            type="button"
            className="rail-btn"
            aria-label={p.unread > 0 ? `Notifications, ${p.unread} unread` : "Notifications"}
            aria-expanded={p.drawerOpen}
            aria-controls="shell-drawer"
            data-testid="bell"
            onClick={p.onBell}
          >
            <Bell aria-hidden="true" />
            {p.unread > 0 && <span className="rail-dot" data-testid="bell-dot" aria-hidden="true" />}
          </button>
          <button type="button" className="rail-btn" title="Sign out" aria-label="Sign out" data-testid="logout" disabled={p.signingOut} onClick={p.onSignOut}>
            <LogOut aria-hidden="true" />
          </button>
        </>
      )}
    </aside>
  );
}
