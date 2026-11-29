import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CONFIRM_DELETE_BODY, confirmDeleteTitle, useConfirmDelete } from "./confirm-dialog";

function Harness({ onResult, label = "Buy milk" }: { onResult: (ok: boolean) => void; label?: string }) {
  const { confirmDelete, dialog } = useConfirmDelete();
  return (
    <>
      <button type="button" onClick={() => void confirmDelete({ label }).then(onResult)}>
        delete
      </button>
      {dialog}
    </>
  );
}

function Twice({ first, second }: { first: (ok: boolean) => void; second: (ok: boolean) => void }) {
  const { confirmDelete, dialog } = useConfirmDelete();
  return (
    <>
      <button type="button" onClick={() => void confirmDelete({ label: "A" }).then(first)}>
        ask a
      </button>
      <button type="button" onClick={() => void confirmDelete({ label: "B" }).then(second)}>
        ask b
      </button>
      {dialog}
    </>
  );
}

async function ask() {
  const trigger = screen.getByRole("button", { name: "delete" });
  await userEvent.click(trigger);
  return trigger;
}

describe("useConfirmDelete", () => {
  it("shows no dialog until asked", () => {
    render(<Harness onResult={vi.fn()} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("asks in an alertdialog titled with the label, with the undo line, and focuses Cancel", async () => {
    render(<Harness onResult={vi.fn()} />);
    await ask();
    const dialog = screen.getByRole("alertdialog", { name: "Delete Buy milk?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription(CONFIRM_DELETE_BODY);
    expect(screen.getByRole("heading", { name: confirmDeleteTitle("Buy milk") })).toBeInTheDocument();
    expect(screen.getByText("You can still undo for a few seconds after deleting.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("resolves true on Delete and closes", async () => {
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);
    await ask();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(true));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("resolves false on Cancel", async () => {
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);
    await ask();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("cancels on Escape and returns focus to the control that asked", async () => {
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);
    const trigger = await ask();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
    expect(onResult).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("cancels on a press on the scrim and returns focus", async () => {
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);
    const trigger = await ask();
    await userEvent.click(screen.getByTestId("modal-scrim"));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
    expect(onResult).toHaveBeenCalledOnce();
    expect(trigger).toHaveFocus();
  });

  it("does not answer on a press inside the card", async () => {
    const onResult = vi.fn();
    render(<Harness onResult={onResult} />);
    await ask();
    await userEvent.click(screen.getByRole("alertdialog"));
    expect(onResult).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("answers an earlier question with false when asked again", async () => {
    const first = vi.fn();
    const second = vi.fn();
    render(<Twice first={first} second={second} />);
    await userEvent.click(screen.getByRole("button", { name: "ask a" }));
    await userEvent.click(screen.getByRole("button", { name: "ask b" }));
    await waitFor(() => expect(first).toHaveBeenCalledWith(false));
    expect(await screen.findByRole("alertdialog", { name: "Delete B?" })).toBeInTheDocument();
    expect(second).not.toHaveBeenCalled();
  });

  it("resolves false when its owner unmounts while asking", async () => {
    const onResult = vi.fn();
    const { unmount } = render(<Harness onResult={onResult} />);
    await ask();
    unmount();
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(false));
  });
});
