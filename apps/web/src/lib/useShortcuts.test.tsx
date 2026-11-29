import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PALETTE_EVENT, useShortcuts } from "./useShortcuts";

function Probe() {
  useShortcuts(true);
  return (
    <>
      <input aria-label="New todo" data-testid="todo-input" />
      <input aria-label="Search" data-testid="todo-search" />
      <textarea aria-label="Notes" />
      <div contentEditable suppressContentEditableWarning data-testid="rich">
        rich
      </div>
    </>
  );
}

function setup(dialog?: ReactNode) {
  return render(
    <>
      <Probe />
      {dialog}
    </>,
  );
}

// fireEvent returns false when the handler called preventDefault, i.e. when the shortcut fired.
const press = (key: string, target: Element = document.body, init: KeyboardEventInit = {}) =>
  !fireEvent.keyDown(target, { key, ...init });

beforeEach(() => {
  window.history.replaceState({}, "", "/");
});
afterEach(() => {
  window.history.replaceState({}, "", "/");
});

test("n, / and ? work while the non-modal right column is open", () => {
  setup(<div role="dialog" aria-modal="false" aria-label="Notifications and settings" tabIndex={-1} />);

  expect(press("n")).toBe(true);
  expect(screen.getByTestId("todo-input")).toHaveFocus();

  expect(press("/")).toBe(true);
  expect(screen.getByTestId("todo-search")).toHaveFocus();

  expect(press("?")).toBe(true);
  expect(window.location.pathname).toBe("/help");
});

test.each([
  ["a modal dialog", <div key="m" role="dialog" aria-modal="true" aria-label="Command palette" />],
  ["a dialog that does not say it is non-modal", <div key="d" role="dialog" aria-label="Product tour" />],
  ["an alert dialog", <div key="a" role="alertdialog" aria-label="Delete todo" />],
])("n, / and ? are ignored while %s is open", (_name, dialog) => {
  setup(dialog);

  for (const key of ["n", "/", "?"]) expect(press(key)).toBe(false);
  expect(document.body).toHaveFocus();
  expect(window.location.pathname).toBe("/");
});

test("n, / and ? are ignored while typing in a field", () => {
  setup();
  const fields = [screen.getByTestId("todo-input"), screen.getByLabelText("Notes"), screen.getByTestId("rich")];

  for (const field of fields) {
    for (const key of ["n", "/", "?"]) expect(press(key, field)).toBe(false);
  }
  expect(window.location.pathname).toBe("/");
});

test("Ctrl K still opens the command palette whatever dialog is open", () => {
  const opened = vi.fn();
  window.addEventListener(PALETTE_EVENT, opened);
  setup(<div role="dialog" aria-modal="true" aria-label="Product tour" />);

  expect(press("k", document.body, { ctrlKey: true })).toBe(true);
  expect(opened).toHaveBeenCalledTimes(1);
  window.removeEventListener(PALETTE_EVENT, opened);
});
