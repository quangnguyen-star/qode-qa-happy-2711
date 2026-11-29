import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { CommandPalette } from "@/components/CommandPalette";
import { Drawer, useNotifications, useShellPrefs } from "@/components/shell/Drawer";
import { Rail } from "@/components/shell/Rail";
import { ShellListProvider } from "@/components/shell/ShellContext";
import { TodayDashboard } from "@/components/shell/TodayDashboard";
import "@/components/shell/shell.css";
import { api, type ProfileUser } from "@/lib/api";
import { PALETTE_EVENT, openCommandPalette } from "@/lib/useShortcuts";
import { OVERDUE_COUNT_KEY, useDayTick, useOverdueCount } from "@/lib/due";

export interface AppShellProps {
  user: ProfileUser | null;
  /** True while /api/me loads: `user` is null then, and a signed-in reload must not flash the signed-out card. */
  authLoading?: boolean;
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

/** Matches the stylesheet's mobile breakpoint: the column renders below the screen under 900px. */
const NARROW_QUERY = "(max-width: 899px)";

type PanelWidth = "list" | "wide" | "mid";

const WIDE_ROUTES = ["/board", "/timeline", "/progress", "/workflow"];

/** The page panel is narrow for the list, wide for the boards and mid for everything else. */
function panelWidth(location: string): PanelWidth {
  if (location === "/") return "list";
  return WIDE_ROUTES.some((href) => isActive(href, location)) ? "wide" : "mid";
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

export function AppShell({ user, authLoading = false, onSignOut, signingOut = false, children, appearanceSlot }: AppShellProps) {
  const [location] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);
  const title = pageTitle(location);
  const overdueCount = useOverdueCount();
  const tick = useDayTick();
  const todosQuery = useQuery({ queryKey: OVERDUE_COUNT_KEY, queryFn: () => api.listTodos({}), enabled: !!user });
  const todos = todosQuery.data ?? [];
  void tick;
  const { notifications, unread, markRead, clear } = useNotifications(todos);
  const { prefs, toggle } = useShellPrefs();
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const signedOut = !user && !authLoading;
  const showBand = !!user;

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

  // The page panel sits under the band, so it needs the band's live height; 0 while the band is hidden.
  useEffect(() => {
    const screen = screenRef.current;
    const band = bandRef.current;
    if (!screen || !band || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const height = entry.borderBoxSize?.[0]?.blockSize ?? (entry.target as HTMLElement).offsetHeight;
      screen.style.setProperty("--band-h", `${Math.ceil(height)}px`);
    });
    observer.observe(band);
    return () => {
      observer.disconnect();
      screen.style.removeProperty("--band-h");
    };
  }, [showBand, signedOut]);

  // Under 900px the column renders below the screen, so opening it brings it into view.
  useEffect(() => {
    if (drawerOpen && typeof window.matchMedia === "function" && window.matchMedia(NARROW_QUERY).matches) document.getElementById("shell-drawer")?.scrollIntoView?.({ block: "nearest" });
  }, [drawerOpen]);

  const deskClass = ["desk", signedOut ? "desk-auth wp-dusk" : drawerOpen && user ? "drawerOpen" : "drawerClosed"].join(" ");

  return (
    <ShellListProvider>
      <div className={deskClass}>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-[var(--color-primary)] focus:px-4 focus:py-2 focus:text-sm focus:text-[var(--color-primary-foreground)]"
        >
          Skip to main content
        </a>
        {signedOut ? (
          <main id="main" tabIndex={-1} className="auth-card frame focus:outline-none">
            {children}
          </main>
        ) : (
          <>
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
            <div ref={screenRef} className="screen">
              {user && title && (
                <p data-testid="breadcrumb" className="sr-only">
                  Home / <span aria-current="location">{title}</span>
                </p>
              )}
              {user && (
                <>
                  <span data-testid="user-name" className="sr-only">
                    {user.displayName ?? user.email}
                  </span>
                  {user.displayName && (
                    <span data-testid="user-email" className="sr-only">
                      {user.email}
                    </span>
                  )}
                </>
              )}
              {user && (
                <div ref={bandRef} className="att att-top frame">
                  <TodayDashboard todos={todos} pageTitle={title} />
                </div>
              )}
              <main id="main" tabIndex={-1} className="att att-bot frame focus:outline-none" data-panel={panelWidth(location)}>
                <div className="att-scroll">{children}</div>
              </main>
            </div>
          </>
        )}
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
      {user && <LazyCommandPalette />}
    </ShellListProvider>
  );
}
