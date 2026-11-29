import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Rail, type RailItem, type RailProps } from "./Rail";

const ITEMS: RailItem[] = [
  { href: "/", label: "List" },
  { href: "/board", label: "Board" },
  { href: "/timeline", label: "Timeline" },
  { href: "/progress", label: "Progress" },
  { href: "/shared", label: "Shared with me" },
  { href: "/profile", label: "Profile" },
  { href: "/settings", label: "Settings" },
  { href: "/help", label: "Help" },
];

const isActive = (href: string, location: string) => (href === "/" ? location === "/" : location === href || location.startsWith(`${href}/`));

function renderRail(over: Partial<RailProps> & { path?: string } = {}) {
  const { path = "/", ...props } = over;
  const { hook } = memoryLocation({ path });
  const handlers = { onBell: vi.fn(), onMenu: vi.fn(), onSignOut: vi.fn() };
  const { unmount } = render(
    <Router hook={hook}>
      <Rail
        items={ITEMS}
        location={path}
        isActive={isActive}
        title="List"
        overdueCount={0}
        signedIn
        unread={0}
        drawerOpen={false}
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

afterEach(() => {
  vi.useRealTimers();
});

describe("Rail", () => {
  it("renders nothing when signed out", () => {
    renderRail({ signedIn: false });
    expect(screen.queryByTestId("rail")).toBeNull();
    expect(screen.queryByRole("link", { name: "qa-happy-2711 home" })).toBeNull();
  });

  it("links the star home and keeps the Primary landmark anchors", () => {
    renderRail();
    expect(screen.getByRole("link", { name: "qa-happy-2711 home" })).toHaveAttribute("href", "/");
    expect(nav()).toHaveAttribute("data-tour", "view-switcher");
    expect(nav()).toBe(screen.getByTestId("view-switcher"));
  });

  it("puts the first four items in the pill and the rest after the dots", () => {
    renderRail({ path: "/board" });
    const pill = nav().querySelector(".rail-pill") as HTMLElement;
    expect(within(pill).getAllByRole("link").map((l) => l.getAttribute("aria-label"))).toEqual(["List", "Board", "Timeline", "Progress"]);
    const more = nav().querySelector(".rail-more") as HTMLElement;
    expect(within(more).getAllByRole("link").map((l) => l.getAttribute("aria-label"))).toEqual(["Shared with me", "Profile", "Settings", "Help"]);
    expect(within(more).getByRole("link", { name: "Profile" })).toHaveAttribute("href", "/profile");
    expect(screen.getByRole("link", { name: "Board" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "List" })).not.toHaveAttribute("aria-current");
  });

  it("marks a secondary link current and leaves the pill unmarked", () => {
    renderRail({ path: "/settings", title: "Settings" });
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
    expect(nav().querySelectorAll(".rail-pill [aria-current]")).toHaveLength(0);
    const links = within(nav()).getAllByRole("link");
    expect(links.at(-1)).toHaveAccessibleName("Help");
  });

  it("draws three hidden dots and lights the first only on one of the four views", () => {
    const { unmount } = renderRail({ path: "/timeline", title: "Timeline" });
    const dots = () => nav().querySelectorAll(".rail-dots i");
    expect(nav().querySelector(".rail-dots")).toHaveAttribute("aria-hidden", "true");
    expect(dots()).toHaveLength(3);
    expect(dots()[0]).toHaveClass("on");
    expect(dots()[1]).not.toHaveClass("on");
    unmount();
    renderRail({ path: "/profile" });
    expect(nav().querySelector(".rail-dots i.on")).toBeNull();
  });

  it("badges List with the overdue count and names it for screen readers", () => {
    renderRail({ overdueCount: 3 });
    const list = screen.getByRole("link", { name: "List, 3 overdue" });
    expect(list.querySelector(".rail-overdue")).toHaveTextContent("3");
    expect(list.querySelector(".rail-overdue")).toHaveAttribute("aria-hidden", "true");
  });

  it("has no badge and a plain List name when nothing is overdue", () => {
    renderRail({ overdueCount: 0 });
    expect(screen.getByRole("link", { name: "List" }).querySelector(".rail-overdue")).toBeNull();
  });

  it("shows the vertical label as qa-happy and the page title", () => {
    renderRail({ path: "/board", title: "Board" });
    const label = screen.getByText("qa-happy · Board");
    expect(label).toHaveAttribute("aria-hidden", "true");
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

  it("shows the bell with an unread dot and opens the drawer", async () => {
    const { onBell } = renderRail({ unread: 2, drawerOpen: true });
    const bell = screen.getByRole("button", { name: "Notifications, 2 unread" });
    expect(bell).toBe(screen.getByTestId("bell"));
    expect(bell).toHaveAttribute("aria-controls", "shell-drawer");
    expect(bell).toHaveAttribute("aria-expanded", "true");
    expect(bell).toHaveClass("rail-ctl-on");
    expect(screen.getByTestId("bell-dot")).toBeInTheDocument();
    await userEvent.click(bell);
    expect(onBell).toHaveBeenCalledTimes(1);
  });

  it("omits the unread dot when everything is read", () => {
    renderRail({ unread: 0 });
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.queryByTestId("bell-dot")).toBeNull();
  });

  it("shows a stacked HH and MM clock that ticks every 30 seconds", () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 28, 11, 6, 50) });
    renderRail();
    const clock = screen.getByTestId("rail-clock");
    expect(clock).toHaveAttribute("aria-label", expect.stringMatching(/28, 11:06$/));
    expect([...clock.querySelectorAll("span")].map((s) => s.textContent)).toEqual(["11", "06"]);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(clock).toHaveAttribute("aria-label", expect.stringMatching(/28, 11:07$/));
    expect([...clock.querySelectorAll("span")].map((s) => s.textContent)).toEqual(["11", "07"]);
  });
});

describe("Rail under 900px", () => {
  it("keeps a menu toggle that reports and flips the secondary links", async () => {
    const { onMenu } = renderRail({ menuOpen: false });
    const toggle = screen.getByTestId("menu-toggle");
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).toHaveAccessibleName("Open menu");
    expect(toggle).toHaveAttribute("aria-controls", "rail-more");
    expect(nav().querySelector("#rail-more")).toHaveAttribute("data-open", "false");
    await userEvent.click(toggle);
    expect(onMenu).toHaveBeenCalledTimes(1);
  });

  it("marks the secondary links open when the menu is open", () => {
    renderRail({ menuOpen: true });
    expect(screen.getByTestId("menu-toggle")).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("menu-toggle")).toHaveAccessibleName("Close menu");
    expect(nav().querySelector("#rail-more")).toHaveAttribute("data-open", "true");
  });

  it("hides dots, label and clock and turns the pill horizontal in CSS", async () => {
    const css = (await import("./rail.css?raw")).default;
    const media = css.slice(css.indexOf("@media (max-width: 899px)"));
    expect(media).toMatch(/\.rail \.rail-dots,\s*\.rail \.rail-vt,\s*\.rail \.rail-clock\s*{\s*display: none;/);
    expect(media).toMatch(/\.rail \.rail-pill\s*{\s*flex-direction: row;/);
    expect(media).toMatch(/\.rail \.rail-more\[data-open="true"\]\s*{\s*display: flex;/);
  });
});
