import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";
import type { SaveState } from "@/hooks/useAppearance";
import { DEFAULT_APPEARANCE, PRESET_SEEDS, type Appearance } from "@/lib/appearance";
import { AppearancePanel } from "./AppearancePanel";
import { Drawer } from "./Drawer";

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

test("the heading names the group, takes focus programmatically and the card has no close button on its own", () => {
  render(<AppearancePanel />);
  const heading = screen.getByRole("heading", { name: "Appearance" });
  expect(heading).toHaveAttribute("id", "appearance-heading");
  expect(heading).toHaveAttribute("tabindex", "-1");
  expect(screen.getByRole("group", { name: "Appearance" })).toHaveAttribute("aria-labelledby", "appearance-heading");
  expect(screen.queryByRole("button", { name: "Close appearance" })).toBeNull();
});

test("inside the drawer the card has a Close appearance button that closes it", async () => {
  const onClose = vi.fn();
  render(
    <Drawer open tab="appearance" onClose={onClose} notifications={[]} onRead={vi.fn()} onClear={vi.fn()} prefs={{ hideDone: false, focus: false, compact: false }} onTogglePref={vi.fn()}>
      <AppearancePanel />
    </Drawer>,
  );
  expect(screen.getByRole("dialog", { name: "Appearance settings" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Appearance" })).toHaveFocus();
  await userEvent.click(screen.getByRole("button", { name: "Close appearance" }));
  expect(onClose).toHaveBeenCalledOnce();
});

test("Blur is the Glass blur switch of this card, off and disabled unless the style is Glass", async () => {
  controls.appearance = { ...DEFAULT_APPEARANCE, style: "solid", blur: true };
  render(<AppearancePanel />);
  const blur = screen.getByRole("switch", { name: "Glass blur" });
  expect(blur).toHaveAttribute("data-testid", "toggle-blur");
  expect(blur).toBeDisabled();
  expect(blur).toBeChecked();
  expect(screen.getByText("Only applies to the Glass style")).toBeInTheDocument();
  expect(blur).toHaveAccessibleDescription("Only applies to the Glass style");
  await userEvent.click(blur);
  expect(controls.setBlur).not.toHaveBeenCalled();
});

test.each(["material", "terminal"] as const)("the Glass blur switch stays disabled under %s", (style) => {
  controls.appearance = { ...DEFAULT_APPEARANCE, style };
  render(<AppearancePanel />);
  expect(screen.getByTestId("toggle-blur")).toBeDisabled();
});

test("under Glass the switch is enabled, says what it does and writes the shared store", async () => {
  controls.appearance = { ...DEFAULT_APPEARANCE, style: "glass", blur: true };
  const { unmount } = render(<AppearancePanel />);
  const blur = screen.getByRole("switch", { name: "Glass blur" });
  expect(blur).toBeEnabled();
  expect(blur).toBeChecked();
  expect(screen.getByText("Frosts cards over the wallpaper")).toBeInTheDocument();
  await userEvent.click(blur);
  expect(controls.setBlur).toHaveBeenLastCalledWith(false);
  unmount();

  controls.appearance = { ...DEFAULT_APPEARANCE, style: "glass", blur: false };
  render(<AppearancePanel />);
  expect(screen.getByRole("switch", { name: "Glass blur" })).not.toBeChecked();
  await userEvent.click(screen.getByRole("switch", { name: "Glass blur" }));
  expect(controls.setBlur).toHaveBeenLastCalledWith(true);
});

test("the quick toggles are not here: the card has one switch and no Blur button", () => {
  render(<AppearancePanel />);
  expect(screen.getAllByRole("switch")).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Blur" })).toBeNull();
});

test("a chosen file is handed to upload, which owns validation and the error toast", async () => {
  render(<AppearancePanel />);
  const bad = new File(["x"], "notes.gif", { type: "image/gif" });
  await userEvent.upload(screen.getByTestId("appearance-upload-input"), bad, { applyAccept: false });
  expect(controls.upload).toHaveBeenCalledWith(bad);
  expect(controls.setWallpaper).not.toHaveBeenCalled();
});

test("Upload wallpaper opens the file picker and the card says what it accepts", async () => {
  render(<AppearancePanel />);
  const input = screen.getByTestId("appearance-upload-input") as HTMLInputElement;
  const open = vi.spyOn(input, "click");
  const upload = screen.getByRole("button", { name: "Upload wallpaper" });
  expect(upload).toHaveAttribute("data-testid", "appearance-upload");
  expect(screen.getByText("JPG, PNG or WebP, up to 5 MB.")).toBeInTheDocument();
  expect(upload).not.toHaveClass("sel");
  await userEvent.click(upload);
  expect(open).toHaveBeenCalledOnce();
});

test("Upload is marked while the wallpaper is the user's own image", () => {
  controls.appearance = { ...DEFAULT_APPEARANCE, wallpaper: "custom", seed: "#112233" };
  render(<AppearancePanel />);
  expect(screen.getByTestId("appearance-upload")).toHaveClass("sel");
  expect(screen.getByTestId("appearance-credit")).toHaveTextContent("Your image");
});

test("themes show their full name as the label and the accessible name", async () => {
  controls.appearance = { ...DEFAULT_APPEARANCE, theme: "dusk-solid" };
  render(<AppearancePanel />);
  const tiles = screen.getAllByTestId(/^appearance-theme-/);
  expect(tiles.map((t) => t.textContent)).toEqual(["Dusk", "Autumn Glass", "Mist", "Nebula Term", "Neon Glass", "Blush (light)", "Dunes (light)", "Alpine (light)"]);
  expect(screen.getByRole("button", { name: "Neon Glass" })).toHaveTextContent("Neon Glass");
  expect(screen.getByRole("button", { name: "Blush (light)" })).toHaveTextContent("Blush (light)");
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
});

test("the design draws no extra note line under Mode when Terminal hides a kept Light choice", () => {
  controls.appearance = { ...DEFAULT_APPEARANCE, style: "terminal", mode: "light" };
  render(<AppearancePanel />);
  expect(screen.queryByText(/Your Light choice comes back/)).toBeNull();
  expect(screen.getByTestId("appearance-mode-light")).toBeDisabled();
});

test("there are 8 wallpaper thumbs from our own origin and no old toggle", () => {
  render(<AppearancePanel />);
  expect(screen.getAllByTestId(/^appearance-wallpaper-/)).toHaveLength(8);
  expect(screen.getByRole("radio", { name: "Larch valley" })).toHaveAttribute("data-testid", "appearance-wallpaper-larch");
  expect(screen.queryByTestId("theme-toggle")).toBeNull();
  expect(document.body.innerHTML).not.toContain("images.unsplash.com");
});

test("the credit line names the photographer and links to the active photo's Unsplash page", () => {
  render(<AppearancePanel />);
  const credit = screen.getByTestId("appearance-credit");
  expect(credit).toHaveTextContent("Photo by John-Paul Dörf on Unsplash");
  expect((credit.querySelector("a") as HTMLAnchorElement).href).toContain("https://unsplash.com/photos/silhouette-of-trees");
});

test("the credits list names all 8 photographers", () => {
  render(<AppearancePanel />);
  expect(screen.getAllByTestId(/^appearance-credit-/)).toHaveLength(8);
  expect(screen.getByRole("list", { name: "Photo credits", hidden: true })).toBeTruthy();
  expect(screen.getByTestId("appearance-credits").querySelector("summary")).toHaveTextContent("Photo credits");
});

test("the Accent colour row shows the hex, and Reset to Dusk is a row of its own below it", async () => {
  render(<AppearancePanel />);
  const row = screen.getByTestId("appearance-seed");
  expect(within(row).getByText("Accent colour")).toBeInTheDocument();
  expect(screen.getByTestId("appearance-seed-hex").textContent).toBe(PRESET_SEEDS.dusk);
  expect(within(row).queryByRole("button")).toBeNull();
  const reset = screen.getByRole("button", { name: "Reset to Dusk" });
  expect(reset).toHaveAttribute("data-testid", "appearance-reset");
  await userEvent.click(reset);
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
