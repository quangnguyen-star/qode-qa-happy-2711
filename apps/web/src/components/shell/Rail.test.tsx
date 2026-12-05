import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRef } from "react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Rail, type RailItem, type RailProps } from "./Rail";

const ITEMS: RailItem[] = [
  { href: "/", label: "Todos", icon: "checklist" },
  { href: "/progress", label: "Progress", icon: "trending_up" },
  { href: "/shared", label: "Shared with me", icon: "group" },
  { href: "/settings", label: "Settings", icon: "hub" },
  { href: "/help", label: "Help", icon: "help" },
];

const TODO_VIEWS = ["/", "/board", "/timeline"];

// Todos is current on all three todo views, as AppShell decides it.
const isActive = (href: string, location: string) =>
  TODO_VIEWS.includes(href) ? TODO_VIEWS.includes(location) : location === href || location.startsWith(`${href}/`);

const ADA = { displayName: "Ada", email: "a@example.com" };

function renderRail(over: Partial<RailProps> & { path?: string } = {}) {
  const { path = "/", ...props } = over;
  const { hook } = memoryLocation({ path });
  const handlers = { onBell: vi.fn(), onAppearance: vi.fn(), onMenu: vi.fn(), onSignOut: vi.fn() };
  const { unmount } = render(
    <Router hook={hook}>
      <Rail
        items={ITEMS}
        location={path}
        isActive={isActive}
        user={ADA}
        unread={0}
        drawerTab={null}
        bellRef={createRef<HTMLButtonElement>()}
        menuOpen={false}
        signingOut={false}
        {...handlers}
        {...props}
      />
    </Router>,
  );
  return { ...handlers, unmount };
}

const nav = () => screen.getByRole("navigation", { name: "Primary" });
const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

// The stylesheet is read as plain text: a ?raw import is processed away under this test setup.
const railCss = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "rail.css"), "utf8");

afterEach(() => {
  vi.useRealTimers();
});

describe("Rail", () => {
  it("is the Rail landmark and has no signed-out variant: the logo is always the home link", () => {
    renderRail();
    const rail = screen.getByTestId("rail");
    expect(rail).toHaveAccessibleName("Rail");
    expect(within(rail).queryByRole("img", { name: "qa-happy-2711" })).toBeNull();
    expect(within(rail).getByRole("link", { name: "qa-happy-2711 home" })).toBeInTheDocument();
  });

  it("draws the logo as the design's inline mark, not an icon-font glyph", () => {
    renderRail();
    const home = screen.getByRole("link", { name: "qa-happy-2711 home" });
    const mark = within(home).getByTestId("rail-mark");
    expect(mark.tagName.toLowerCase()).toBe("svg");
    expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(mark.querySelectorAll("path")).toHaveLength(8);
    expect(mark.querySelectorAll("circle")).toHaveLength(2);
    expect(mark.querySelectorAll("rect")).toHaveLength(2);
    expect(home.textContent).toBe("");
  });

  it("links the logo home and keeps the Primary landmark anchor for the tour", () => {
    renderRail();
    expect(screen.getByRole("link", { name: "qa-happy-2711 home" })).toHaveAttribute("href", "/");
    expect(nav()).toHaveAttribute("data-tour", "view-switcher");
  });

  it("holds Todos, Progress, Shared with me, Settings and Help in the Primary nav, as links", () => {
    renderRail();
    const links = within(nav()).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("aria-label"))).toEqual(["Todos", "Progress", "Shared with me", "Settings", "Help"]);
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/", "/progress", "/shared", "/settings", "/help"]);
    expect(links.map((l) => l.getAttribute("title"))).toEqual(["Todos", "Progress", "Shared with me", "Settings", "Help"]);
    for (const left of ["Board", "Timeline", "Profile"]) expect(within(nav()).queryByRole("link", { name: left })).toBeNull();
    expect(nav().querySelector(".rail-dots, #rail-more")).toBeNull();
  });

  it.each(["/", "/board", "/timeline"])("marks Todos current on %s and nothing else", (path) => {
    renderRail({ path });
    expect(screen.getByRole("link", { name: "Todos" })).toHaveAttribute("aria-current", "page");
    expect(nav().querySelectorAll("[aria-current]")).toHaveLength(1);
  });

  it("marks another page current and leaves Todos unmarked", () => {
    renderRail({ path: "/settings" });
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Todos" })).not.toHaveAttribute("aria-current");
  });

  it("follows the href it is given for Todos, so the link can return to the last todo view", () => {
    renderRail({ path: "/progress", items: [{ ...ITEMS[0], href: "/timeline" }, ...ITEMS.slice(1)] });
    expect(screen.getByRole("link", { name: "Todos" })).toHaveAttribute("href", "/timeline");
  });

  it("badges Todos with the overdue count and names it for screen readers", () => {
    renderRail({ items: [{ ...ITEMS[0], overdue: 3 }, ...ITEMS.slice(1)] });
    const todos = screen.getByRole("link", { name: "Todos, 3 overdue" });
    expect(todos.querySelector(".rail-overdue")).toHaveTextContent("3");
    expect(todos.querySelector(".rail-overdue")).toHaveAttribute("aria-hidden", "true");
  });

  it("has no badge and a plain Todos name when nothing is overdue", () => {
    renderRail({ items: [{ ...ITEMS[0], overdue: 0 }, ...ITEMS.slice(1)] });
    expect(screen.getByRole("link", { name: "Todos" }).querySelector(".rail-overdue")).toBeNull();
  });

  it("shows the vertical label as the app name, hidden from screen readers", () => {
    renderRail();
    expect(screen.getByText("qa-happy-2711")).toHaveAttribute("aria-hidden", "true");
  });

  it("signs out and disables the button while signing out", async () => {
    const { onSignOut } = renderRail();
    await userEvent.click(screen.getByTestId("logout"));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Sign out" })).toBe(screen.getByTestId("logout"));
  });

  it("disables sign out while it is in flight", () => {
    renderRail({ signingOut: true });
    expect(screen.getByTestId("logout")).toBeDisabled();
  });

  it("has an Appearance button that reports its tab and opens it", async () => {
    const { onAppearance, unmount } = renderRail({ drawerTab: "appearance" });
    const button = screen.getByRole("button", { name: "Appearance" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveAttribute("aria-controls", "shell-drawer");
    await userEvent.click(button);
    expect(onAppearance).toHaveBeenCalledTimes(1);
    unmount();
    renderRail({ drawerTab: "notes" });
    expect(screen.getByRole("button", { name: "Appearance" })).toHaveAttribute("aria-expanded", "false");
  });

  it("shows the bell with an unread dot and opens the Notifications tab", async () => {
    const { onBell, onAppearance } = renderRail({ unread: 2, drawerTab: "notes" });
    const bell = screen.getByRole("button", { name: "Notifications, 2 unread" });
    expect(bell).toBe(screen.getByTestId("bell"));
    expect(bell).toHaveAttribute("aria-controls", "shell-drawer");
    expect(bell).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Appearance" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByTestId("bell-dot")).toBeInTheDocument();
    await userEvent.click(bell);
    expect(onBell).toHaveBeenCalledTimes(1);
    expect(onAppearance).not.toHaveBeenCalled();
  });

  it("leaves the bell collapsed while the Appearance tab is the open one", () => {
    renderRail({ drawerTab: "appearance" });
    expect(screen.getByTestId("bell")).toHaveAttribute("aria-expanded", "false");
  });

  it("omits the unread dot when everything is read", () => {
    renderRail({ unread: 0 });
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.queryByTestId("bell-dot")).toBeNull();
  });

  it("ends in an avatar link to the profile, named for the user", () => {
    renderRail();
    const avatar = screen.getByRole("link", { name: "Profile, Ada" });
    expect(avatar).toHaveAttribute("href", "/profile");
    expect(avatar).toHaveAttribute("title", "Profile");
    expect(avatar).toHaveTextContent("A");
    expect(avatar).not.toHaveAttribute("aria-current");
    expect(within(nav()).queryByRole("link", { name: /^Profile/ })).toBeNull();
  });

  it("marks the avatar current on the profile page", () => {
    renderRail({ path: "/profile" });
    expect(screen.getByRole("link", { name: "Profile, Ada" })).toHaveAttribute("aria-current", "page");
  });

  it("falls back to the email, then to a question mark, for the avatar", () => {
    const { unmount } = renderRail({ user: { displayName: null, email: "zed@example.com" } });
    expect(screen.getByRole("link", { name: "Profile, zed@example.com" })).toHaveTextContent("Z");
    unmount();
    renderRail({ user: { displayName: null, email: "" } });
    expect(screen.getByRole("link", { name: "Profile" })).toHaveTextContent("?");
  });

  it("lays the controls out top to bottom as the design does", () => {
    renderRail();
    const order = [
      screen.getByRole("link", { name: "qa-happy-2711 home" }),
      screen.getByTestId("menu-toggle"),
      nav(),
      screen.getByTestId("rail-clock"),
      screen.getByRole("button", { name: "Appearance" }),
      screen.getByTestId("bell"),
      screen.getByRole("link", { name: "Profile, Ada" }),
      screen.getByTestId("logout"),
    ];
    for (let i = 1; i < order.length; i += 1) expect(follows(order[i - 1], order[i]), `${i}`).toBe(true);
  });

  it("shows a stacked HH and MM clock, named by the time, that ticks every 30 seconds", () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 28, 11, 6, 50) });
    renderRail();
    const clock = screen.getByTestId("rail-clock");
    expect(clock).toHaveAttribute("aria-label", "11:06");
    expect([...clock.querySelectorAll("span")].map((s) => s.textContent)).toEqual(["11", "06"]);
    expect(clock.querySelector("svg")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(clock).toHaveAttribute("aria-label", "11:07");
    expect([...clock.querySelectorAll("span")].map((s) => s.textContent)).toEqual(["11", "07"]);
  });
});

describe("Rail under 900px", () => {
  it("keeps a menu toggle that reports and flips the Primary nav", async () => {
    const { onMenu } = renderRail({ menuOpen: false });
    const toggle = screen.getByTestId("menu-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAccessibleName("Open menu");
    expect(toggle).toHaveAttribute("aria-controls", "primary-nav");
    expect(nav()).toHaveAttribute("id", "primary-nav");
    expect(nav()).toHaveAttribute("data-open", "false");
    await userEvent.click(toggle);
    expect(onMenu).toHaveBeenCalledTimes(1);
  });

  it("marks the nav open when the menu is open", () => {
    renderRail({ menuOpen: true });
    expect(screen.getByTestId("menu-toggle")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("menu-toggle")).toHaveAccessibleName("Close menu");
    expect(nav()).toHaveAttribute("data-open", "true");
  });

  it("turns the rail into a top row, closes the nav behind the toggle and hides the label and clock in CSS", () => {
    const media = railCss.slice(railCss.indexOf("@media (max-width: 899px)"));
    expect(media).toMatch(/aside\.rail\s*{\s*flex-direction: row;\s*flex-wrap: wrap;\s*width: auto;\s*padding: 4px 8px;/);
    expect(media).toMatch(/border-bottom: 1px solid var\(--border\)/);
    expect(media).toMatch(/\.rail \.rail-menu-toggle\s*{\s*display: inline-flex;/);
    expect(media).toMatch(/\.rail \.rail-pill\s*{\s*display: none;/);
    expect(media).toMatch(/\.rail \.rail-pill\[data-open="true"\]\s*{\s*display: flex;\s*flex-direction: row;\s*flex-wrap: wrap;\s*order: 10;\s*width: 100%;/);
    expect(media).toMatch(/\.rail \.rail-label,\s*\.rail \.rail-clock\s*{\s*display: none;/);
  });
});

describe("rail.css", () => {
  it("is the design's 56px transparent column with a 34px nav pill and 44px controls", () => {
    expect(railCss).toMatch(/aside\.rail\s*{[^}]*width: 56px;[^}]*padding: 12px 0 14px;[^}]*background: transparent;/);
    expect(railCss).toMatch(/\.rail \.rail-pill-btn\s*{\s*width: 34px;\s*height: 34px;/);
    expect(railCss).toMatch(/\.rail \.rail-ctl\s*{\s*width: 44px;\s*height: 44px;/);
    expect(railCss).toMatch(/\.rail \.rail-home\s*{[^}]*width: 36px;[^}]*height: 36px;[^}]*border-radius: 12px;/);
    expect(railCss).toMatch(/\.rail \.rail-home\s*{[^}]*background: linear-gradient\(\s*160deg,[^}]*inset 0 -2px 0 color-mix\(in srgb, black 12%, transparent\);/);
  });

  it("scrolls the rail only on a desktop window shorter than 560px", () => {
    expect(railCss).toMatch(/@media \(min-width: 900px\) and \(max-height: 560px\)\s*{\s*aside\.rail\s*{\s*overflow-x: hidden;\s*overflow-y: auto;/);
    expect(railCss.slice(0, railCss.indexOf("@media")).match(/overflow-y: auto/)).toBeNull();
  });

  it("drops the short-window label and clock at the design's heights, on desktop only", () => {
    expect(railCss).toMatch(/@media \(min-width: 900px\) and \(max-height: 720px\)\s*{\s*\.rail \.rail-label\s*{\s*display: none;/);
    expect(railCss).toMatch(/@media \(min-width: 900px\) and \(max-height: 600px\)\s*{\s*\.rail \.rail-clock\s*{\s*display: none;[^@]*gap: 6px;/);
  });
});
