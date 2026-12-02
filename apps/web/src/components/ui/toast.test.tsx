import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TOAST_ACTION_MS, TOAST_DEFAULT_MS, TOAST_LEAVE_MS, ToastProvider, toastDuration, useToast, type ToastOptions } from "./toast";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** jsdom has no matchMedia; stubbing it says whether the user asked for reduced motion. */
function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduce && query.includes("reduce"), media: query }));
}

let api: ReturnType<typeof useToast>;
function Grab() {
  api = useToast();
  return null;
}
function setup() {
  render(
    <ToastProvider>
      <Grab />
      <input aria-label="field" />
    </ToastProvider>,
  );
}
function show(o: ToastOptions) {
  let id = 0;
  act(() => {
    id = api.show(o);
  });
  return id;
}
function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("toast timers", () => {
  it("auto-dismisses info after 5s and action toasts after 8s", () => {
    vi.useFakeTimers();
    setup();
    show({ message: "hello", tone: "info" });
    tick(4999);
    expect(screen.getByText("hello")).toBeInTheDocument();
    tick(1);
    expect(screen.queryByText("hello")).toBeNull();
    show({ message: "with action", action: { label: "Go", onClick: () => undefined } });
    tick(7999);
    expect(screen.getByText("with action")).toBeInTheDocument();
    tick(1);
    expect(screen.queryByText("with action")).toBeNull();
  });

  it("keeps errors until dismissed and uses role=alert", () => {
    vi.useFakeTimers();
    setup();
    const id = show({ message: "boom", tone: "error" });
    tick(60000);
    expect(screen.getByRole("alert")).toHaveTextContent("boom");
    act(() => api.dismiss(id));
    expect(screen.queryByText("boom")).toBeNull();
  });

  it("pauses on hover and resumes with the remaining time", () => {
    vi.useFakeTimers();
    setup();
    show({ message: "hover me" });
    tick(3000);
    fireEvent.mouseEnter(screen.getByTestId("toast"));
    tick(10000);
    expect(screen.getByText("hover me")).toBeInTheDocument();
    fireEvent.mouseLeave(screen.getByTestId("toast"));
    tick(1999);
    expect(screen.getByText("hover me")).toBeInTheDocument();
    tick(1);
    expect(screen.queryByText("hover me")).toBeNull();
  });

  it("pauses while focus is inside the toast", () => {
    vi.useFakeTimers();
    setup();
    show({ message: "focus me" });
    fireEvent.focus(screen.getByRole("button", { name: "Dismiss notification" }));
    tick(20000);
    expect(screen.getByText("focus me")).toBeInTheDocument();
  });
});

describe("toast timing rules", () => {
  it("keeps 5s for plain toasts, 8s with an action, and no timer for errors and persistent toasts", () => {
    const action = { label: "Go", onClick: () => undefined };
    expect(TOAST_DEFAULT_MS).toBe(5000);
    expect(TOAST_ACTION_MS).toBe(8000);
    expect(toastDuration({ message: "m" })).toBe(5000);
    expect(toastDuration({ message: "m", action })).toBe(8000);
    expect(toastDuration({ message: "m", tone: "error" })).toBeNull();
    expect(toastDuration({ message: "m", persistent: true })).toBeNull();
    expect(toastDuration({ message: "m", tone: "error", durationMs: 1200 })).toBe(1200);
    expect(toastDuration({ message: "m", action, durationMs: 1200 })).toBe(1200);
  });

  it("dismisses at an explicit durationMs", () => {
    vi.useFakeTimers();
    setup();
    show({ message: "quick", durationMs: 1000 });
    tick(999);
    expect(screen.getByText("quick")).toBeInTheDocument();
    tick(1);
    expect(screen.queryByText("quick")).toBeNull();
  });
});

describe("toast markup", () => {
  it("is a pill with a leading icon, the message and a dismiss button", () => {
    setup();
    show({ message: "saved", tone: "success" });
    const toast = screen.getByTestId("toast");
    expect(toast).toHaveClass("toast");
    expect(toast).not.toHaveClass("error");
    expect(toast).toHaveAttribute("role", "status");
    expect(toast.querySelector(".toast-ic")).toHaveAttribute("aria-hidden", "true");
    expect(within(toast).getByTestId("toast-message")).toHaveTextContent("saved");
    const dismiss = within(toast).getByRole("button", { name: "Dismiss notification" });
    expect(dismiss).toHaveAttribute("title", "Dismiss");
    expect(dismiss).toHaveClass("btn", "sm", "ghost", "ib");
  });

  it("marks an error toast and keeps it an assertive alert", () => {
    setup();
    show({ message: "boom", tone: "error" });
    const toast = screen.getByRole("alert");
    expect(toast).toHaveClass("toast", "error");
    expect(toast).toHaveAttribute("aria-live", "assertive");
  });

  it("renders the action as a button that runs it and dismisses the toast", () => {
    setup();
    const onClick = vi.fn();
    show({ message: "gone", action: { label: "Undo", onClick } });
    const action = screen.getByRole("button", { name: "Undo" });
    expect(action).toHaveClass("toast-act");
    fireEvent.click(action);
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.queryByText("gone")).toBeNull();
  });

  it("stacks toasts inside the .toasts container", () => {
    setup();
    show({ message: "one" });
    expect(screen.getByTestId("toast").parentElement).toHaveClass("toasts");
  });

  it("keeps the message title for the full text", () => {
    setup();
    const long = "y".repeat(80);
    show({ message: long });
    expect(screen.getByTestId("toast-message")).toHaveAttribute("title", long);
  });
});

describe("toast stacking", () => {
  it("keeps at most 3 with the newest on top", () => {
    setup();
    for (const m of ["one", "two", "three", "four"]) show({ message: m });
    const texts = screen.getAllByTestId("toast-message").map((n) => n.textContent);
    expect(texts).toEqual(["four", "three", "two"]);
  });

  it("has a close button on every toast and keeps the full text in the DOM", () => {
    setup();
    const long = "x".repeat(80);
    show({ message: long });
    expect(screen.getByText(long)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByText(long)).toBeNull();
  });

  it("does not steal focus", () => {
    setup();
    const input = screen.getByLabelText("field");
    input.focus();
    show({ message: "quiet" });
    expect(document.activeElement).toBe(input);
  });
});

describe("toast keyboard reach", () => {
  it("Ctrl+Z runs the latest Undo outside editable elements", () => {
    setup();
    const first = vi.fn();
    const second = vi.fn();
    show({ message: "a", action: { label: "Undo", onClick: first } });
    show({ message: "b", action: { label: "Undo", onClick: second } });
    fireEvent.keyDown(document.body, { key: "z", ctrlKey: true });
    expect(second).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "z", metaKey: true });
    expect(first).toHaveBeenCalledOnce();
  });

  it("ignores Ctrl+Z inside inputs", () => {
    setup();
    const undo = vi.fn();
    show({ message: "a", action: { label: "Undo", onClick: undo } });
    fireEvent.keyDown(screen.getByLabelText("field"), { key: "z", ctrlKey: true });
    expect(undo).not.toHaveBeenCalled();
  });
});

describe("offline banner", () => {
  it("retains edits while offline and retries on reconnect", async () => {
    setup();
    const run = vi.fn().mockResolvedValue(undefined);
    const onLine = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByTestId("offline-banner")).toBeInTheDocument();
    await act(async () => {
      await api.retainEdit(run);
    });
    expect(run).not.toHaveBeenCalled();
    expect(screen.getByTestId("offline-banner")).toHaveTextContent("1 change is waiting");
    onLine.mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(run).toHaveBeenCalledOnce();
    expect(screen.queryByTestId("offline-banner")).toBeNull();
  });
});

describe("toast leave animation", () => {
  it("plays the leave animation for 180ms after a dismiss, then removes the toast", () => {
    vi.useFakeTimers();
    stubReducedMotion(false);
    setup();
    const id = show({ message: "leaving", tone: "error" });
    act(() => api.dismiss(id));
    expect(screen.getByTestId("toast")).toHaveClass("toast", "leaving");
    tick(TOAST_LEAVE_MS - 1);
    expect(screen.getByText("leaving")).toBeInTheDocument();
    tick(1);
    expect(screen.queryByText("leaving")).toBeNull();
  });

  it("does not run an Undo again from a toast that is already leaving", () => {
    vi.useFakeTimers();
    stubReducedMotion(false);
    setup();
    const onClick = vi.fn();
    show({ message: "undo me", action: { label: "Undo", onClick } });
    const undo = screen.getByRole("button", { name: "Undo" });
    fireEvent.click(undo);
    fireEvent.click(undo);
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(onClick).toHaveBeenCalledTimes(1);
    tick(TOAST_LEAVE_MS);
    expect(screen.queryByText("undo me")).toBeNull();
  });

  it("removes the toast at once under reduced motion", () => {
    vi.useFakeTimers();
    stubReducedMotion(true);
    setup();
    const id = show({ message: "calm", tone: "error" });
    act(() => api.dismiss(id));
    expect(screen.queryByText("calm")).toBeNull();
  });

  it("styles the leave as the design's m-leave keyframes, off under reduced motion", () => {
    const css = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), "overlays.css"), "utf8");
    expect(css).toMatch(/\.toast\.leaving\s*{\s*animation: m-leave 0\.18s ease-in forwards;/);
    expect(css).toMatch(/@keyframes m-leave\s*{\s*to\s*{\s*opacity: 0;\s*transform: translateY\(6px\) scale\(0\.97\);/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*{[^}]*\.toast\.leaving\s*{\s*animation: none;/);
  });
});
