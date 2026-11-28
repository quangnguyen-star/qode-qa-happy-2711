import { Menu, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import type { ProfileUser } from "@/lib/api";
import { useOverdueCount } from "@/lib/due";

export interface AppShellProps {
  user: ProfileUser | null;
  onSignOut: () => void;
  signingOut?: boolean;
  children: ReactNode;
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

export function AppShell({ user, onSignOut, signingOut = false, children }: AppShellProps) {
  const [location] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const title = pageTitle(location);
  const overdueCount = useOverdueCount();

  useEffect(() => {
    setMenuOpen(false);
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
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-[var(--color-primary)] focus:px-4 focus:py-2 focus:text-sm focus:text-[var(--color-primary-foreground)]"
      >
        Skip to main content
      </a>
      <header className="mb-8 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="text-xl font-semibold tracking-tight">
            qa-happy-2711
          </Link>
          <div className="flex items-center gap-2 text-sm">
            <ThemeToggle />
            {user && (
              <>
                <span data-testid="user-name" className="hidden font-medium sm:inline">
                  {user.displayName ?? user.email}
                </span>
                {user.displayName && (
                  <span data-testid="user-email" className="sr-only">
                    {user.email}
                  </span>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="logout"
                  disabled={signingOut}
                  onClick={onSignOut}
                >
                  Sign out
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="min-h-11 min-w-11 md:hidden"
                  aria-label={menuOpen ? "Close menu" : "Open menu"}
                  aria-expanded={menuOpen}
                  aria-controls="primary-nav"
                  data-testid="menu-toggle"
                  onClick={() => setMenuOpen((open) => !open)}
                >
                  {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
                </Button>
              </>
            )}
          </div>
        </div>
        {user && (
          <nav
            id="primary-nav"
            aria-label="Primary"
            data-tour="view-switcher"
            className={`${menuOpen ? "flex max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-40 max-md:rounded-t-lg max-md:border-t max-md:border-[var(--color-input)] max-md:bg-[var(--color-background)] max-md:p-4 max-md:shadow-lg" : "hidden"} flex-col gap-1 text-sm md:flex md:flex-row md:flex-wrap md:items-center md:gap-4`}
          >
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.href, location);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  aria-label={item.href === "/" && overdueCount > 0 ? `List, ${overdueCount} overdue` : undefined}
                  className={`inline-flex min-h-11 items-center underline-offset-4 md:min-h-0 ${active ? "font-semibold underline" : "hover:underline"}`}
                >
                  {item.label}
                  {item.href === "/" && overdueCount > 0 && <span aria-hidden="true">&nbsp;&bull; {overdueCount}</span>}
                </Link>
              );
            })}
          </nav>
        )}
        {user && title && (
          <p data-testid="breadcrumb" className="text-xs text-[var(--color-muted-foreground)]">
            Home / <span aria-current="location">{title}</span>
          </p>
        )}
      </header>
      <main id="main" tabIndex={-1} className="focus:outline-none">
        {children}
      </main>
    </div>
  );
}
