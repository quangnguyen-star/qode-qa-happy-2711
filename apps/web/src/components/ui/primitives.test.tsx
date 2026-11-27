import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmInline } from "./confirm-inline";
import { EmptyState } from "./empty-state";
import { ErrorNotice } from "./error-notice";
import { Field } from "./field";
import { Input } from "./input";
import { ListSkeleton } from "./skeleton";
import { ToastProvider, useToast } from "./toast";
import { useUndoableDelete } from "./use-undoable-delete";

afterEach(() => {
  vi.useRealTimers();
});

describe("Field", () => {
  it("links the label, hint and error to the control", () => {
    render(
      <Field id="title" label="Title" hint="Short and clear" error="Title is required">
        <Input />
      </Field>,
    );
    const input = screen.getByLabelText("Title");
    expect(input).toHaveAttribute("id", "title");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.getAttribute("aria-describedby")).toBe("title-hint title-error");
    expect(screen.getByText("Title is required")).toHaveAttribute("id", "title-error");
  });

  it("is not invalid without an error", () => {
    render(
      <Field id="x" label="X">
        <Input />
      </Field>,
    );
    expect(screen.getByLabelText("X")).not.toHaveAttribute("aria-invalid");
    expect(screen.getByLabelText("X")).not.toHaveAttribute("aria-describedby");
  });
});

describe("ListSkeleton, EmptyState, ErrorNotice", () => {
  it("shows a labelled busy region instead of bare Loading text", () => {
    render(<ListSkeleton rows={2} label="Loading todos" />);
    expect(screen.getByRole("status", { name: "Loading todos" })).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText(/^Loading/)).toBeNull();
  });

  it("empty state has one primary button that calls onClick", async () => {
    const onClick = vi.fn();
    render(<EmptyState title="No todos" body="Add your first todo." action={{ label: "Add todo", onClick }} />);
    await userEvent.click(screen.getByRole("button", { name: "Add todo" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("empty state renders a link when given an href", () => {
    render(<EmptyState title="Gone" body="Nothing here." action={{ label: "Home", href: "/" }} />);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
  });

  it("error notice is an alert with retry", async () => {
    const retry = vi.fn();
    render(<ErrorNotice message="Check your connection." retry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Check your connection.");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

describe("ConfirmInline", () => {
  it("focuses confirm, cancels on Escape and confirms on click", async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmInline message="Delete this todo?" onConfirm={onConfirm} onCancel={onCancel} />);
    const confirm = screen.getByRole("button", { name: "Delete" });
    expect(confirm).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledOnce();
    await userEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});

function Harness({ commit }: { commit: () => Promise<void> }) {
  const [hidden, setHidden] = useState(false);
  const { remove } = useUndoableDelete({
    label: "Todo",
    commit,
    onHide: () => setHidden(true),
    onRestore: () => setHidden(false),
  });
  return (
    <div>
      {!hidden && <span>item</span>}
      <button type="button" onClick={remove}>
        remove
      </button>
    </div>
  );
}

function renderHarness(commit: () => Promise<void>) {
  return render(
    <ToastProvider>
      <Harness commit={commit} />
    </ToastProvider>,
  );
}

async function clickRemove() {
  await act(async () => {
    screen.getByRole("button", { name: "remove" }).click();
  });
}

describe("useUndoableDelete", () => {
  it("hides, toasts, and commits after 5 seconds", async () => {
    vi.useFakeTimers();
    const commit = vi.fn().mockResolvedValue(undefined);
    renderHarness(commit);
    await clickRemove();
    expect(screen.queryByText("item")).toBeNull();
    expect(screen.getByText("Todo deleted")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    expect(commit).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(commit).toHaveBeenCalledOnce();
    expect(screen.queryByText("Todo deleted")).toBeNull();
  });

  it("Undo cancels the commit and restores the item", async () => {
    vi.useFakeTimers();
    const commit = vi.fn().mockResolvedValue(undefined);
    renderHarness(commit);
    await clickRemove();
    await act(async () => {
      screen.getByRole("button", { name: "Undo" }).click();
    });
    expect(screen.getByText("item")).toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(6000);
    });
    expect(commit).not.toHaveBeenCalled();
  });

  it("commits on pagehide and on unmount", async () => {
    vi.useFakeTimers();
    const commit = vi.fn().mockResolvedValue(undefined);
    const view = renderHarness(commit);
    await clickRemove();
    await act(async () => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(commit).toHaveBeenCalledOnce();

    await clickRemove();
    view.unmount();
    expect(commit).toHaveBeenCalledTimes(2);
  });

  it("restores the item and reports when the delete fails", async () => {
    vi.useFakeTimers();
    const commit = vi.fn().mockRejectedValue(new Error("server said no"));
    renderHarness(commit);
    await clickRemove();
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    vi.useRealTimers();
    await waitFor(() => expect(screen.getByText("item")).toBeInTheDocument());
    expect(screen.getByText(/Could not delete Todo/)).toBeInTheDocument();
  });
});

describe("ToastProvider", () => {
  it("renders messages in a polite live region", async () => {
    function Show() {
      const toast = useToast();
      return (
        <button type="button" onClick={() => toast.show({ message: "Saved", tone: "success" })}>
          go
        </button>
      );
    }
    render(
      <ToastProvider>
        <Show />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "go" }));
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
  });
});
