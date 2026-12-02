import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState, type ReactNode, type UIEvent } from "react";
import { useLocation } from "wouter";
import { CommandPalette } from "@/components/CommandPalette";
import { Drawer, useNotifications, useShellPrefs } from "@/components/shell/Drawer";
import { Rail, type DrawerTab, type RailItem } from "@/components/shell/Rail";
import { ShellListProvider } from "@/components/shell/ShellContext";
import { TodayDashboard } from "@/components/shell/TodayDashboard";
import { ViewSwitcher, isTodoView, useLastTodoView } from "@/components/shell/ViewSwitcher";
import "@/components/shell/shell.css";
import { api, type ProfileUser } from "@/lib/api";
import { AT_TOP_PX, SCROLLED_PAST_PX, UNDER_PX, canAutoFold, type BandHeights } from "@/lib/band-fold";
import { useNewTodoNavigation } from "@/lib/newTodo";
import { PALETTE_EVENT, openCommandPalette, useShortcuts, useShortcutsEnabled } from "@/lib/useShortcuts";
import { OVERDUE_COUNT_KEY, useDayTick, useOverdueCount } from "@/lib/due";

export interface AppShellProps {
  /** The signed-in user: signed-out, pending and failed session checks are AuthShell's, not the shell's. */
  user: ProfileUser;
  onSignOut: () => void;
  signingOut?: boolean;
  children: ReactNode;
  /** Mount point for the Appearance panel inside the drawer. */
  appearanceSlot?: ReactNode;
}

/** The Primary nav. Todos stands for List, Board and Timeline (its link goes to the one used last); Profile is the avatar. */
export const NAV_ITEMS: readonly Omit<RailItem, "overdue">[] = [
  { href: "/", label: "Todos", icon: "checklist" },
  { href: "/progress", label: "Progress", icon: "trending_up" },
  { href: "/shared", label: "Shared with me", icon: "group" },
  { href: "/settings", label: "Settings", icon: "hub" },
  { href: "/help", label: "Help", icon: "help" },
];

/** What the browser tab and the screen-reader breadcrumb call each page. */
const PAGE_TITLES = [
  { href: "/", title: "List" },
  { href: "/board", title: "Board" },
  { href: "/timeline", title: "Timeline" },
  { href: "/progress", title: "Progress" },
  { href: "/shared", title: "Shared with me" },
  { href: "/profile", title: "Profile" },
  { href: "/settings", title: "Settings" },
  { href: "/help", title: "Help" },
] as const;

const EXTRA_TITLES: Record<string, string> = {
  "/workflow": "Workflow",
  "/login": "Log in",
  "/signup": "Sign up",
};

function isActive(href: string, location: string): boolean {
  return href === "/" ? location === "/" : location === href || location.startsWith(`${href}/`);
}

/** The Todos nav item is current on every todo view, whichever of them its link points at. */
function isNavActive(href: string, location: string): boolean {
  return isTodoView(href) ? isTodoView(location) : isActive(href, location);
}

const NOT_FOUND_TITLE = "Page not found";

function pageTitle(location: string): string {
  const page = PAGE_TITLES.find((p) => isActive(p.href, location));
  return page ? page.title : (EXTRA_TITLES[location] ?? NOT_FOUND_TITLE);
}

const px = (value: string) => Number.parseFloat(value) || 0;

/** The vertical padding and border of an element, in px. */
function verticalFrame(el: Element): number {
  const style = getComputedStyle(el);
  return px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) + px(style.borderBottomWidth);
}

/**
 * The band's height as it is now, and as it would be folded to its head row: the head's content plus the band's own
 * padding and border, whatever state the band is in. Their difference is what folding gives back to the page, so a band
 * that is already folded or collapsed by preference gives back nothing. No band, or a hidden one, gives back nothing.
 */
function measureBand(band: HTMLElement | null): BandHeights {
  const head = band?.querySelector(".band-head");
  if (!band || !head) return { openHeight: 0, foldedHeight: 0 };
  const foldedHeight = verticalFrame(band) + head.getBoundingClientRect().height - verticalFrame(head);
  return { openHeight: Math.max(band.getBoundingClientRect().height, foldedHeight), foldedHeight };
}

/** Mounts the palette on first use: it loads the appearance on mount, which the shell does not need until then. */
function LazyCommandPalette() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const mount = () => setMounted(true);
    window.addEventListener(PALETTE_EVENT, mount);
    return () => window.removeEventListener(PALETTE_EVENT, mount);
  }, []);
  // Ctrl/Cmd+K works on every page in the shell, also with the single-key shortcuts switched off. When useShortcuts
  // is on (on document) it has already handled and prevented the key by the time it bubbles to window, so the palette
  // is not opened twice.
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
  const [drawer, setDrawer] = useState<DrawerTab | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [under, setUnder] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const bandRef = useRef<HTMLElement>(null);
  const title = pageTitle(location);
  const overdueCount = useOverdueCount();
  const tick = useDayTick();
  const todosQuery = useQuery({ queryKey: OVERDUE_COUNT_KEY, queryFn: () => api.listTodos({}) });
  const todos = todosQuery.data ?? [];
  void tick;
  const { notifications, unread, markRead, clear } = useNotifications(todos);
  const { prefs, toggle } = useShellPrefs();
  const todosHref = useLastTodoView(location);
  useNewTodoNavigation();
  const [shortcuts] = useShortcutsEnabled();
  // n, / and ? work on every page, not only where the tour mounts; a request off the list page navigates to it.
  useShortcuts(shortcuts);
  const closeDrawer = useCallback(() => setDrawer(null), []);
  const toggleDrawer = (tab: DrawerTab) => setDrawer((open) => (open === tab ? null : tab));
  const inTodos = isTodoView(location);

  const navItems: RailItem[] = NAV_ITEMS.map((item) => (item.href === "/" ? { ...item, href: todosHref, overdue: overdueCount } : item));

  useEffect(() => {
    setMenuOpen(false);
    setDrawer(null);
    setScrolled(false);
    setUnder(false);
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [location]);

  useEffect(() => {
    if (!menuOpen) return;
    // On window, after every document listener: a modal opened later has already taken Esc and set defaultPrevented.
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  // Arriving here, by signing in or by a reload with a valid session, puts focus on the main landmark the skip link
  // targets, as following that link would, unless something in the page has already taken it.
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body) mainRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    document.title = title ? `${title} - qa-happy-2711` : "qa-happy-2711";
  }, [title]);

  // The band is sticky at the top of the page: past 4px the page runs under it and it turns translucent. Past 48px it
  // folds up, if the page still scrolls once it has (see canAutoFold); it opens again at 2px or less. Between the two
  // it keeps whichever state it has. The band is measured only to decide a fold that has not happened yet.
  const onMainScroll = (e: UIEvent<HTMLElement>) => {
    const main = e.currentTarget;
    const top = main.scrollTop;
    setUnder(top > UNDER_PX);
    const fold =
      top > SCROLLED_PAST_PX &&
      !scrolled &&
      canAutoFold({ scrollTop: top, scrollHeight: main.scrollHeight, clientHeight: main.clientHeight, ...measureBand(bandRef.current) });
    setScrolled((was) => (top <= AT_TOP_PX ? false : was || fold));
  };

  const deskClass = ["desk", "desk-enter", drawer ? "drawerOpen" : "drawerClosed"].join(" ");

  return (
    <ShellListProvider prefs={prefs} onTogglePref={toggle}>
      <div className={deskClass}>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-[var(--color-primary)] focus:px-4 focus:py-2 focus:text-sm focus:text-[var(--color-primary-foreground)]"
        >
          Skip to main content
        </a>
        <Rail
          items={navItems}
          location={location}
          isActive={isNavActive}
          user={user}
          unread={unread}
          drawerTab={drawer}
          onBell={() => toggleDrawer("notes")}
          onAppearance={() => toggleDrawer("appearance")}
          bellRef={bellRef}
          menuOpen={menuOpen}
          onMenu={() => setMenuOpen((o) => !o)}
          onSignOut={onSignOut}
          signingOut={signingOut}
        />
        <div className="screen">
          {title && (
            <p data-testid="breadcrumb" className="sr-only">
              Home / <span aria-current="location">{title}</span>
            </p>
          )}
          <span data-testid="user-name" className="sr-only">
            {user.displayName ?? user.email}
          </span>
          {user.displayName && (
            <span data-testid="user-email" className="sr-only">
              {user.email}
            </span>
          )}
          <main ref={mainRef} id="main" tabIndex={-1} className="main focus:outline-none" onScroll={onMainScroll}>
            {!prefs.focus && (
              <TodayDashboard todos={todos} group={inTodos ? "todos" : "other"} scrolled={scrolled} under={under} bandRef={bandRef} />
            )}
            {inTodos && <ViewSwitcher location={location} />}
            {children}
          </main>
        </div>
        <Drawer
          open={drawer !== null}
          tab={drawer ?? "notes"}
          onClose={closeDrawer}
          notifications={notifications}
          onRead={markRead}
          onClear={clear}
          prefs={prefs}
          onTogglePref={toggle}
        >
          {appearanceSlot}
        </Drawer>
      </div>
      <LazyCommandPalette />
    </ShellListProvider>
  );
}
