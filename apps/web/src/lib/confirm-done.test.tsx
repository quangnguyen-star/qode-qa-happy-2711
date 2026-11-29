import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import {
  confirmDoneMessage,
  markedDoneMessage,
  markedTitleDoneMessage,
  reopenedMessage,
  useConfirmDone,
} from "./confirm-done";

test("messages handle singular and plural", () => {
  expect(confirmDoneMessage(1)).toBe("1 subtask is still open. Mark done anyway?");
  expect(confirmDoneMessage(3)).toBe("3 subtasks are still open. Mark done anyway?");
  expect(markedDoneMessage(1)).toBe("Marked done with 1 open subtask");
  expect(markedDoneMessage(2)).toBe("Marked done with 2 open subtasks");
});

test("the done and reopened toasts quote the title", () => {
  expect(markedTitleDoneMessage("Pay rent")).toBe('Marked "Pay rent" done');
  expect(reopenedMessage("Pay rent")).toBe('Reopened "Pay rent"');
});

function Harness({ onResult }: { onResult: (ok: boolean) => void }) {
  const { confirmDone, dialog } = useConfirmDone();
  return (
    <>
      <button onClick={() => void confirmDone({ subtaskCount: 3, subtasksDone: 1 }).then(onResult)}>go</button>
      <button onClick={() => void confirmDone({ subtaskCount: 2, subtasksDone: 2 }).then(onResult)}>none</button>
      {dialog}
    </>
  );
}

test("resolves true without a prompt when no subtask is open", async () => {
  const onResult = vi.fn();
  render(<Harness onResult={onResult} />);
  await userEvent.click(screen.getByText("none"));
  await act(async () => {});
  expect(onResult).toHaveBeenCalledWith(true);
  expect(screen.queryByRole("group", { name: "Confirm action" })).toBeNull();
});

test("prompts with a plural message and resolves with the answer", async () => {
  const onResult = vi.fn();
  render(<Harness onResult={onResult} />);
  await userEvent.click(screen.getByText("go"));
  expect(screen.getByText("2 subtasks are still open. Mark done anyway?")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await act(async () => {});
  expect(onResult).toHaveBeenCalledWith(false);
});
