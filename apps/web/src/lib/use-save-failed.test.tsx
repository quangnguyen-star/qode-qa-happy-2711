import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { saveFailed, TOAST_RETRY } from "@/lib/messages";
import { useSaveFailed } from "./use-save-failed";

function Probe({ retry }: { retry: () => void }) {
  const failed = useSaveFailed();
  return (
    <button type="button" onClick={() => failed("save the todo", retry)}>
      fail
    </button>
  );
}

describe("useSaveFailed", () => {
  it("shows an error toast whose Retry re-runs the save", () => {
    const retry = vi.fn();
    render(
      <ToastProvider>
        <Probe retry={retry} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText("fail"));
    expect(screen.getByRole("alert").textContent).toContain(saveFailed("save the todo"));
    fireEvent.click(screen.getByRole("button", { name: TOAST_RETRY }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
