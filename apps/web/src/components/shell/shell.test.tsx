import { act, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DueTodo } from "@/lib/api";
import { APPEARANCE_HEADING_ID, Drawer, deriveNotifications, PREFS_KEY, useShellPrefs, type Notification, type ShellPrefs } from "./Drawer";
import { todayStats } from "./TodayDashboard";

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

  it("words each one as overdue or due today, keeps the day count and the id format", () => {
    const out = deriveNotifications(
      [
        todo({ id: "t", title: "Ship", dueDate: "2026-06-15" }),
        todo({ id: "a", title: "Pay rent", dueDate: "2026-06-13" }),
        todo({ id: "b", title: "Call", dueDate: "2026-06-14" }),
      ],
      now,
    );
    expect(out.map((n) => [n.id, n.text, n.days])).toEqual([
      ["overdue:a:2026-06-13", "Pay rent is overdue", 2],
      ["overdue:b:2026-06-14", "Call is overdue", 1],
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
  const overdue: Notification = { id: "overdue:a:2026-06-13", kind: "overdue", todoId: "a", title: "Pay rent", days: 2, text: "Pay rent is overdue" };
  const today: Notification = { id: "today:t:2026-06-15", kind: "today", todoId: "t", title: "Ship", days: 0, text: "Ship is due today" };

  /** Stands in for the Appearance panel the shell mounts in the slot. */
  const slot = (
    <section role="group" aria-label="Appearance">
      <h2 id={APPEARANCE_HEADING_ID} tabIndex={-1}>
        Appearance
      </h2>
      <button type="button">inside the slot</button>
    </section>
  );

  function drawerProps(over: Partial<Parameters<typeof Drawer>[0]> = {}) {
    return { open: true, onClose: vi.fn(), notifications: [], onRead: vi.fn(), onClear: vi.fn(), prefs, onTogglePref: vi.fn(), ...over };
  }

  function renderDrawer(over: Partial<Parameters<typeof Drawer>[0]> = {}) {
    const props = drawerProps(over);
    const view = render(<Drawer {...props}>{slot}</Drawer>);
    return { ...props, view };
  }

  beforeEach(() => {
    window.history.replaceState({}, "", "/");
  });

  it("shows an empty state and the quick toggles on the Notifications tab, and not the slot", async () => {
    const { onTogglePref } = renderDrawer();
    expect(screen.getByText(/all caught up/)).toBeInTheDocument();
    expect(screen.queryByText("inside the slot")).toBeNull();
    await userEvent.click(screen.getByTestId("toggle-compact"));
    expect(onTogglePref).toHaveBeenCalledWith("compact");
  });

  it("renders nothing while closed", () => {
    renderDrawer({ open: false });
    expect(screen.queryByTestId("drawer")).toBeNull();
  });

  it("is a non-modal dialog named for the Settings locator on the Notifications tab", () => {
    renderDrawer();
    const dialog = screen.getByRole("dialog", { name: "Notifications and quick settings" });
    expect(dialog).toHaveAttribute("id", "shell-drawer");
    expect(dialog).toHaveAttribute("aria-modal", "false");
    expect(dialog).toHaveAccessibleName(/settings/i);
    expect(dialog).toHaveFocus();
  });

  it("is named Appearance settings on the Appearance tab, and its group is still named exactly Appearance", () => {
    renderDrawer({ tab: "appearance" });
    const dialog = screen.getByRole("dialog", { name: "Appearance settings" });
    expect(dialog).toHaveAttribute("aria-modal", "false");
    expect(dialog).toHaveAccessibleName(/settings/i);
    expect(within(dialog).getByRole("group", { name: "Appearance" })).toBeInTheDocument();
  });

  it("shows Notifications and Quick toggles on the bell tab and only the slot on the Appearance tab", () => {
    const { view, ...props } = renderDrawer();
    expect(screen.getByRole("region", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Quick toggles" })).toBeInTheDocument();

    view.rerender(
      <Drawer {...props} tab="appearance">
        {slot}
      </Drawer>,
    );
    expect(screen.getByText("inside the slot")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Notifications" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Quick toggles" })).toBeNull();
    expect(screen.queryByTestId("notifications-clear")).toBeNull();

    view.rerender(
      <Drawer {...props} tab="notes">
        {slot}
      </Drawer>,
    );
    expect(screen.queryByText("inside the slot")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Notifications and quick settings" })).toBeInTheDocument();
  });

  it("focuses the dialog on the bell tab and the Appearance heading on the Appearance tab", () => {
    const { view, ...props } = renderDrawer();
    expect(screen.getByTestId("drawer")).toHaveFocus();
    view.rerender(
      <Drawer {...props} tab="appearance">
        {slot}
      </Drawer>,
    );
    expect(screen.getByRole("heading", { name: "Appearance" })).toHaveFocus();
    view.rerender(
      <Drawer {...props} tab="notes">
        {slot}
      </Drawer>,
    );
    expect(screen.getByTestId("drawer")).toHaveFocus();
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
        <Drawer {...drawerProps({ tab: "appearance" })}>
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
    const view = render(<Drawer {...drawerProps()} />);
    expect(screen.getByTestId("drawer")).toHaveFocus();
    view.unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it("closes the Todo details panel when it opens, and keeps focus", async () => {
    window.history.replaceState({}, "", "/board?todo=abc&view=week");
    const row = document.createElement("button");
    row.dataset.openTodo = "abc";
    document.body.append(row);
    renderDrawer();
    expect(window.location.search).toBe("?view=week");
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });
    expect(screen.getByTestId("drawer")).toHaveFocus();
    row.remove();
  });

  it("closes the Todo details panel when the Appearance tab opens over the bell tab", () => {
    const { view, ...props } = renderDrawer();
    act(() => window.history.pushState({}, "", "/?todo=abc"));
    view.rerender(
      <Drawer {...props} tab="appearance">
        {slot}
      </Drawer>,
    );
    expect(window.location.search).toBe("");
  });

  it("leaves the address alone when no Todo panel is open", () => {
    window.history.replaceState({}, "", "/board?view=week");
    renderDrawer();
    expect(window.location.search).toBe("?view=week");
  });

  it("lists notifications in a region as plain text rows with the read handler", async () => {
    const { onRead, onClear } = renderDrawer({ notifications: [overdue, today] });
    const region = screen.getByRole("region", { name: "Notifications" });
    const late = within(region).getByTestId(`notification-${overdue.id}`);
    const due = within(region).getByTestId(`notification-${today.id}`);
    expect(late).toHaveAccessibleName("Pay rent is overdue");
    expect(due).toHaveAccessibleName("Ship is due today");
    expect(late.querySelector("strong")).toBeNull();
    expect(within(late).queryByText("2d")).toBeNull();
    expect(within(due).queryByText("Today")).toBeNull();
    await userEvent.click(late);
    expect(onRead).toHaveBeenCalledWith(overdue.id);
    await userEvent.click(screen.getByTestId("notifications-clear"));
    expect(onClear).toHaveBeenCalledOnce();
  });

  it("disables Clear when there is nothing to clear", () => {
    renderDrawer();
    expect(screen.getByTestId("notifications-clear")).toBeDisabled();
  });

  it("has exactly three quick toggles, Hide done, Focus and Compact, as pressed buttons, and Blur is not one of them", () => {
    renderDrawer({ prefs: { hideDone: true, focus: false, compact: false } });
    const group = screen.getByRole("group", { name: "Quick toggles" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual(["Hide done", "Focus", "Compact"]);
    expect(within(group).getByRole("button", { name: "Hide done" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "Focus" })).toHaveAttribute("aria-pressed", "false");
    expect(within(group).getByRole("button", { name: "Compact" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("switch")).toBeNull();
    expect(screen.queryByTestId("toggle-blur")).toBeNull();
  });

  it("reads Hide done from the preferences and writes it back through togglePref", async () => {
    const { onTogglePref, view, ...props } = renderDrawer();
    expect(screen.getByTestId("toggle-hideDone")).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(screen.getByTestId("toggle-hideDone"));
    expect(onTogglePref).toHaveBeenCalledTimes(1);
    expect(onTogglePref).toHaveBeenCalledWith("hideDone");
    view.rerender(<Drawer {...props} onTogglePref={onTogglePref} prefs={{ hideDone: true, focus: false, compact: false }} />);
    expect(screen.getByTestId("toggle-hideDone")).toHaveAttribute("aria-pressed", "true");
  });

  it("writes Focus and Compact through togglePref too", async () => {
    const { onTogglePref } = renderDrawer();
    await userEvent.click(screen.getByTestId("toggle-focus"));
    await userEvent.click(screen.getByTestId("toggle-compact"));
    expect(onTogglePref).toHaveBeenCalledTimes(2);
    expect(onTogglePref).toHaveBeenNthCalledWith(1, "focus");
    expect(onTogglePref).toHaveBeenNthCalledWith(2, "compact");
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
