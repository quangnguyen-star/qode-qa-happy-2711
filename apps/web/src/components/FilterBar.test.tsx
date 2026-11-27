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

test("tag chips reflect selection with aria-pressed and toggle on click", async () => {
  const props = setup({ selected: ["urgent"] });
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
  expect(screen.getByTestId("priority-filter-high").getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByTestId("priority-filter-low").getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByTestId("filters-clear")).toBeTruthy();
  await userEvent.click(screen.getByTestId("priority-filter-low"));
  await userEvent.click(screen.getByTestId("category-filter-in_progress"));
  expect(onPriority).toHaveBeenCalledWith("low");
  expect(onStageCategory).toHaveBeenCalledWith("in_progress");
});
