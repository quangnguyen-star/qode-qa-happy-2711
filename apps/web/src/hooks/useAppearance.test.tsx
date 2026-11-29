import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, type AppearanceState } from "@/lib/api";
import { DEFAULT_APPEARANCE } from "@/lib/appearance";
import { resetAppearanceStoreForTests, useAppearance } from "./useAppearance";

const reportFailure = vi.fn();

vi.mock("@/lib/use-save-failed", () => ({ useSaveFailed: () => reportFailure }));
vi.mock("@/lib/api", () => ({
  api: { getAppearance: vi.fn(), putAppearance: vi.fn(), putWallpaper: vi.fn(), deleteWallpaper: vi.fn() },
}));

const server: AppearanceState = { ...DEFAULT_APPEARANCE };
const root = document.documentElement;

/** Lets the debounce fire and every promise it started settle. */
async function flushWrites() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(400);
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  });
}

/** A PUT that stays in flight until released. */
function heldPut() {
  let release = () => {};
  vi.mocked(api.putAppearance).mockImplementationOnce(
    () =>
      new Promise<AppearanceState>((resolve) => {
        release = () => resolve(server);
      }),
  );
  return async () => {
    await act(async () => {
      release();
      for (let i = 0; i < 10; i += 1) await Promise.resolve();
    });
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  vi.mocked(api.getAppearance).mockResolvedValue(server);
  vi.mocked(api.putAppearance).mockResolvedValue(server);
  vi.mocked(api.deleteWallpaper).mockResolvedValue(undefined);
  localStorage.clear();
  root.removeAttribute("data-noblur");
  resetAppearanceStoreForTests();
});

afterEach(async () => {
  // Unmounting sends whatever is still queued; let that finish before the next test resets the store.
  cleanup();
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
  vi.useRealTimers();
});

async function mount() {
  const hook = renderHook(() => useAppearance());
  await act(async () => {});
  return hook;
}

describe("useAppearance shared store", () => {
  it("gives every caller the same state", async () => {
    const column = await mount();
    const panel = await mount();
    act(() => column.result.current.setBlur(false));
    expect(panel.result.current.appearance.blur).toBe(false);
    act(() => panel.result.current.setStyle("glass"));
    expect(column.result.current.appearance.style).toBe("glass");
    expect(column.result.current.saveState).toBe(panel.result.current.saveState);
  });

  it("keeps Blur as chosen when the style changes afterwards, in the DOM and in the one PUT", async () => {
    const column = await mount();
    const panel = await mount();
    act(() => column.result.current.setBlur(false));
    act(() => panel.result.current.setStyle("glass"));
    expect(root).toHaveAttribute("data-noblur");
    expect(panel.result.current.appearance.blur).toBe(false);
    await flushWrites();
    expect(api.putAppearance).toHaveBeenCalledTimes(1);
    expect(api.putAppearance).toHaveBeenCalledWith({ blur: false, style: "glass", theme: null });
    expect(root).toHaveAttribute("data-noblur");
  });

  it("turns Blur back on in the DOM and in the PUT", async () => {
    const { result } = await mount();
    act(() => result.current.setBlur(false));
    await flushWrites();
    act(() => result.current.setBlur(true));
    await flushWrites();
    expect(root).not.toHaveAttribute("data-noblur");
    expect(api.putAppearance).toHaveBeenLastCalledWith({ blur: true });
  });

  it("keeps Blur off across a reload from the cached look, even when the server cannot be reached", async () => {
    const first = await mount();
    act(() => first.result.current.setBlur(false));
    await flushWrites();
    first.unmount();
    root.removeAttribute("data-noblur");
    vi.mocked(api.getAppearance).mockRejectedValue(new Error("offline"));
    resetAppearanceStoreForTests();
    const second = await mount();
    expect(second.result.current.appearance.blur).toBe(false);
    expect(root).toHaveAttribute("data-noblur");
  });

  it("keeps Blur off across a reload on a device with no cached look, from what the server saved", async () => {
    const first = await mount();
    act(() => first.result.current.setBlur(false));
    await flushWrites();
    expect(api.putAppearance).toHaveBeenCalledWith({ blur: false });
    first.unmount();
    localStorage.clear();
    root.removeAttribute("data-noblur");
    vi.mocked(api.getAppearance).mockResolvedValue({ ...server, blur: false });
    resetAppearanceStoreForTests();
    const second = await mount();
    expect(second.result.current.appearance.blur).toBe(false);
    expect(root).toHaveAttribute("data-noblur");
  });

  it("does not let a server answer that was already on its way overwrite a newer local change", async () => {
    let answer: (a: AppearanceState) => void = () => {};
    vi.mocked(api.getAppearance).mockReturnValue(new Promise<AppearanceState>((resolve) => (answer = resolve)));
    const { result } = renderHook(() => useAppearance());
    act(() => result.current.setBlur(false));
    await act(async () => {
      answer({ ...server, blur: true });
      await Promise.resolve();
    });
    expect(result.current.appearance.blur).toBe(false);
  });

  it("adopts the server's appearance when nothing local is waiting", async () => {
    vi.mocked(api.getAppearance).mockResolvedValue({ ...server, style: "material", blur: false });
    const { result } = await mount();
    expect(result.current.appearance).toMatchObject({ style: "material", blur: false });
    expect(root).toHaveAttribute("data-noblur");
  });

  it("paints the cached look on first use even when the server agrees with it", async () => {
    // The pre-paint script did not run (blocked, or a stale page), so the document carries nothing yet.
    const look = { ...DEFAULT_APPEARANCE, style: "material" as const, wallpaper: "neon" as const, mode: "dark" as const, theme: null };
    localStorage.setItem("appearance:v2", JSON.stringify({ ...look, vars: {} }));
    root.removeAttribute("data-style");
    root.className = "";
    root.removeAttribute("style");
    resetAppearanceStoreForTests();
    vi.mocked(api.getAppearance).mockResolvedValue({ ...server, ...look });
    await mount();
    expect(root).toHaveAttribute("data-style", "material");
    expect(root).toHaveClass("wp-neon");
    expect(root.style.getPropertyValue("--frame")).not.toBe("");
  });

  it("ignores a server answer that is not an appearance", async () => {
    vi.mocked(api.getAppearance).mockResolvedValue([] as unknown as AppearanceState);
    const { result } = await mount();
    expect(result.current.appearance).toEqual(DEFAULT_APPEARANCE);
  });

  it("sends what is queued when the last caller goes away", async () => {
    const column = await mount();
    const panel = await mount();
    act(() => column.result.current.setBlur(false));
    column.unmount();
    expect(api.putAppearance).not.toHaveBeenCalled();
    panel.unmount();
    await flushWrites();
    expect(api.putAppearance).toHaveBeenCalledWith({ blur: false });
  });
});

describe("useAppearance saveState", () => {
  it("is idle until something changes", async () => {
    const { result } = await mount();
    expect(result.current.saveState).toBe("idle");
  });

  it("starts from idle again for a caller that arrives after a finished save", async () => {
    const first = await mount();
    act(() => first.result.current.setStyle("glass"));
    await flushWrites();
    expect(first.result.current.saveState).toBe("saved");
    first.unmount();
    const second = await mount();
    expect(second.result.current.saveState).toBe("idle");
  });

  it("goes saving while a change waits, then saved once the PUT lands", async () => {
    const { result } = await mount();
    act(() => result.current.setStyle("glass"));
    expect(result.current.saveState).toBe("saving");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(399);
    });
    expect(api.putAppearance).not.toHaveBeenCalled();
    expect(result.current.saveState).toBe("saving");
    await flushWrites();
    expect(api.putAppearance).toHaveBeenCalledTimes(1);
    expect(result.current.saveState).toBe("saved");
  });

  it("stays saving while the request is in flight", async () => {
    const release = heldPut();
    const { result } = await mount();
    act(() => result.current.setMode("dark"));
    await flushWrites();
    expect(api.putAppearance).toHaveBeenCalledTimes(1);
    expect(result.current.saveState).toBe("saving");
    await release();
    expect(result.current.saveState).toBe("saved");
  });

  it("goes to error when the PUT fails, reports it, and returns to saved after a successful retry", async () => {
    vi.mocked(api.putAppearance).mockRejectedValueOnce(new Error("boom"));
    const { result } = await mount();
    act(() => result.current.setStyle("glass"));
    await flushWrites();
    expect(result.current.saveState).toBe("error");
    expect(reportFailure).toHaveBeenCalledWith("save your appearance", expect.any(Function), expect.objectContaining({ message: "boom" }));

    const retry = reportFailure.mock.calls[0][1] as () => void;
    act(() => retry());
    expect(result.current.saveState).toBe("saving");
    await flushWrites();
    expect(result.current.saveState).toBe("saved");
    expect(api.putAppearance).toHaveBeenCalledTimes(2);
    expect(api.putAppearance).toHaveBeenLastCalledWith({ style: "glass", theme: null });
  });

  it("keeps the failed change when a newer one is made, and sends both together", async () => {
    vi.mocked(api.putAppearance).mockRejectedValueOnce(new Error("boom"));
    const { result } = await mount();
    act(() => result.current.setStyle("glass"));
    await flushWrites();
    act(() => result.current.setBlur(false));
    expect(result.current.saveState).toBe("saving");
    await flushWrites();
    expect(api.putAppearance).toHaveBeenLastCalledWith({ style: "glass", theme: null, blur: false });
    expect(result.current.saveState).toBe("saved");
  });

  it("is not saved until every queued request has landed", async () => {
    const release = heldPut();
    const { result } = await mount();
    act(() => result.current.setStyle("glass"));
    await flushWrites();
    act(() => result.current.setBlur(false));
    await flushWrites();
    expect(api.putAppearance).toHaveBeenCalledTimes(1);
    await release();
    await flushWrites();
    expect(api.putAppearance).toHaveBeenCalledTimes(2);
    expect(api.putAppearance).toHaveBeenLastCalledWith({ blur: false });
    expect(result.current.saveState).toBe("saved");
  });
});

describe("useAppearance server writes", () => {
  it("deletes a custom wallpaper before saving the preset that replaces it", async () => {
    vi.mocked(api.getAppearance).mockResolvedValue({ ...server, wallpaper: "custom", seed: "#112233", customVersion: 4 });
    const { result } = await mount();
    expect(result.current.appearance.wallpaper).toBe("custom");
    act(() => result.current.setWallpaper("larch"));
    await flushWrites();
    expect(api.deleteWallpaper).toHaveBeenCalledTimes(1);
    expect(api.putAppearance).toHaveBeenCalledWith({ wallpaper: "larch", theme: null });
    expect(vi.mocked(api.deleteWallpaper).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(api.putAppearance).mock.invocationCallOrder[0],
    );
  });

  it("reset restores the defaults locally and on the server", async () => {
    const { result } = await mount();
    act(() => result.current.setBlur(false));
    await flushWrites();
    act(() => result.current.reset());
    expect(result.current.appearance).toMatchObject({ style: "solid", wallpaper: "dusk", blur: true, mode: "dark", theme: "dusk-solid" });
    expect(root).not.toHaveAttribute("data-noblur");
    await flushWrites();
    expect(api.putAppearance).toHaveBeenLastCalledWith({ style: "solid", wallpaper: "dusk", blur: true, mode: "dark", theme: "dusk-solid" });
    expect(result.current.saveState).toBe("saved");
  });
});
