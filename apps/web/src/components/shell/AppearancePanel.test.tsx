import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { DEFAULT_APPEARANCE, PRESET_SEEDS, type Appearance } from "@/lib/appearance";
import { AppearancePanel } from "./AppearancePanel";

const controls = {
  appearance: DEFAULT_APPEARANCE as Appearance,
  setStyle: vi.fn(),
  setWallpaper: vi.fn(),
  setBlur: vi.fn(),
  upload: vi.fn(),
  reset: vi.fn(),
};

vi.mock("@/hooks/useAppearance", () => ({ useAppearance: () => controls }));

beforeEach(() => {
  controls.appearance = DEFAULT_APPEARANCE;
  for (const fn of [controls.setStyle, controls.setWallpaper, controls.setBlur, controls.upload]) fn.mockReset();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
});

test("choosing a style calls setStyle", async () => {
  render(<AppearancePanel />);
  await userEvent.click(screen.getByRole("radio", { name: "Glass" }));
  expect(controls.setStyle).toHaveBeenCalledWith("glass");
});

test("choosing a preset wallpaper calls setWallpaper", async () => {
  render(<AppearancePanel />);
  await userEvent.click(screen.getByRole("radio", { name: "Nebula" }));
  expect(controls.setWallpaper).toHaveBeenCalledWith("nebula");
});

test("the blur toggle calls setBlur", async () => {
  render(<AppearancePanel />);
  await userEvent.click(screen.getByRole("switch", { name: "Blur" }));
  expect(controls.setBlur).toHaveBeenCalledWith(false);
});

test("a chosen file is handed to upload, which owns validation and the error toast", async () => {
  render(<AppearancePanel />);
  const bad = new File(["x"], "notes.gif", { type: "image/gif" });
  await userEvent.upload(screen.getByTestId("appearance-upload-input"), bad, { applyAccept: false });
  expect(controls.upload).toHaveBeenCalledWith(bad);
  expect(controls.setWallpaper).not.toHaveBeenCalled();
});

test("light/dark toggle shows only in Solid", () => {
  const { rerender } = render(<AppearancePanel />);
  expect(screen.getByTestId("theme-toggle")).toBeTruthy();
  controls.appearance = { ...DEFAULT_APPEARANCE, style: "terminal" };
  rerender(<AppearancePanel />);
  expect(screen.queryByTestId("theme-toggle")).toBeNull();
});

test("the seed swatch shows the hex", () => {
  render(<AppearancePanel />);
  expect(screen.getByTestId("appearance-seed-hex").textContent).toBe(PRESET_SEEDS.dusk);
});
