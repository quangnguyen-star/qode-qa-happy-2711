import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useTheme } from "@/lib/theme";
import { ThemeToggle } from "./ThemeToggle";

function mockOsDark(dark: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: dark,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
  mockOsDark(false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("useTheme defaults to the OS preference and toggle persists the choice", () => {
  mockOsDark(true);
  const { result } = renderHook(() => useTheme());
  expect(result.current.theme).toBe("dark");
  expect(document.documentElement.classList.contains("dark")).toBe(true);
  act(() => result.current.toggle());
  expect(result.current.theme).toBe("light");
  expect(window.localStorage.getItem("theme")).toBe("light");
  expect(document.documentElement.classList.contains("dark")).toBe(false);
  expect(document.documentElement.style.colorScheme).toBe("light");
});

test("a stored choice overrides the OS preference", () => {
  mockOsDark(true);
  window.localStorage.setItem("theme", "light");
  const { result } = renderHook(() => useTheme());
  expect(result.current.theme).toBe("light");
});

test("an invalid stored value falls back to the OS preference", () => {
  mockOsDark(true);
  window.localStorage.setItem("theme", "purple");
  const { result } = renderHook(() => useTheme());
  expect(result.current.theme).toBe("dark");
});

test("blocked storage degrades silently", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const { result } = renderHook(() => useTheme());
  expect(result.current.theme).toBe("light");
  act(() => result.current.toggle());
  expect(result.current.theme).toBe("dark");
});

test("ThemeToggle exposes its state through aria attributes", async () => {
  render(<ThemeToggle />);
  const button = screen.getByTestId("theme-toggle");
  expect(button.getAttribute("aria-label")).toBe("Switch to dark theme");
  expect(button.getAttribute("aria-pressed")).toBe("false");
  await userEvent.click(button);
  expect(button.getAttribute("aria-label")).toBe("Switch to light theme");
  expect(button.getAttribute("aria-pressed")).toBe("true");
});
