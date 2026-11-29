import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { beforeEach, expect, test, vi } from "vitest";

import { CommandPalette } from "./CommandPalette";
import { PRESETS } from "@/lib/appearance";
import { api } from "@/lib/api";
import { resetNewTodoForTests, useNewTodoRequest } from "@/lib/newTodo";
import { PALETTE_EVENT, openCommandPalette, useShortcuts } from "@/lib/useShortcuts";

const appearance = { style: "solid", wallpaper: "dusk", blur: false, seed: null, customVersion: 0 };
const setStyle = vi.fn();
const setWallpaper = vi.fn();
const setBlur = vi.fn();
vi.mock("@/hooks/useAppearance", () => ({
  useAppearance: () => ({ appearance, setStyle, setWallpaper, setMode: vi.fn(), setTheme: vi.fn(), setBlur }),
}));

const onNewTodo = vi.fn();

function Harness() {
  useShortcuts(true);
  useNewTodoRequest(onNewTodo);
  return (
    <>
      <button>opener</button>
      <CommandPalette />
    </>
  );
}

// No New todo handler registered: the palette alone, as when the user is on a page other than the list.
function PaletteOnlyHarness() {
  useShortcuts(true);
  return <CommandPalette />;
}

function LateHandler({ onRequest }: { onRequest: () => void }) {
  useNewTodoRequest(onRequest);
  return null;
}

// Mirrors LazyCommandPalette in AppShell: the palette mounts on the first open event and the shell re-fires a bare
// open event once it is mounted, so a query handed to the first event has to survive the mount.
function LazyHarness() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const mount = () => setMounted(true);
    window.addEventListener(PALETTE_EVENT, mount);
    return () => window.removeEventListener(PALETTE_EVENT, mount);
  }, []);
  useEffect(() => {
    if (mounted) openCommandPalette();
  }, [mounted]);
  return mounted ? <CommandPalette /> : null;
}

function setup(Root: () => React.ReactNode = Harness) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Root />
    </QueryClientProvider>,
  );
}

const input = () => screen.getByTestId("command-palette-input");

beforeEach(() => {
  vi.restoreAllMocks();
  setStyle.mockClear();
  setWallpaper.mockClear();
  setBlur.mockClear();
  onNewTodo.mockClear();
  resetNewTodoForTests();
});

test("Ctrl+K opens a labelled dialog and Esc closes it", async () => {
  setup();
  expect(screen.queryByRole("dialog")).toBeNull();
  await userEvent.keyboard("{Control>}k{/Control}");
  expect(screen.getByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
  expect(input()).toHaveFocus();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("is a modal dialog on the palette card, so single-key shortcuts stay blocked while it is open", () => {
  setup();
  fireEvent.keyDown(document.body, { key: "n" });
  expect(onNewTodo).toHaveBeenCalledTimes(1);
  onNewTodo.mockClear();
  act(() => openCommandPalette());
  const dialog = screen.getByRole("dialog", { name: "Command palette" });
  expect(dialog).toHaveAttribute("aria-modal", "true");
  expect(dialog).toHaveClass("modal", "palette");
  fireEvent.keyDown(document.body, { key: "n" });
  expect(onNewTodo).not.toHaveBeenCalled();
});

test("Tab keeps focus inside the dialog", async () => {
  setup();
  act(() => openCommandPalette());
  await userEvent.tab();
  expect(input()).toHaveFocus();
});

test("> lists the commands", async () => {
  setup();
  act(() => openCommandPalette());
  await userEvent.type(input(), ">");
  const labels = screen.getAllByRole("option").map((o) => o.textContent ?? "");
  for (const want of [
    "New todo",
    "Go to Board",
    "Go to Timeline",
    "Go to Progress",
    "Filter: Overdue",
    "Switch style: Solid",
    "Switch style: Glass",
    "Switch style: Material",
    "Switch style: Terminal",
    "Change wallpaper",
    "Toggle blur",
  ]) {
    expect(labels.some((l) => l.startsWith(want))).toBe(true);
  }
});

test("the New todo command opens the New todo modal and closes the palette", async () => {
  setup();
  act(() => openCommandPalette());
  await userEvent.type(input(), ">new todo");
  await userEvent.keyboard("{Enter}");
  expect(onNewTodo).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("clicking the New todo command does the same", async () => {
  setup();
  act(() => openCommandPalette());
  await userEvent.type(input(), ">");
  await userEvent.click(screen.getByTestId("palette-item-new-todo"));
  expect(onNewTodo).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a New todo request made by the palette waits for a handler that mounts later", async () => {
  setup(PaletteOnlyHarness);
  act(() => openCommandPalette());
  await userEvent.type(input(), ">new todo{Enter}");
  expect(onNewTodo).not.toHaveBeenCalled();
  const later = vi.fn();
  render(<LateHandler onRequest={later} />);
  expect(later).toHaveBeenCalledTimes(1);
});

test("arrows move the active row and Enter runs a command, then closes", async () => {
  setup();
  act(() => openCommandPalette());
  await userEvent.type(input(), ">style");
  expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("{ArrowDown}");
  expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");
  expect(screen.getAllByRole("option")[1]).toHaveClass("on");
  await userEvent.keyboard("{Enter}");
  expect(setStyle).toHaveBeenCalledWith("glass");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("toggle blur and change wallpaper use the appearance hook", async () => {
  setup();
  act(() => openCommandPalette());
  await userEvent.type(input(), ">blur{Enter}");
  expect(setBlur).toHaveBeenCalledWith(true);
  act(() => openCommandPalette());
  await userEvent.type(input(), ">wallpaper{Enter}");
  expect(setWallpaper).toHaveBeenCalledWith(PRESETS[(PRESETS.indexOf(appearance.wallpaper as (typeof PRESETS)[number]) + 1) % PRESETS.length]);
});

test("searches todos without a prefix", async () => {
  const list = vi.spyOn(api, "listTodos").mockResolvedValue([{ id: "t1", title: "Buy milk" }] as never);
  setup();
  act(() => openCommandPalette());
  await userEvent.type(input(), "milk");
  expect(await screen.findByRole("option", { name: "Buy milk" })).toBeInTheDocument();
  expect(list).toHaveBeenLastCalledWith({ q: "milk" });
  await userEvent.keyboard("{Enter}");
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("tells you what to type when empty and when nothing matches", async () => {
  setup();
  act(() => openCommandPalette());
  expect(screen.getByText("Type to search todos, or start with > for commands.")).toBeInTheDocument();
  await userEvent.type(input(), ">zzzz");
  expect(screen.getByText("No matching commands.")).toBeInTheDocument();
});

test("closing restores focus to the previously focused element", async () => {
  setup();
  const opener = screen.getByRole("button", { name: "opener" });
  opener.focus();
  await userEvent.keyboard("{Control>}k{/Control}");
  expect(opener).not.toHaveFocus();
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(opener).toHaveFocus());
});

test("opens with the given query prefilled and searches it", async () => {
  vi.spyOn(api, "listTodos").mockResolvedValue([{ id: "t1", title: "Buy milk" }] as never);
  setup();
  act(() => openCommandPalette("milk"));
  expect(input()).toHaveValue("milk");
  expect(input()).toHaveFocus();
  expect(await screen.findByRole("option", { name: "Buy milk" })).toBeInTheDocument();
});

test("a prefilled > query opens in command mode", () => {
  setup();
  act(() => openCommandPalette(">blur"));
  expect(input()).toHaveValue(">blur");
  expect(screen.getByRole("option", { name: /Toggle blur/ })).toBeInTheDocument();
});

test("the prefilled query is used once: the next open starts empty", async () => {
  setup();
  act(() => openCommandPalette(">blur"));
  await userEvent.keyboard("{Escape}");
  act(() => openCommandPalette());
  expect(input()).toHaveValue("");
});

test("keeps the query through the lazy first mount", async () => {
  setup(LazyHarness);
  expect(screen.queryByRole("dialog")).toBeNull();
  act(() => openCommandPalette(">style"));
  expect(await screen.findByRole("dialog", { name: "Command palette" })).toBeInTheDocument();
  expect(input()).toHaveValue(">style");
  expect(input()).toHaveFocus();
  expect(screen.getByRole("option", { name: /Switch style: Glass/ })).toBeInTheDocument();
});
