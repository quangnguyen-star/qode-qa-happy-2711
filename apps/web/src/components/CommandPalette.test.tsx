import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

import { CommandPalette } from "./CommandPalette";
import { PRESETS } from "@/lib/appearance";
import { api } from "@/lib/api";
import { openCommandPalette, useShortcuts } from "@/lib/useShortcuts";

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

function setup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Harness />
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
