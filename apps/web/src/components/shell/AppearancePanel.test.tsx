import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import { DEFAULT_APPEARANCE, PRESET_SEEDS, type Appearance } from "@/lib/appearance";
import { AppearancePanel } from "./AppearancePanel";

const controls = {
  appearance: DEFAULT_APPEARANCE as Appearance,
  setStyle: vi.fn(),
  setWallpaper: vi.fn(),
  setMode: vi.fn(),
  setTheme: vi.fn(),
  setBlur: vi.fn(),
  upload: vi.fn(),
  reset: vi.fn(),
};

vi.mock("@/hooks/useAppearance", () => ({ useAppearance: () => controls }));

beforeEach(() => {
  controls.appearance = DEFAULT_APPEARANCE;
  for (const fn of [controls.setStyle, controls.setWallpaper, controls.setMode, controls.setTheme, controls.setBlur, controls.upload]) fn.mockReset();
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

test("choosing a theme calls setTheme and marks the active one", async () => {
  controls.appearance = { ...DEFAULT_APPEARANCE, theme: "dusk-solid" };
  render(<AppearancePanel />);
  expect(screen.getByTestId("appearance-theme-dusk-solid").getAttribute("aria-pressed")).toBe("true");
  await userEvent.click(screen.getByTestId("appearance-theme-neon-glass"));
  expect(controls.setTheme).toHaveBeenCalledWith("neon-glass");
});

test("the mode control calls setMode", async () => {
  render(<AppearancePanel />);
  await userEvent.click(screen.getByRole("radio", { name: "Light" }));
  expect(controls.setMode).toHaveBeenCalledWith("light");
  expect(screen.getAllByRole("radio", { name: /^(Dark|Light|Auto)$/ })).toHaveLength(3);
});

test("Light is disabled under Terminal with a reason", () => {
  controls.appearance = { ...DEFAULT_APPEARANCE, style: "terminal" };
  render(<AppearancePanel />);
  const light = screen.getByTestId("appearance-mode-light") as HTMLButtonElement;
  expect(light.disabled).toBe(true);
  expect(light.title).toBe("Terminal is dark-only");
});

test("there are 8 wallpaper thumbs from our own origin and no old toggle", () => {
  render(<AppearancePanel />);
  expect(screen.getAllByTestId(/^appearance-wallpaper-/)).toHaveLength(8);
  expect(screen.queryByTestId("theme-toggle")).toBeNull();
  expect(document.body.innerHTML).not.toContain("images.unsplash.com");
});

test("credits link to the Unsplash page of the active preset and list all 8", () => {
  render(<AppearancePanel />);
  const link = screen.getByTestId("appearance-credit").querySelector("a") as HTMLAnchorElement;
  expect(link.href).toContain("https://unsplash.com/photos/silhouette-of-trees");
  expect(screen.getAllByTestId(/^appearance-credit-/)).toHaveLength(8);
  expect(screen.getByRole("list", { name: "Photo credits", hidden: true })).toBeTruthy();
});

test("the seed swatch shows the hex", () => {
  render(<AppearancePanel />);
  expect(screen.getByTestId("appearance-seed-hex").textContent).toBe(PRESET_SEEDS.dusk);
});
