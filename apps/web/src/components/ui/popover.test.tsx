import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MenuItem, Popover } from "./popover";

function Anchored({ onClose, pad }: { onClose?: () => void; pad?: boolean }) {
  return (
    <div>
      <div>
        <button type="button">toggle</button>
        <Popover role="menu" aria-label="Actions" pad={pad} onClose={onClose}>
          <MenuItem role="menuitem">Edit</MenuItem>
          <MenuItem role="menuitem" on>
            Share
          </MenuItem>
          <MenuItem role="menuitem" danger>
            Delete
          </MenuItem>
        </Popover>
      </div>
      <button type="button">outside</button>
    </div>
  );
}

describe("Popover", () => {
  it("renders the .pop surface with .mi rows and their modifiers", () => {
    render(<Anchored />);
    const menu = screen.getByRole("menu", { name: "Actions" });
    expect(menu).toHaveClass("pop");
    expect(menu).not.toHaveClass("pad");
    expect(screen.getByRole("menuitem", { name: "Edit" })).toHaveClass("mi");
    expect(screen.getByRole("menuitem", { name: "Edit" })).toHaveAttribute("type", "button");
    expect(screen.getByRole("menuitem", { name: "Share" })).toHaveClass("mi", "on");
    expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveClass("mi", "danger");
  });

  it("uses the padded form size with pad", () => {
    render(<Anchored pad />);
    expect(screen.getByRole("menu")).toHaveClass("pop", "pad");
  });

  it("closes on Escape", async () => {
    const onClose = vi.fn();
    render(<Anchored onClose={onClose} />);
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes on a press outside, not on a press in the popover or its toggle", async () => {
    const onClose = vi.fn();
    render(<Anchored onClose={onClose} />);
    await userEvent.click(screen.getByRole("menuitem", { name: "Edit" }));
    await userEvent.click(screen.getByRole("button", { name: "toggle" }));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "outside" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("leaves dismissal to the owner when onClose is omitted", async () => {
    render(<Anchored />);
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "outside" }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("forwards clicks on a row", async () => {
    const onClick = vi.fn();
    render(
      <Popover>
        <MenuItem onClick={onClick}>Rename</MenuItem>
      </Popover>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
