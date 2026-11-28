import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { CommandPalette } from "@/components/CommandPalette";
import { Drawer, useNotifications, useShellPrefs } from "@/components/shell/Drawer";
import { Rail } from "@/components/shell/Rail";
import { TodayDashboard } from "@/components/shell/TodayDashboard";
import "@/components/shell/shell.css";
import { api, type ProfileUser } from "@/lib/api";
import { PALETTE_EVENT, openCommandPalette } from "@/lib/useShortcuts";
import { OVERDUE_COUNT_KEY, useDayTick, useOverdueCount } from "@/lib/due";

export interface AppShellProps {
  user: ProfileUser | null;
  onSignOut: () => void;
  signingOut?: boolean;
  children: ReactNode;
  /** Mount point for the Appearance panel inside the drawer. */
  appearanceSlot?: ReactNode;
}

export const NAV_ITEMS = [
  { href: "/", label: "List" },
  { href: "/board", label: "Board" },
  { href: "/timeline", label: "Timeline" },
  { href: "/progress", label: "Progress" },
  { href: "/shared", label: "Shared with me" },
  { href: "/profile", label: "Profile" },
  { href: "/settings", label: "Settings" },
  { href: "/help", label: "Help" },
] as const;

const EXTRA_TITLES: Record<string, string> = {
  "/workflow": "Workflow",
  "/login": "Log in",
  "/signup": "Sign up",
};

function isActive(href: string, location: string): boolean {
  return href === "/" ? location === "/" : location === href || location.startsWith(`${href}/`);
}

const NOT_FOUND_TITLE = "Page not found";

function pageTitle(location: string): string {
  const item = NAV_ITEMS.find((i) => isActive(i.href, location));
  return item ? item.label : (EXTRA_TITLES[location] ?? NOT_FOUND_TITLE);
}

/** Mounts the palette on first use: it loads the appearance on mount, which the shell does not need until then. */
function LazyCommandPalette() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const mount = () => setMounted(true);
    window.addEventListener(PALETTE_EVENT, mount);
    return () => window.removeEventListener(PALETTE_EVENT, mount);
  }, []);
  // Ctrl/Cmd+K works on every page in the shell. On the list page useShortcuts (on document) has already
  // handled and prevented the key by the time it bubbles to window, so the palette is not opened twice.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.shiftKey || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      openCommandPalette();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (mounted) openCommandPalette();
  }, [mounted]);
  return mounted ? <CommandPalette /> : null;
}

export function AppShell({ user, onSignOut, signingOut = false, children, appearanceSlot }: AppShellProps) {
  const [location] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const title = pageTitle(location);
  const overdueCount = useOverdueCount();
  const tick = useDayTick();
  const todosQuery = useQuery({ queryKey: OVERDUE_COUNT_KEY, queryFn: () => api.listTodos({}), enabled: !!user });
  const todos = todosQuery.data ?? [];
  void tick;
  const { notifications, unread, markRead, clear } = useNotifications(todos);
  const { prefs, toggle } = useShellPrefs();
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    setMenuOpen(false);
    setDrawerOpen(false);
  }, [location]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  useEffect(() => {
    document.title = title ? `${title} - qa-happy-2711` : "qa-happy-2711";
  }, [title]);

  return (
    <div className="shell">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-[var(--color-primary)] focus:px-4 focus:py-2 focus:text-sm focus:text-[var(--color-primary-foreground)]"
      >
        Skip to main content
      </a>
      <div className="shell-frame">
        <Rail
          items={NAV_ITEMS}
          location={location}
          isActive={isActive}
          title={title}
          overdueCount={overdueCount}
          signedIn={!!user}
          unread={unread}
          drawerOpen={drawerOpen}
          onBell={() => setDrawerOpen((o) => !o)}
          bellRef={bellRef}
          menuOpen={menuOpen}
          onMenu={() => setMenuOpen((o) => !o)}
          onSignOut={onSignOut}
          signingOut={signingOut}
        />
        <div className="shell-content">
          {user && <TodayDashboard todos={todos} />}
          <div className="shell-main">
            <div className="shell-meta">
              {user && title ? (
                <p data-testid="breadcrumb" className="text-xs text-[var(--color-muted-foreground)]">
                  Home / <span aria-current="location">{title}</span>
                </p>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                {user && (
                  <>
                    <span data-testid="user-name" className="font-medium">
                      {user.displayName ?? user.email}
                    </span>
                    {user.displayName && (
                      <span data-testid="user-email" className="sr-only">
                        {user.email}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
            <main id="main" tabIndex={-1} className="focus:outline-none">
              {children}
            </main>
          </div>
        </div>
      </div>
      {user && <LazyCommandPalette />}
      {user && (
        <Drawer
          open={drawerOpen}
          onClose={closeDrawer}
          notifications={notifications}
          onRead={markRead}
          onClear={clear}
          prefs={prefs}
          onTogglePref={toggle}
        >
          {appearanceSlot}
        </Drawer>
      )}
    </div>
  );
}
