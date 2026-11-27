import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button";

describe("Button", () => {
  it("renders its label and fires onClick", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Save</Button>);

    const btn = screen.getByRole("button", { name: "Save" });
    expect(btn).toBeInTheDocument();

    await userEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe("Button variants", () => {
  it("renders the four kinds and keeps outline working", () => {
    render(
      <>
        <Button variant="primary">A</Button>
        <Button variant="secondary">B</Button>
        <Button variant="danger">C</Button>
        <Button variant="ghost">D</Button>
        <Button variant="outline">E</Button>
      </>,
    );
    expect(screen.getAllByRole("button")).toHaveLength(5);
    expect(screen.getByRole("button", { name: "C" }).className).toContain("destructive");
  });

  it("has a 44px touch target and focus ring classes", () => {
    render(<Button>Go</Button>);
    const cls = screen.getByRole("button", { name: "Go" }).className;
    expect(cls).toContain("pointer-coarse:min-h-11");
    expect(cls).toContain("focus-visible:ring-2");
  });
});
