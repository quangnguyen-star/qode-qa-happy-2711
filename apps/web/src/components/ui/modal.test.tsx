import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./modal";
import { Popover } from "./popover";

function Harness({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  const close = () => {
    onClose?.();
    setOpen(false);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        open
      </button>
      {open && (
        <Modal label="Edit todo" onClose={close}>
          <input aria-label="name" />
          <button type="button">save</button>
        </Modal>
      )}
    </>
  );
}

async function openModal() {
  const trigger = screen.getByRole("button", { name: "open" });
  await userEvent.click(trigger);
  return trigger;
}

function PickInitial() {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <Modal label="Pick" initialFocus={ref} onClose={() => undefined}>
      <button type="button">first</button>
      <button type="button" ref={ref}>
        second
      </button>
    </Modal>
  );
}

// The first modal closes and the second opens in one commit, as when the palette runs New todo.
function Handoff() {
  const [step, setStep] = useState<"idle" | "first" | "second">("idle");
  return (
    <>
      <button type="button" onClick={() => setStep("first")}>
        open first
      </button>
      {step === "first" && (
        <Modal label="First" onClose={() => setStep("idle")}>
          <button type="button" onClick={() => setStep("second")}>
            go on
          </button>
        </Modal>
      )}
      {step === "second" && (
        <Modal label="Second" onClose={() => setStep("idle")}>
          <input aria-label="second field" />
        </Modal>
      )}
    </>
  );
}

describe("Modal", () => {
  it("renders a labelled modal dialog over a scrim", async () => {
    render(<Harness />);
    await openModal();
    const dialog = screen.getByRole("dialog", { name: "Edit todo" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveClass("modal");
    expect(screen.getByTestId("modal-scrim")).toHaveClass("scrim", "center");
  });

  it("moves focus to the first control and returns it to the opener on close", async () => {
    render(<Harness />);
    const trigger = await openModal();
    expect(screen.getByLabelText("name")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("returns focus to the original opener when the modal that opened it unmounts in the same commit", async () => {
    render(<Handoff />);
    const opener = screen.getByRole("button", { name: "open first" });
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("button", { name: "go on" }));
    expect(screen.getByLabelText("second field")).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("closes on Escape", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await openModal();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes on a press on the scrim and returns focus", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const trigger = await openModal();
    await userEvent.click(screen.getByTestId("modal-scrim"));
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("stays open on a press inside the card", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await openModal();
    await userEvent.click(screen.getByRole("dialog"));
    await userEvent.click(screen.getByRole("button", { name: "save" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("focuses initialFocus instead of the first control", () => {
    render(<PickInitial />);
    expect(screen.getByRole("button", { name: "second" })).toHaveFocus();
  });

  it("keeps a control that already holds focus", () => {
    render(
      <Modal label="Auto" onClose={() => undefined}>
        <button type="button">first</button>
        <input aria-label="auto" autoFocus />
      </Modal>,
    );
    expect(screen.getByLabelText("auto")).toHaveFocus();
  });

  it("wraps Tab and Shift+Tab inside the card", async () => {
    render(<Harness />);
    await openModal();
    const name = screen.getByLabelText("name");
    const save = screen.getByRole("button", { name: "save" });
    await userEvent.tab();
    expect(save).toHaveFocus();
    await userEvent.tab();
    expect(name).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(save).toHaveFocus();
  });

  it("lets a child that handled Escape keep the modal open", async () => {
    const onClose = vi.fn();
    render(
      <Modal label="Child" onClose={onClose}>
        <input aria-label="search" onKeyDown={(e) => e.key === "Escape" && e.preventDefault()} />
      </Modal>,
    );
    await userEvent.keyboard("{Escape}");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes only the innermost of two open modals on Escape", async () => {
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <>
        <Modal label="Outer" onClose={outer}>
          <button type="button">outer control</button>
        </Modal>
        <Modal label="Inner" onClose={inner}>
          <button type="button">inner control</button>
        </Modal>
      </>,
    );
    await userEvent.keyboard("{Escape}");
    expect(inner).toHaveBeenCalledOnce();
    expect(outer).not.toHaveBeenCalled();
  });

  it("lets an open popover take Escape before the modal", async () => {
    const onModal = vi.fn();
    const onPopover = vi.fn();
    render(
      <Modal label="Host" onClose={onModal}>
        <div>
          <button type="button">toggle</button>
          <Popover role="menu" aria-label="Menu" onClose={onPopover} />
        </div>
      </Modal>,
    );
    await userEvent.keyboard("{Escape}");
    expect(onPopover).toHaveBeenCalledOnce();
    expect(onModal).not.toHaveBeenCalled();
  });

  it("sizes and places by variant", () => {
    render(
      <Modal label="Palette" variant="palette" onClose={() => undefined}>
        <input aria-label="query" />
      </Modal>,
    );
    expect(screen.getByRole("dialog")).toHaveClass("modal", "palette");
    expect(screen.getByTestId("modal-scrim")).not.toHaveClass("center");
  });

  it("supports the alertdialog role and a stacking order", () => {
    render(
      <Modal role="alertdialog" variant="alert" zIndex={50} label="Sure?" onClose={() => undefined}>
        <button type="button">ok</button>
      </Modal>,
    );
    expect(screen.getByRole("alertdialog", { name: "Sure?" })).toHaveClass("alert");
    expect(screen.getByTestId("modal-scrim")).toHaveStyle({ zIndex: "50" });
  });
});
