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

  it("does not fire onClick while disabled", async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Save
      </Button>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("Button variants", () => {
  it("maps every variant to the design's modifier class", () => {
    render(
      <>
        <Button variant="primary">A</Button>
        <Button variant="default">B</Button>
        <Button variant="secondary">C</Button>
        <Button variant="outline">D</Button>
        <Button variant="ghost">E</Button>
        <Button variant="danger">F</Button>
        <Button variant="destructive">G</Button>
      </>,
    );
    const cls = (name: string) => screen.getByRole("button", { name }).className.split(/\s+/);
    expect(cls("A")).toEqual(["btn"]);
    expect(cls("B")).toEqual(["btn"]);
    expect(cls("C")).toEqual(["btn", "sec"]);
    expect(cls("D")).toEqual(["btn", "out"]);
    expect(cls("E")).toEqual(["btn", "ghost"]);
    expect(cls("F")).toEqual(["btn", "danger"]);
    expect(cls("G")).toEqual(["btn", "danger"]);
  });

  it("maps the sizes to sm, ib and tall", () => {
    render(
      <>
        <Button size="default">A</Button>
        <Button size="sm">B</Button>
        <Button size="icon" aria-label="C" />
        <Button size="icon-sm" aria-label="D" />
        <Button size="tall">E</Button>
      </>,
    );
    const cls = (name: string) => screen.getByRole("button", { name }).className.split(/\s+/);
    expect(cls("A")).toEqual(["btn"]);
    expect(cls("B")).toEqual(["btn", "sm"]);
    expect(cls("C")).toEqual(["btn", "ib"]);
    expect(cls("D")).toEqual(["btn", "sm", "ib"]);
    expect(cls("E")).toEqual(["btn", "tall"]);
  });

  it("adds sel only when selected", () => {
    render(
      <>
        <Button selected>On</Button>
        <Button>Off</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "On" })).toHaveClass("sel");
    expect(screen.getByRole("button", { name: "Off" })).not.toHaveClass("sel");
  });

  it("lets a utility class on the call site ride along with the block", () => {
    render(<Button className="w-full">Wide</Button>);
    expect(screen.getByRole("button", { name: "Wide" })).toHaveClass("btn", "w-full");
  });

  it("renders a link with the button look through asChild", () => {
    render(
      <Button asChild variant="secondary">
        <a href="/x">Go</a>
      </Button>,
    );
    expect(screen.getByRole("link", { name: "Go" })).toHaveClass("btn", "sec");
  });
});
