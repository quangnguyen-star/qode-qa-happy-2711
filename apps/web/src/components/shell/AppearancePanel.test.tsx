import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { SaveState } from "@/hooks/useAppearance";
import { DEFAULT_APPEARANCE, PRESET_SEEDS, type Appearance } from "@/lib/appearance";
import { AppearancePanel } from "./AppearancePanel";

const controls = {
  appearance: DEFAULT_APPEARANCE as Appearance,
  saveState: "idle" as SaveState,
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
  controls.saveState = "idle";
  for (const fn of [controls.setStyle, controls.setWallpaper, controls.setMode, controls.setTheme, controls.setBlur, controls.upload, controls.reset]) fn.mockReset();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }) as unknown as typeof window.matchMedia;
});

test("the card is the one group named Appearance, with a radiogroup each for mode, style and wallpaper", () => {
  render(<AppearancePanel />);
  const group = screen.getByRole("group", { name: "Appearance" });
  expect(group).toHaveAttribute("data-testid", "appearance-panel");
  expect(screen.getAllByRole("group", { name: "Appearance" })).toHaveLength(1);
  for (const name of ["Mode", "Style", "Wallpaper"]) expect(within(group).getByRole("radiogroup", { name })).toBeInTheDocument();
  expect(within(group).getAllByRole("radio")).toHaveLength(3 + 4 + 8);
});

test("choosing a style calls setStyle", async () => {
  render(<AppearancePanel />);
  await userEvent.click(screen.getByRole("radio", { name: "Glass" }));
  expect(controls.setStyle).toHaveBeenCalledWith("glass");
  expect(screen.getByRole("radio", { name: "Solid" })).toHaveAttribute("aria-checked", "true");
});

test("choosing a preset wallpaper calls setWallpaper", async () => {
  render(<AppearancePanel />);
  await userEvent.click(screen.getByRole("radio", { name: "Nebula" }));
  expect(controls.setWallpaper).toHaveBeenCalledWith("nebula");
});

test("Blur is not here: it is the switch in the quick toggles", () => {
  render(<AppearancePanel />);
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.queryByTestId("appearance-blur")).toBeNull();
});

test("a chosen file is handed to upload, which owns validation and the error toast", async () => {
  render(<AppearancePanel />);
  const bad = new File(["x"], "notes.gif", { type: "image/gif" });
  await userEvent.upload(screen.getByTestId("appearance-upload-input"), bad, { applyAccept: false });
  expect(controls.upload).toHaveBeenCalledWith(bad);
  expect(controls.setWallpaper).not.toHaveBeenCalled();
});

test("the dashed plus opens the file picker and says what it accepts", async () => {
  render(<AppearancePanel />);
  const input = screen.getByTestId("appearance-upload-input") as HTMLInputElement;
  const open = vi.spyOn(input, "click");
  const plus = screen.getByTestId("appearance-upload");
  expect(plus).toHaveAttribute("title", "Upload your own image (JPG, PNG or WebP, up to 5 MB)");
  expect(plus).toHaveAttribute("data-current", "false");
  await userEvent.click(plus);
  expect(open).toHaveBeenCalledOnce();
});

test("the plus is marked current while the wallpaper is the user's own image", () => {
  controls.appearance = { ...DEFAULT_APPEARANCE, wallpaper: "custom", seed: "#112233" };
  render(<AppearancePanel />);
  expect(screen.getByTestId("appearance-upload")).toHaveAttribute("data-current", "true");
  expect(screen.getByTestId("appearance-credit")).toHaveTextContent("Your image");
});

test("themes show a short name and keep the full name as the accessible one", async () => {
  controls.appearance = { ...DEFAULT_APPEARANCE, theme: "dusk-solid" };
  render(<AppearancePanel />);
  const tiles = screen.getAllByTestId(/^appearance-theme-/);
  expect(tiles.map((t) => t.textContent)).toEqual(["Dusk", "Autumn", "Mist", "Nebula", "Neon", "Blush", "Dunes", "Alpine"]);
  expect(screen.getByRole("button", { name: "Neon Glass" })).toHaveTextContent("Neon");
  expect(screen.getByRole("button", { name: "Blush (light)" })).toHaveTextContent("Blush");
  expect(screen.getByRole("button", { name: "Dusk" })).toHaveAttribute("aria-pressed", "true");
  expect(tiles[0].querySelector("img")?.getAttribute("src")).toBe("/wallpapers/dusk-thumb.webp");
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
  expect(screen.queryByText(/Your Light choice comes back/)).toBeNull();
});

test("a Light choice kept under Terminal is explained", () => {
  controls.appearance = { ...DEFAULT_APPEARANCE, style: "terminal", mode: "light" };
  render(<AppearancePanel />);
  expect(screen.getByText(/Terminal is dark-only\. Your Light choice comes back/)).toBeInTheDocument();
});

test("there are 8 wallpaper thumbs from our own origin and no old toggle", () => {
  render(<AppearancePanel />);
  expect(screen.getAllByTestId(/^appearance-wallpaper-/)).toHaveLength(8);
  expect(screen.getByRole("radio", { name: "Larch valley" })).toHaveAttribute("data-testid", "appearance-wallpaper-larch");
  expect(screen.queryByTestId("theme-toggle")).toBeNull();
  expect(document.body.innerHTML).not.toContain("images.unsplash.com");
});

test("the credit line names the active photo and links to its Unsplash page", () => {
  render(<AppearancePanel />);
  const credit = screen.getByTestId("appearance-credit");
  expect(credit).toHaveTextContent("Photo: Dusk ridge by John-Paul Dörf on Unsplash");
  expect((credit.querySelector("a") as HTMLAnchorElement).href).toContain("https://unsplash.com/photos/silhouette-of-trees");
});

test("the credits list names all 8 photographers", () => {
  render(<AppearancePanel />);
  expect(screen.getAllByTestId(/^appearance-credit-/)).toHaveLength(8);
  expect(screen.getByRole("list", { name: "Photo credits", hidden: true })).toBeTruthy();
  expect(screen.getByTestId("appearance-credits").querySelector("summary")).toHaveTextContent("Photo credits");
});

test("the seed row shows the hex and resets to Dusk", async () => {
  render(<AppearancePanel />);
  const row = screen.getByTestId("appearance-seed");
  expect(within(row).getByText("Seed")).toBeInTheDocument();
  expect(screen.getByTestId("appearance-seed-hex").textContent).toBe(PRESET_SEEDS.dusk);
  await userEvent.click(within(row).getByRole("button", { name: "Reset to Dusk" }));
  expect(controls.reset).toHaveBeenCalledOnce();
});

test.each([
  ["idle", ""],
  ["saving", "Saving…"],
  ["saved", "Saved"],
  ["error", "Not saved"],
] as const)("the header status for %s reads %j", (saveState, label) => {
  controls.saveState = saveState;
  render(<AppearancePanel />);
  const status = screen.getByTestId("appearance-save-state");
  expect(status).toHaveAttribute("role", "status");
  expect(status.textContent).toBe(label);
});
