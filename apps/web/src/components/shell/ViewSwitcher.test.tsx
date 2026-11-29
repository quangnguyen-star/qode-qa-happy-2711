import { render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router, useLocation } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { beforeEach, describe, expect, it } from "vitest";
import { isTodoView, LAST_TODO_VIEW_KEY, useLastTodoView, ViewSwitcher } from "./ViewSwitcher";

beforeEach(() => localStorage.clear());

function Switcher() {
  const [location] = useLocation();
  return (
    <>
      <ViewSwitcher location={location} />
      <p data-testid="where">{location}</p>
    </>
  );
}

function renderAt(path: string) {
  const { hook } = memoryLocation({ path });
  render(
    <Router hook={hook}>
      <Switcher />
    </Router>,
  );
}

describe("ViewSwitcher", () => {
  it("is a tablist named Todo views with a tab link per view", () => {
    renderAt("/");
    const list = screen.getByRole("tablist", { name: "Todo views" });
    expect(list).toBe(screen.getByTestId("view-switcher"));
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["List", "Board", "Timeline"]);
    expect(tabs.map((t) => t.getAttribute("href"))).toEqual(["/", "/board", "/timeline"]);
    for (const tab of tabs) {
      expect(tab.tagName).toBe("A");
      expect(list).toContainElement(tab);
    }
  });

  it.each([
    ["/", "List"],
    ["/board", "Board"],
    ["/timeline", "Timeline"],
  ])("selects only %s", (path, name) => {
    renderAt(path);
    expect(screen.getByRole("tab", { selected: true })).toHaveAccessibleName(name);
    expect(screen.getAllByRole("tab", { selected: false })).toHaveLength(2);
  });

  it("follows a tab to its view", async () => {
    renderAt("/");
    await userEvent.click(screen.getByRole("tab", { name: "Board" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/board");
    expect(screen.getByRole("tab", { selected: true })).toHaveAccessibleName("Board");
    await userEvent.click(screen.getByRole("tab", { name: "Timeline" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/timeline");
  });

  it("moves focus between tabs with the arrow keys, wrapping, and Home and End", async () => {
    renderAt("/");
    const [list, board, timeline] = screen.getAllByRole("tab");
    list.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(board).toHaveFocus();
    await userEvent.keyboard("{End}");
    expect(timeline).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    expect(list).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    expect(timeline).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(list).toHaveFocus();
    expect(screen.getByTestId("where")).toHaveTextContent("/");
  });
});

describe("isTodoView", () => {
  it("is true for the list, board and timeline only", () => {
    expect(["/", "/board", "/timeline"].every(isTodoView)).toBe(true);
    expect(["/progress", "/shared", "/profile", "/settings", "/help", "/workflow", "/boards", ""].some(isTodoView)).toBe(false);
  });
});

describe("useLastTodoView", () => {
  it("answers the list until a todo view has been visited", () => {
    const { result } = renderHook(() => useLastTodoView("/progress"));
    expect(result.current).toBe("/");
  });

  it("is the current view on a todo view, and remembers it", () => {
    const { result } = renderHook(() => useLastTodoView("/board"));
    expect(result.current).toBe("/board");
    expect(localStorage.getItem(LAST_TODO_VIEW_KEY)).toBe("/board");
  });

  it("goes back to the last view after the user leaves the todos", () => {
    let location = "/timeline";
    const { result, rerender } = renderHook(() => useLastTodoView(location));
    expect(result.current).toBe("/timeline");
    location = "/settings";
    rerender();
    expect(result.current).toBe("/timeline");
    location = "/board";
    rerender();
    expect(result.current).toBe("/board");
    location = "/help";
    rerender();
    expect(result.current).toBe("/board");
  });

  it("reads the view stored by an earlier visit", () => {
    localStorage.setItem(LAST_TODO_VIEW_KEY, "/timeline");
    const { result } = renderHook(() => useLastTodoView("/shared"));
    expect(result.current).toBe("/timeline");
  });

  it("ignores a stored value that is not a todo view", () => {
    localStorage.setItem(LAST_TODO_VIEW_KEY, "/profile");
    const { result } = renderHook(() => useLastTodoView("/shared"));
    expect(result.current).toBe("/");
  });
});
