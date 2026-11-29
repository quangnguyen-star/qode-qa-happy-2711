import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ShellListProvider, useShellList } from "./ShellContext";

function Probe() {
  const { selected, select } = useShellList();
  return (
    <>
      <p data-testid="selected">{selected ? `${selected.id}:${selected.name}` : "none"}</p>
      <button type="button" onClick={() => select({ id: "l1", name: "Work" })}>
        pick
      </button>
      <button type="button" onClick={() => select(null)}>
        clear
      </button>
    </>
  );
}

describe("useShellList", () => {
  it("reads no list and ignores select outside a provider", () => {
    render(<Probe />);
    expect(screen.getByTestId("selected")).toHaveTextContent("none");
    act(() => screen.getByRole("button", { name: "pick" }).click());
    expect(screen.getByTestId("selected")).toHaveTextContent("none");
  });

  it("stores the selected list and clears it", () => {
    render(
      <ShellListProvider>
        <Probe />
      </ShellListProvider>,
    );
    act(() => screen.getByRole("button", { name: "pick" }).click());
    expect(screen.getByTestId("selected")).toHaveTextContent("l1:Work");
    act(() => screen.getByRole("button", { name: "clear" }).click());
    expect(screen.getByTestId("selected")).toHaveTextContent("none");
  });

  it("keeps select stable and skips re-renders for an unchanged list", () => {
    const seen: unknown[] = [];
    let renders = 0;
    function Spy() {
      const { select } = useShellList();
      seen.push(select);
      renders += 1;
      return (
        <button type="button" onClick={() => select({ id: "l1", name: "Work" })}>
          same
        </button>
      );
    }
    render(
      <ShellListProvider>
        <Spy />
      </ShellListProvider>,
    );
    act(() => screen.getByRole("button", { name: "same" }).click());
    const afterFirst = renders;
    act(() => screen.getByRole("button", { name: "same" }).click());
    expect(renders).toBe(afterFirst);
    expect(new Set(seen).size).toBe(1);
  });
});
