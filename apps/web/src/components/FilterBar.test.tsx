import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { FilterBar } from "./FilterBar";

function setup(over: Partial<React.ComponentProps<typeof FilterBar>> = {}) {
  const props = {
    tags: ["home", "urgent"],
    selected: [] as string[],
    search: "",
    onSearch: vi.fn(),
    onToggle: vi.fn(),
    onClear: vi.fn(),
    ...over,
  };
  render(<FilterBar {...props} />);
  return props;
}

async function openPopover() {
  await userEvent.click(screen.getByTestId("filters-popover-toggle"));
}

test("tag chips reflect selection with aria-pressed and toggle on click", async () => {
  const props = setup({ selected: ["urgent"] });
  await openPopover();
  const chips = screen.getAllByTestId("tag-filter");
  expect(chips[0].getAttribute("aria-pressed")).toBe("false");
  expect(chips[1].getAttribute("aria-pressed")).toBe("true");
  await userEvent.click(chips[0]);
  expect(props.onToggle).toHaveBeenCalledWith("home");
});

test("Clear filters is hidden when no filter is active", () => {
  setup();
  expect(screen.queryByTestId("filters-clear")).toBeNull();
});

test("Clear filters shows for a search and calls onClear", async () => {
  const props = setup({ search: "milk" });
  await openPopover();
  await userEvent.click(screen.getByTestId("filters-clear"));
  expect(props.onClear).toHaveBeenCalled();
});

test("the labelled search input reports typing", async () => {
  const props = setup();
  await userEvent.type(screen.getByLabelText("Search todos"), "a");
  expect(props.onSearch).toHaveBeenCalledWith("a");
});

test("priority and stage category chips toggle and count as active filters", async () => {
  const onPriority = vi.fn();
  const onStageCategory = vi.fn();
  setup({ priority: ["high"], onPriority, stageCategory: [], onStageCategory });
  await openPopover();
  expect(screen.getByTestId("priority-filter-high").getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByTestId("priority-filter-low").getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByTestId("filters-clear")).toBeTruthy();
  await userEvent.click(screen.getByTestId("priority-filter-low"));
  await userEvent.click(screen.getByTestId("category-filter-in_progress"));
  expect(onPriority).toHaveBeenCalledWith("low");
  expect(onStageCategory).toHaveBeenCalledWith("in_progress");
});

test("Clear all and a chip per active filter appear outside the popover", async () => {
  const props = setup({ search: "milk", selected: ["home"] });
  expect(screen.getAllByTestId("filter-chip")).toHaveLength(2);
  await userEvent.click(screen.getByTestId("filters-clear-all"));
  expect(props.onClear).toHaveBeenCalled();
});

test("compact: an icon toggle opens a popover that holds the search box, and the quick Overdue chip is left out", async () => {
  const props = setup({ compact: true, onDue: vi.fn(), overdueCount: 2 });
  expect(screen.queryByTestId("quick-overdue")).toBeNull();
  expect(screen.queryByTestId("filters-popover")).toBeNull();
  const toggle = screen.getByTestId("filters-popover-toggle");
  expect(toggle).toHaveAccessibleName("Filters");
  await userEvent.click(toggle);
  expect(screen.getByTestId("filters-popover")).toContainElement(screen.getByLabelText("Search todos"));
  await userEvent.type(screen.getByLabelText("Search todos"), "a");
  expect(props.onSearch).toHaveBeenCalledWith("a");
});

test("compact: focusing the hidden search box opens the popover, and the toggle shows the active count", async () => {
  setup({ compact: true, search: "milk", selected: ["home"] });
  expect(screen.getByTestId("filters-popover-toggle")).toHaveAccessibleName("Filters (2)");
  expect(screen.queryByTestId("filters-popover")).toBeNull();
  await userEvent.click(screen.getByTestId("todo-search"));
  expect(screen.getByTestId("filters-popover")).toBeTruthy();
});

test("removing a tag chip toggles that tag", async () => {
  const props = setup({ selected: ["home"] });
  await userEvent.click(screen.getByTestId("filter-chip"));
  expect(props.onToggle).toHaveBeenCalledWith("home");
});
