import { act, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE } from "@/lib/appearance";
import type { DueTodo } from "@/lib/api";
import { Drawer, deriveNotifications, PREFS_KEY, useShellPrefs, type Notification, type ShellPrefs } from "./Drawer";
import { todayStats } from "./TodayDashboard";

const appearance = { appearance: { ...DEFAULT_APPEARANCE }, setBlur: vi.fn() };

vi.mock("@/hooks/useAppearance", () => ({ useAppearance: () => appearance }));

const todo = (over: Partial<DueTodo>) => ({ id: "x", title: "T", done: false, dueDate: null, position: 1, ...over }) as DueTodo;
const now = new Date("2026-06-15T12:00:00");

describe("deriveNotifications", () => {
  it("lists overdue before due-today and skips done or later todos", () => {
    const out = deriveNotifications(
      [
        todo({ id: "t", dueDate: "2026-06-15" }),
        todo({ id: "o", dueDate: "2026-06-01" }),
        todo({ id: "d", dueDate: "2026-06-01", done: true }),
        todo({ id: "f", dueDate: "2026-07-01" }),
      ],
      now,
    );
    expect(out.map((n) => n.todoId)).toEqual(["o", "t"]);
  });

  it("words each one by how late it is and keeps the id format", () => {
    const out = deriveNotifications(
      [
        todo({ id: "t", title: "Ship", dueDate: "2026-06-15" }),
        todo({ id: "a", title: "Pay rent", dueDate: "2026-06-13" }),
        todo({ id: "b", title: "Call", dueDate: "2026-06-14" }),
      ],
      now,
    );
    expect(out.map((n) => [n.id, n.text, n.days])).toEqual([
      ["overdue:a:2026-06-13", "Pay rent is 2 days overdue", 2],
      ["overdue:b:2026-06-14", "Call is 1 day overdue", 1],
      ["today:t:2026-06-15", "Ship is due today", 0],
    ]);
  });
});

describe("todayStats", () => {
  it("counts overdue, due today and effort left", () => {
    const s = todayStats(
      [
        todo({ id: "o", dueDate: "2026-06-01", effortHours: 2 }),
        todo({ id: "t", dueDate: "2026-06-15", effortHours: 1 }),
        todo({ id: "d", done: true, effortHours: 5 }),
      ],
      now,
    );
    expect(s).toMatchObject({ overdue: 1, dueToday: 1, effortLeft: 3, done: 1, total: 3 });
  });
});

describe("Drawer", () => {
  const prefs: ShellPrefs = { hideDone: false, focus: false, compact: false };
  const overdue: Notification = { id: "overdue:a:2026-06-13", kind: "overdue", todoId: "a", title: "Pay rent", days: 2, text: "Pay rent is 2 days overdue" };
  const today: Notification = { id: "today:t:2026-06-15", kind: "today", todoId: "t", title: "Ship", days: 0, text: "Ship is due today" };

  function renderDrawer(over: Partial<Parameters<typeof Drawer>[0]> = {}) {
    const props = { open: true, onClose: vi.fn(), notifications: [], onRead: vi.fn(), onClear: vi.fn(), prefs, onTogglePref: vi.fn(), ...over };
    render(
      <Drawer {...props}>
        <p>slot content</p>
      </Drawer>,
    );
    return props;
  }

  beforeEach(() => {
    appearance.appearance = { ...DEFAULT_APPEARANCE };
    appearance.setBlur.mockReset();
  });

  it("renders the slot, toggles and an empty state", async () => {
    const { onTogglePref } = renderDrawer();
    expect(screen.getByText("slot content")).toBeInTheDocument();
    expect(screen.getByText(/all caught up/)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("toggle-compact"));
    expect(onTogglePref).toHaveBeenCalledWith("compact");
  });

  it("renders nothing while closed", () => {
    renderDrawer({ open: false });
    expect(screen.queryByTestId("drawer")).toBeNull();
  });

  it("is a non-modal dialog named for the Settings locator", () => {
    renderDrawer();
    const dialog = screen.getByRole("dialog", { name: "Notifications and settings" });
    expect(dialog).toHaveAttribute("id", "shell-drawer");
    expect(dialog).toHaveAttribute("aria-modal", "false");
    expect(dialog).toHaveFocus();
  });

  it("closes on Escape and from the Close drawer button, which never matches the Notifications locator", async () => {
    const { onClose } = renderDrawer();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Close drawer" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(screen.queryAllByRole("button", { name: /Notifications/ })).toHaveLength(0);
  });

  it("does not trap focus: Tab from the last control leaves the column", async () => {
    render(
      <>
        <Drawer open onClose={vi.fn()} notifications={[]} onRead={vi.fn()} onClear={vi.fn()} prefs={prefs} onTogglePref={vi.fn()}>
          <button type="button">last in column</button>
        </Drawer>
        <button type="button">after the column</button>
      </>,
    );
    screen.getByText("last in column").focus();
    await userEvent.tab();
    expect(screen.getByText("after the column")).toHaveFocus();
  });

  it("gives focus back to the opener when it closes", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const view = render(
      <Drawer open onClose={vi.fn()} notifications={[]} onRead={vi.fn()} onClear={vi.fn()} prefs={prefs} onTogglePref={vi.fn()} />,
    );
    expect(screen.getByTestId("drawer")).toHaveFocus();
    view.unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("lists notifications in a region with the day count, Today marker and read handler", async () => {
    const { onRead, onClear } = renderDrawer({ notifications: [overdue, today] });
    const region = screen.getByRole("region", { name: "Notifications" });
    const late = within(region).getByTestId(`notification-${overdue.id}`);
    const due = within(region).getByTestId(`notification-${today.id}`);
    expect(late).toHaveAccessibleName("Pay rent is 2 days overdue");
    expect(late.querySelector("strong")).toHaveTextContent("Pay rent");
    expect(within(late).getByText("2d")).toBeInTheDocument();
    expect(due).toHaveAccessibleName("Ship is due today");
    expect(within(due).getByText("Today")).toBeInTheDocument();
    await userEvent.click(late);
    expect(onRead).toHaveBeenCalledWith(overdue.id);
    await userEvent.click(screen.getByTestId("notifications-clear"));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("disables Clear when there is nothing to clear", () => {
    renderDrawer();
    expect(screen.getByTestId("notifications-clear")).toBeDisabled();
  });

  it("shows the four quick toggles, three as pressed buttons and Blur as a switch", () => {
    renderDrawer({ prefs: { hideDone: true, focus: false, compact: false } });
    const group = screen.getByRole("group", { name: "Quick toggles" });
    expect(within(group).getAllByRole("button")).toHaveLength(3);
    expect(within(group).getByTestId("toggle-hideDone")).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "Focus mode" })).toHaveAttribute("aria-pressed", "false");
    expect(within(group).getByTestId("toggle-compact")).toHaveAttribute("aria-pressed", "false");
    const blur = within(group).getByRole("switch", { name: "Blur" });
    expect(blur).toHaveAttribute("data-testid", "toggle-blur");
    expect(blur).toHaveAttribute("aria-checked", "true");
    expect(blur).not.toHaveAttribute("aria-pressed");
  });

  it("binds Blur to the shared appearance store, not to the local preferences", async () => {
    const { onTogglePref } = renderDrawer();
    await userEvent.click(screen.getByRole("switch", { name: "Blur" }));
    expect(appearance.setBlur).toHaveBeenCalledWith(false);
    expect(onTogglePref).not.toHaveBeenCalled();
  });

  it("shows Blur off and turns it back on", async () => {
    appearance.appearance = { ...DEFAULT_APPEARANCE, blur: false };
    renderDrawer();
    const blur = screen.getByRole("switch", { name: "Blur" });
    expect(blur).toHaveAttribute("aria-checked", "false");
    await userEvent.click(blur);
    expect(appearance.setBlur).toHaveBeenCalledWith(true);
  });
});

describe("useShellPrefs", () => {
  beforeEach(() => {
    localStorage.clear();
    for (const name of ["data-noblur", "data-compact", "data-focus", "data-hide-done"]) document.documentElement.removeAttribute(name);
  });

  it("ignores a stale blur key and never writes data-noblur", () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ hideDone: true, focus: false, blur: false, compact: false }));
    const { result } = renderHook(() => useShellPrefs());
    expect(result.current.prefs).toEqual({ hideDone: true, focus: false, compact: false });
    expect(document.documentElement).not.toHaveAttribute("data-noblur");
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null")).toEqual({ hideDone: true, focus: false, compact: false });
  });

  it("falls back to the defaults, with done todos hidden, when the stored value is unreadable", () => {
    localStorage.setItem(PREFS_KEY, "not json");
    const { result } = renderHook(() => useShellPrefs());
    expect(result.current.prefs).toEqual({ hideDone: true, focus: false, compact: false });
  });

  it("hides done todos for a user with no stored choice and keeps a stored choice either way", () => {
    const { result, unmount } = renderHook(() => useShellPrefs());
    expect(result.current.prefs.hideDone).toBe(true);
    unmount();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ hideDone: false, focus: false, compact: false }));
    expect(renderHook(() => useShellPrefs()).result.current.prefs.hideDone).toBe(false);
  });

  it("no longer puts data-hide-done on the document", () => {
    renderHook(() => useShellPrefs());
    expect(document.documentElement).not.toHaveAttribute("data-hide-done");
  });

  it("toggles a preference onto the document and into storage", () => {
    const { result } = renderHook(() => useShellPrefs());
    act(() => result.current.toggle("compact"));
    expect(result.current.prefs.compact).toBe(true);
    expect(document.documentElement).toHaveAttribute("data-compact");
    expect(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null")).toMatchObject({ compact: true });
  });
});
