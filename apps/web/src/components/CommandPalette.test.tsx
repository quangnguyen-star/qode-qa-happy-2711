import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState } from "react";
import { beforeEach, expect, test, vi } from "vitest";

import { CommandPalette } from "./CommandPalette";
import { PRESETS } from "@/lib/appearance";
import { api } from "@/lib/api";
import { PALETTE_EVENT, openCommandPalette, useShortcuts } from "@/lib/useShortcuts";

const appearance = { style: "solid", wallpaper: "dusk", blur: false, seed: null, customVersion: 0 };
const setStyle = vi.fn();
const setWallpaper = vi.fn();
const setBlur = vi.fn();
vi.mock("@/hooks/useAppearance", () => ({
  useAppearance: () => ({ appearance, setStyle, setWallpaper, setMode: vi.fn(), setTheme: vi.fn(), setBlur }),
}));

function Harness() {
  useShortcuts(true);
  return (
    <>
      <button>opener</button>
      <CommandPalette />
    </>
  );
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

test("arrows move and Enter runs a command, then closes", async () => {
  setup();
  act(() => openCommandPalette());
  await userEvent.type(input(), ">style");
  await userEvent.keyboard("{ArrowDown}{Enter}");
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
