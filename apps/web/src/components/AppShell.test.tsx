import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProfileUser } from "@/lib/api";
import { openCommandPalette } from "@/lib/useShortcuts";
import { AppShell, type AppShellProps } from "./AppShell";
import { useShellList } from "./shell/ShellContext";

const user = { id: "u1", email: "a@example.com", displayName: "Ada" } as ProfileUser;

function renderShell(path: string, onSignOut = vi.fn(), todos: unknown[] = [], props: Partial<AppShellProps> = {}) {
  const { hook } = memoryLocation({ path });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(todos), { status: 200 })));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Router hook={hook}>
        <AppShell user={user} onSignOut={onSignOut} {...props}>
          <h1>Content</h1>
        </AppShell>
      </Router>
    </QueryClientProvider>,
  );
  return onSignOut;
}

const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("AppShell", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("marks the current page and keeps the header testids", () => {
    renderShell("/board");
    expect(screen.getByRole("link", { name: "Board" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "List" })).not.toHaveAttribute("aria-current");
    expect(screen.getByTestId("user-name")).toHaveTextContent("Ada");
    expect(screen.getByTestId("user-email")).toHaveClass("sr-only");
    expect(screen.queryByTestId("theme-toggle")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Shared with me" })).toBeInTheDocument();
  });

  it("shows the identity once and omits the email element without a display name", () => {
    renderShell("/");
    expect(screen.getAllByText("Ada")).toHaveLength(1);
    expect(screen.queryByText("a@example.com", { selector: ":not(.sr-only)" })).toBeNull();
  });

  it("mounts the command palette and exposes the view switcher", async () => {
    renderShell("/");
    expect(screen.getByTestId("view-switcher")).toBeInTheDocument();
    act(() => openCommandPalette());
    expect(await screen.findByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
  });

  it("opens the command palette with Ctrl+K on a page other than the list", async () => {
    renderShell("/board");
    await userEvent.keyboard("{Control>}k{/Control}");
    expect(await screen.findByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
  });

  it("renders the rail, today dashboard and a closed drawer", () => {
    renderShell("/board");
    expect(screen.getByTestId("rail")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Today" })).toBeInTheDocument();
    expect(screen.queryByTestId("drawer")).toBeNull();
    expect(screen.queryByText("This week")).toBeNull();
  });

  it("opens the drawer from the bell, closes on Escape and restores focus", async () => {
    renderShell("/");
    const bell = screen.getByTestId("bell");
    expect(bell).toHaveAttribute("aria-expanded", "false");
    bell.focus();
    await userEvent.click(bell);
    expect(bell).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("dialog", { name: "Notifications and settings" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("drawer")).toBeNull();
    expect(bell).toHaveFocus();
  });

  it("shows an unread dot for overdue todos and clears it", async () => {
    localStorage.clear();
    renderShell("/", vi.fn(), [{ id: "a", title: "Late", done: false, dueDate: "2000-01-01", position: 1 }]);
    expect(await screen.findByTestId("bell-dot")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("bell"));
    expect(screen.getByRole("link", { name: /^Late is \d+ days overdue$/ })).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("notifications-clear"));
    expect(screen.queryByRole("link", { name: /^Late is \d+ days overdue$/ })).toBeNull();
    expect(screen.queryByTestId("bell-dot")).toBeNull();
  });

  it("offers a skip link to the main landmark", () => {
    renderShell("/");
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute("href", "#main");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
  });

  it("signs out via the logout button", async () => {
    const onSignOut = renderShell("/settings");
    await userEvent.click(screen.getByTestId("logout"));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("lists Help last in the primary nav and tags it for the tour", () => {
    renderShell("/help");
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(nav).toHaveAttribute("data-tour", "view-switcher");
    const links = screen.getAllByRole("link").filter((l) => nav.contains(l));
    expect(links.at(-1)).toHaveAccessibleName("Help");
    expect(links.at(-1)).toHaveAttribute("href", "/help");
    expect(links.at(-1)).toHaveAttribute("aria-current", "page");
  });

  it("toggles the mobile menu with aria-expanded and sets the title", async () => {
    renderShell("/profile");
    const toggle = screen.getByTestId("menu-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(document.title).toBe("Profile - qa-happy-2711");
  });

  it("badges List with the overdue count and names it for screen readers", async () => {
    renderShell("/", vi.fn(), [
      { id: "a", title: "A", done: false, dueDate: "2000-01-01", position: 1 },
      { id: "b", title: "B", done: false, dueDate: "2999-01-01", position: 2 },
    ]);
    expect(await screen.findByRole("link", { name: "List, 1 overdue" })).toBeInTheDocument();
  });

  it("keeps the breadcrumb and identity in the DOM but visually hidden", () => {
    renderShell("/profile");
    expect(screen.getByTestId("breadcrumb")).toHaveClass("sr-only");
    expect(screen.getByTestId("breadcrumb")).toHaveTextContent("Home / Profile");
    expect(screen.getByTestId("user-name")).toHaveClass("sr-only");
    expect(screen.getByTestId("user-email")).toHaveClass("sr-only");
  });

  it("puts the band and the page in panels attached to the screen", () => {
    renderShell("/board");
    const screenEl = document.querySelector(".screen");
    const band = screen.getByRole("region", { name: "Today" }).closest(".att-top");
    expect(band).toHaveClass("att", "frame");
    expect(band?.parentElement).toBe(screenEl);
    const main = screen.getByRole("main");
    expect(main).toHaveClass("att", "att-bot", "frame");
    expect(main).toHaveAttribute("tabindex", "-1");
    expect(main.parentElement).toBe(screenEl);
    expect(screen.getByRole("heading", { name: "Content" })).toBeInTheDocument();
  });

  it.each([
    ["/", "list"],
    ["/board", "wide"],
    ["/timeline", "wide"],
    ["/progress", "wide"],
    ["/workflow", "wide"],
    ["/shared", "mid"],
    ["/profile", "mid"],
    ["/settings", "mid"],
    ["/help", "mid"],
    ["/nowhere", "mid"],
  ])("sizes the page panel for %s as %s", (path, width) => {
    renderShell(path);
    expect(screen.getByRole("main")).toHaveAttribute("data-panel", width);
  });

  it("orders rail, band, page and column in the DOM so Tab follows it", async () => {
    renderShell("/");
    await userEvent.click(screen.getByTestId("bell"));
    const rail = screen.getByTestId("rail");
    const band = screen.getByRole("region", { name: "Today" });
    const main = screen.getByRole("main");
    const column = screen.getByTestId("drawer");
    expect(follows(rail, band)).toBe(true);
    expect(follows(band, main)).toBe(true);
    expect(follows(main, column)).toBe(true);
  });

  it("opens the column as a sibling after the screen and pushes the screen", async () => {
    renderShell("/");
    const desk = document.querySelector(".desk");
    expect(desk).toHaveClass("drawerClosed");
    await userEvent.click(screen.getByTestId("bell"));
    const column = screen.getByTestId("drawer");
    expect(desk).toHaveClass("drawerOpen");
    expect(desk).not.toHaveClass("drawerClosed");
    expect(column.parentElement).toBe(desk);
    expect(document.querySelector(".screen")?.nextElementSibling).toBe(column);
  });

  it("publishes the band height as --band-h", () => {
    let notify: ResizeObserverCallback = () => undefined;
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: ResizeObserverCallback) {
          notify = callback;
        }
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    renderShell("/");
    const band = screen.getByRole("region", { name: "Today" }).closest(".att-top") as HTMLElement;
    const screenEl = document.querySelector(".screen") as HTMLElement;
    const entry = (blockSize: number) => [{ target: band, borderBoxSize: [{ blockSize, inlineSize: 800 }] }] as unknown as ResizeObserverEntry[];
    act(() => notify(entry(187.4), {} as ResizeObserver));
    expect(screenEl.style.getPropertyValue("--band-h")).toBe("188px");
    act(() => notify(entry(0), {} as ResizeObserver));
    expect(screenEl.style.getPropertyValue("--band-h")).toBe("0px");
  });

  it("renders the signed-out card over Dusk with no rail, band or column", () => {
    renderShell("/login", vi.fn(), [], { user: null });
    expect(screen.getByRole("main")).toHaveClass("auth-card", "frame");
    expect(document.querySelector(".desk")).toHaveClass("desk-auth", "wp-dusk");
    expect(screen.getByRole("heading", { name: "Content" })).toBeInTheDocument();
    expect(screen.queryByTestId("rail")).toBeNull();
    expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
    expect(screen.queryByTestId("bell")).toBeNull();
    expect(screen.queryByTestId("breadcrumb")).toBeNull();
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute("href", "#main");
  });

  it("keeps the signed-in chrome while the account loads instead of flashing the card", () => {
    renderShell("/", vi.fn(), [], { user: null, authLoading: true });
    expect(screen.getByTestId("rail")).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveClass("att-bot");
    expect(screen.getByRole("main")).not.toHaveClass("auth-card");
    expect(document.querySelector(".desk")).not.toHaveClass("desk-auth");
    expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
  });

  it("shares the selected list with pages through the shell context", () => {
    function Page() {
      const { selected, select } = useShellList();
      useEffect(() => {
        select({ id: "l1", name: "Work" });
        return () => select(null);
      }, [select]);
      return <p data-testid="selected">{selected?.name ?? "none"}</p>;
    }
    const { hook } = memoryLocation({ path: "/" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("[]", { status: 200 })));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Router hook={hook}>
          <AppShell user={user} onSignOut={vi.fn()}>
            <Page />
          </AppShell>
        </Router>
      </QueryClientProvider>,
    );
    expect(screen.getByTestId("selected")).toHaveTextContent("Work");
  });
});
