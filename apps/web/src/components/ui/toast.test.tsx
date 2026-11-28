import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast, type ToastOptions } from "./toast";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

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
