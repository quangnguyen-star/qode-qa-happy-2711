import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, type ReactNode, type Ref } from "react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProfileUser } from "@/lib/api";
import { openNewTodo, resetNewTodoForTests } from "@/lib/newTodo";
import { openCommandPalette } from "@/lib/useShortcuts";
import { AppShell, type AppShellProps } from "./AppShell";
import { PREFS_KEY } from "./shell/Drawer";
import { useShellList } from "./shell/ShellContext";
import { LAST_TODO_VIEW_KEY } from "./shell/ViewSwitcher";

// The band is its own component: the shell's part is where it sits and the props it hands over. The mock is padded
// like the real one (10 + 14px, and 10px under its head row) because the shell works its folded height out from that.
vi.mock("@/components/shell/TodayDashboard", () => ({
  TodayDashboard: ({ group, scrolled, under, bandRef }: { group: string; scrolled: boolean; under: boolean; bandRef?: Ref<HTMLElement> }) => (
    <section
      ref={bandRef}
      aria-label="Today"
      data-group={group}
      data-scrolled={String(scrolled)}
      data-under={String(under)}
      style={{ paddingTop: 10, paddingBottom: 14 }}
    >
      <div className="band-head" style={{ paddingBottom: 10 }} />
    </section>
  ),
}));

const user = { id: "u1", email: "a@example.com", displayName: "Ada" } as ProfileUser;

function mountShell(path: string, onSignOut = vi.fn(), todos: unknown[] = [], props: Partial<AppShellProps> = {}) {
  const { hook } = memoryLocation({ path });
  const { children = <h1>Content</h1>, ...rest } = props;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(todos), { status: 200 })));
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Router hook={hook}>
        <AppShell user={user} onSignOut={onSignOut} {...rest}>
          {children}
        </AppShell>
      </Router>
    </QueryClientProvider>,
  );
}

function renderShell(path: string, onSignOut = vi.fn(), todos: unknown[] = [], props: Partial<AppShellProps> = {}) {
  mountShell(path, onSignOut, todos, props);
  return onSignOut;
}

const BAND_PADDING = 24;
const HEAD_PADDING = 10;

// jsdom has no layout, so the sizes the shell reads when the page scrolls are set by hand: how far the page overflows,
// and how tall the band is now and when folded to its head row.
function layOutPage({ overflow, open, folded }: { overflow: number; open: number; folded: number }) {
  const main = screen.getByRole("main");
  Object.defineProperty(main, "clientHeight", { configurable: true, value: 500 });
  Object.defineProperty(main, "scrollHeight", { configurable: true, value: 500 + overflow });
  const height = (px: number) => () => ({ height: px }) as DOMRect;
  band().getBoundingClientRect = height(open);
  (band().querySelector(".band-head") as HTMLElement).getBoundingClientRect = height(folded - BAND_PADDING + HEAD_PADDING);
}

const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const band = () => screen.getByRole("region", { name: "Today" });

function PrefsProbe(): ReactNode {
  const { prefs, togglePref } = useShellList();
  return (
    <>
      <p data-testid="probe-hide-done">{String(prefs.hideDone)}</p>
      <button type="button" onClick={() => togglePref("hideDone")}>
        probe toggle
      </button>
    </>
  );
}

describe("AppShell", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    resetNewTodoForTests();
  });

  it("marks the current page and keeps the header testids", () => {
    renderShell("/progress");
    expect(screen.getByRole("link", { name: "Progress" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Todos" })).not.toHaveAttribute("aria-current");
    expect(screen.getByTestId("user-name")).toHaveTextContent("Ada");
    expect(screen.getByTestId("user-email")).toHaveClass("sr-only");
    expect(screen.queryByTestId("theme-toggle")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Shared with me" })).toBeInTheDocument();
  });

  it("keeps Todos current on all three todo views", () => {
    for (const path of ["/", "/board", "/timeline"]) {
      const { unmount } = mountShell(path);
      expect(screen.getByRole("link", { name: "Todos" })).toHaveAttribute("aria-current", "page");
      unmount();
    }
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

  it("answers ? and n on a page other than the list by going to Help and to the list", async () => {
    renderShell("/progress");
    await userEvent.keyboard("?");
    expect(screen.getByRole("link", { name: "Help" })).toHaveAttribute("aria-current", "page");
    await userEvent.keyboard("n");
    expect(screen.getByRole("link", { name: "Todos" })).toHaveAttribute("aria-current", "page");
  });

  it("renders the rail, today dashboard and a closed drawer", () => {
    renderShell("/board");
    expect(screen.getByTestId("rail")).toBeInTheDocument();
    expect(band()).toBeInTheDocument();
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
    expect(screen.getByRole("dialog", { name: "Notifications and quick settings" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByTestId("drawer")).toBeNull();
    expect(bell).toHaveFocus();
  });

  it("switches the drawer between its Notifications and Appearance tabs, and closes on the active one", async () => {
    renderShell("/");
    const bell = screen.getByTestId("bell");
    const appearance = screen.getByTestId("appearance-toggle");
    expect(appearance).toHaveAccessibleName("Appearance");

    await userEvent.click(appearance);
    expect(screen.getByTestId("drawer")).toBeInTheDocument();
    expect(appearance).toHaveAttribute("aria-expanded", "true");
    expect(bell).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(bell);
    expect(screen.getByTestId("drawer")).toBeInTheDocument();
    expect(bell).toHaveAttribute("aria-expanded", "true");
    expect(appearance).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(bell);
    expect(screen.queryByTestId("drawer")).toBeNull();

    await userEvent.click(appearance);
    await userEvent.click(appearance);
    expect(screen.queryByTestId("drawer")).toBeNull();
    expect(appearance).toHaveAttribute("aria-expanded", "false");
  });

  it("closes the drawer when the page changes", async () => {
    renderShell("/");
    await userEvent.click(screen.getByTestId("bell"));
    await userEvent.click(screen.getByRole("link", { name: "Help" }));
    expect(screen.queryByTestId("drawer")).toBeNull();
  });

  it("shows an unread dot for overdue todos and clears it", async () => {
    localStorage.clear();
    renderShell("/", vi.fn(), [{ id: "a", title: "Late", done: false, dueDate: "2000-01-01", position: 1 }]);
    expect(await screen.findByTestId("bell-dot")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("bell"));
    expect(screen.getByRole("link", { name: "Late is overdue" })).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("notifications-clear"));
    expect(screen.queryByRole("link", { name: "Late is overdue" })).toBeNull();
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
    expect(links.map((l) => l.getAttribute("aria-label"))).toEqual(["Todos", "Progress", "Shared with me", "Settings", "Help"]);
    expect(links.at(-1)).toHaveAttribute("href", "/help");
    expect(links.at(-1)).toHaveAttribute("aria-current", "page");
  });

  it("toggles the mobile menu with aria-expanded and sets the title", async () => {
    renderShell("/profile");
    const toggle = screen.getByTestId("menu-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("navigation", { name: "Primary" })).toHaveAttribute("data-open", "true");
    expect(document.title).toBe("Profile - qa-happy-2711");
  });

  it("badges Todos with the overdue count and names it for screen readers", async () => {
    renderShell("/", vi.fn(), [
      { id: "a", title: "A", done: false, dueDate: "2000-01-01", position: 1 },
      { id: "b", title: "B", done: false, dueDate: "2999-01-01", position: 2 },
    ]);
    expect(await screen.findByRole("link", { name: "Todos, 1 overdue" })).toBeInTheDocument();
  });

  it("keeps the breadcrumb and identity in the DOM but visually hidden", () => {
    renderShell("/profile");
    expect(screen.getByTestId("breadcrumb")).toHaveClass("sr-only");
    expect(screen.getByTestId("breadcrumb")).toHaveTextContent("Home / Profile");
    expect(screen.getByTestId("user-name")).toHaveClass("sr-only");
    expect(screen.getByTestId("user-email")).toHaveClass("sr-only");
  });

  it("puts the band first inside the page that scrolls, ahead of the view switcher and the page content", () => {
    renderShell("/board");
    const screenEl = document.querySelector(".screen");
    const main = screen.getByRole("main");
    expect(main).toHaveClass("main");
    expect(main).toHaveAttribute("tabindex", "-1");
    expect(main.parentElement).toBe(screenEl);
    expect(main.firstElementChild).toBe(band());
    expect(follows(band(), screen.getByRole("tablist"))).toBe(true);
    expect(follows(band(), screen.getByRole("heading", { name: "Content" }))).toBe(true);
    expect(screen.getByRole("heading", { name: "Content" })).toBeInTheDocument();
    expect(document.querySelector(".att, .att-top, .att-bot, [data-panel]")).toBeNull();
  });

  it("hands the band the page group: todos on the three todo views, other elsewhere", () => {
    for (const [path, group] of [
      ["/", "todos"],
      ["/board", "todos"],
      ["/timeline", "todos"],
      ["/progress", "other"],
      ["/shared", "other"],
      ["/profile", "other"],
      ["/settings", "other"],
      ["/help", "other"],
    ]) {
      const { unmount } = mountShell(path);
      expect(band()).toHaveAttribute("data-group", group);
      unmount();
    }
  });

  it("tells the band the page runs under it past 4px and not at 4px or less", () => {
    renderShell("/");
    layOutPage({ overflow: 800, open: 300, folded: 43 });
    const main = screen.getByRole("main");
    const scrollTo = (top: number) => fireEvent.scroll(main, { target: { scrollTop: top } });
    expect(band()).toHaveAttribute("data-under", "false");
    scrollTo(4);
    expect(band()).toHaveAttribute("data-under", "false");
    scrollTo(5);
    expect(band()).toHaveAttribute("data-under", "true");
    scrollTo(60);
    expect(band()).toHaveAttribute("data-under", "true");
    scrollTo(4);
    expect(band()).toHaveAttribute("data-under", "false");
  });

  it("tells the band it has scrolled past 48px and not that it is back until 2px or less", () => {
    renderShell("/");
    layOutPage({ overflow: 800, open: 300, folded: 43 });
    const main = screen.getByRole("main");
    const scrollTo = (top: number) => fireEvent.scroll(main, { target: { scrollTop: top } });
    expect(band()).toHaveAttribute("data-scrolled", "false");
    scrollTo(48);
    expect(band()).toHaveAttribute("data-scrolled", "false");
    scrollTo(60);
    expect(band()).toHaveAttribute("data-scrolled", "true");
    scrollTo(20);
    expect(band()).toHaveAttribute("data-scrolled", "true");
    scrollTo(3);
    expect(band()).toHaveAttribute("data-scrolled", "true");
    scrollTo(2);
    expect(band()).toHaveAttribute("data-scrolled", "false");
    scrollTo(30);
    expect(band()).toHaveAttribute("data-scrolled", "false");
  });

  it("leaves the band open on a page that could not keep scrolling once it was folded", () => {
    renderShell("/");
    // Overflow 230 against the 257px folding gives back: the page would be clamped to the top and the band would reopen.
    layOutPage({ overflow: 230, open: 300, folded: 43 });
    const main = screen.getByRole("main");
    for (const top of [49, 120, 230]) {
      fireEvent.scroll(main, { target: { scrollTop: top } });
      expect(band()).toHaveAttribute("data-scrolled", "false");
    }
  });

  it("folds the band once on the way down a tall page and opens it once at the top, without flickering in between", () => {
    renderShell("/");
    layOutPage({ overflow: 800, open: 300, folded: 43 });
    const main = screen.getByRole("main");
    fireEvent.scroll(main, { target: { scrollTop: 60 } });
    expect(band()).toHaveAttribute("data-scrolled", "true");
    // Folded, the page has 257px less to scroll and the band is as tall as its head row; the scrolls that follow keep it so.
    layOutPage({ overflow: 800 - 257, open: 43, folded: 43 });
    fireEvent.scroll(main, { target: { scrollTop: 60 } });
    fireEvent.scroll(main, { target: { scrollTop: 543 } });
    expect(band()).toHaveAttribute("data-scrolled", "true");
    fireEvent.scroll(main, { target: { scrollTop: 0 } });
    expect(band()).toHaveAttribute("data-scrolled", "false");
  });

  it("counts a band that is already folded as giving nothing back, so 48px of overflow is enough", () => {
    renderShell("/");
    layOutPage({ overflow: 100, open: 43, folded: 43 });
    fireEvent.scroll(screen.getByRole("main"), { target: { scrollTop: 60 } });
    expect(band()).toHaveAttribute("data-scrolled", "true");
  });

  it("scrolls the page back to the top and re-opens the band on every navigation", async () => {
    renderShell("/");
    layOutPage({ overflow: 800, open: 300, folded: 43 });
    const main = screen.getByRole("main");
    fireEvent.scroll(main, { target: { scrollTop: 120 } });
    expect(band()).toHaveAttribute("data-scrolled", "true");
    await userEvent.click(screen.getByRole("link", { name: "Progress" }));
    expect(main.scrollTop).toBe(0);
    expect(band()).toHaveAttribute("data-scrolled", "false");
    expect(band()).toHaveAttribute("data-under", "false");
  });

  it("shows the view switcher above the page on the three todo views and nowhere else", () => {
    for (const path of ["/", "/board", "/timeline"]) {
      const { unmount } = mountShell(path);
      const tabs = screen.getByTestId("view-switcher");
      expect(tabs).toHaveAttribute("role", "tablist");
      expect(screen.getByRole("main")).toContainElement(tabs);
      expect(follows(tabs, screen.getByRole("heading", { name: "Content" }))).toBe(true);
      unmount();
    }
    for (const path of ["/progress", "/shared", "/profile", "/settings", "/workflow", "/help", "/nowhere"]) {
      const { unmount } = mountShell(path);
      expect(screen.queryByTestId("view-switcher")).toBeNull();
      unmount();
    }
  });

  it("sends the Todos item back to the todo view used last, and remembers it", async () => {
    renderShell("/timeline");
    await userEvent.click(screen.getByRole("link", { name: "Progress" }));
    const todos = screen.getByRole("link", { name: "Todos" });
    expect(todos).toHaveAttribute("href", "/timeline");
    expect(todos).not.toHaveAttribute("aria-current");
    expect(localStorage.getItem(LAST_TODO_VIEW_KEY)).toBe("/timeline");
    await userEvent.click(todos);
    expect(screen.getByRole("tab", { selected: true })).toHaveAccessibleName("Timeline");
    expect(screen.getByRole("link", { name: "Todos" })).toHaveAttribute("aria-current", "page");
  });

  it("starts the Todos item on the list for a user with no stored view", () => {
    renderShell("/help");
    expect(screen.getByRole("link", { name: "Todos" })).toHaveAttribute("href", "/");
  });

  it("switches todo views from the tabs", async () => {
    renderShell("/");
    await userEvent.click(screen.getByRole("tab", { name: "Board" }));
    expect(screen.getByRole("tab", { selected: true })).toHaveAccessibleName("Board");
    expect(document.title).toBe("Board - qa-happy-2711");
  });

  it("takes a New todo request made on another page to the list", () => {
    renderShell("/board");
    act(() => openNewTodo());
    expect(screen.getByRole("tab", { selected: true })).toHaveAccessibleName("List");
  });

  it("orders rail, band, page and column in the DOM so Tab follows it", async () => {
    renderShell("/");
    await userEvent.click(screen.getByTestId("bell"));
    const rail = screen.getByTestId("rail");
    const main = screen.getByRole("main");
    const column = screen.getByTestId("drawer");
    expect(follows(rail, band())).toBe(true);
    expect(main).toContainElement(band());
    expect(follows(band(), screen.getByRole("heading", { name: "Content" }))).toBe(true);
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

  it("is the one source of Hide done for the list and the drawer, hidden for a new user", async () => {
    renderShell("/", vi.fn(), [], { children: <PrefsProbe /> });
    expect(screen.getByTestId("probe-hide-done")).toHaveTextContent("true");
    await userEvent.click(screen.getByTestId("bell"));
    expect(screen.getByTestId("toggle-hideDone")).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(screen.getByTestId("toggle-hideDone"));
    expect(screen.getByTestId("probe-hide-done")).toHaveTextContent("false");
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null")).toMatchObject({ hideDone: false });

    await userEvent.click(screen.getByRole("button", { name: "probe toggle" }));
    expect(screen.getByTestId("probe-hide-done")).toHaveTextContent("true");
    expect(screen.getByTestId("toggle-hideDone")).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement).not.toHaveAttribute("data-hide-done");
  });

  it("keeps a stored Hide done choice of showing done todos", () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ hideDone: false, focus: false, compact: false }));
    renderShell("/", vi.fn(), [], { children: <PrefsProbe /> });
    expect(screen.getByTestId("probe-hide-done")).toHaveTextContent("false");
  });

  it("hides the band in focus mode and brings it back", async () => {
    renderShell("/");
    await userEvent.click(screen.getByTestId("bell"));
    await userEvent.click(screen.getByTestId("toggle-focus"));
    expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
    await userEvent.click(screen.getByTestId("toggle-focus"));
    expect(band()).toBeInTheDocument();
  });

  it("is always the signed-in workspace: the full rail, the band and the page, and no signed-out card", () => {
    renderShell("/settings");
    expect(document.querySelector(".desk")?.className).not.toMatch(/desk-auth|wp-dusk/);
    expect(screen.getByRole("main")).toHaveClass("main");
    expect(screen.getByRole("main")).not.toHaveClass("auth-card");
    expect(screen.getByRole("link", { name: "qa-happy-2711 home" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeInTheDocument();
    for (const testId of ["bell", "appearance-toggle", "logout", "rail-clock", "breadcrumb"]) expect(screen.getByTestId(testId)).toBeInTheDocument();
    expect(band()).toBeInTheDocument();
  });

  it("fades the workspace in with a class on the desk, and keeps the drawer classes beside it", async () => {
    renderShell("/");
    const desk = document.querySelector(".desk");
    expect(desk).toHaveClass("desk-enter", "drawerClosed");
    await userEvent.click(screen.getByTestId("bell"));
    expect(desk).toHaveClass("desk-enter", "drawerOpen");
  });

  it("puts focus on the main landmark on arrival, the target of the skip link", () => {
    renderShell("/settings");
    expect(screen.getByRole("main")).toHaveFocus();
    expect(document.querySelectorAll("#main")).toHaveLength(1);
  });

  it("leaves focus where it is when something already has it on arrival", () => {
    const outside = document.createElement("button");
    document.body.append(outside);
    outside.focus();
    renderShell("/settings");
    expect(outside).toHaveFocus();
    expect(screen.getByRole("main")).not.toHaveFocus();
    outside.remove();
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
