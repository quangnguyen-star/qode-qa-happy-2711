import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { Stage } from "@/lib/api";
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

const stage = (id: string, name: string, category: Stage["category"]): Stage => ({
  id,
  name,
  color: "#888888",
  position: 0,
  category,
  allowedNext: null,
});

test("the design's row draws the search box and the Filters button up front, not inside a popover", () => {
  setup();
  const search = screen.getByRole("searchbox", { name: "Search todos" });
  expect(search).toHaveAttribute("placeholder", "Search by title");
  expect(search.closest(".sr-only")).toBeNull();
  expect(search).not.toHaveAttribute("tabindex");
  expect(screen.queryByTestId("filters-popover")).toBeNull();
  expect(screen.getByTestId("filters-popover-toggle")).toHaveTextContent("Filters");
  expect(screen.getByTestId("filters-popover-toggle")).toHaveAttribute("aria-expanded", "false");
});

test("the Filters button counts the active filters and its popover is the design's .pop", async () => {
  setup({ search: "milk", selected: ["home"] });
  const toggle = screen.getByTestId("filters-popover-toggle");
  expect(toggle).toHaveTextContent("Filters (2)");
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("group", { name: "Filters" })).toHaveClass("pop", "pad");
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByTestId("filters-popover")).toBeNull();
});

test("the Overdue chip carries the count and toggles the overdue filter", async () => {
  const onDue = vi.fn();
  setup({ onDue, overdueCount: 3, due: "overdue" });
  const chip = screen.getByTestId("quick-overdue");
  expect(chip).toHaveTextContent("Overdue (3)");
  expect(chip).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(chip);
  expect(onDue).toHaveBeenCalledWith("overdue");
});

test("Show done is only drawn when onShowDone is given", () => {
  setup({ showDone: false, doneCount: 4 });
  expect(screen.queryByTestId("show-done-toggle")).toBeNull();
});

test("Show done carries the done count, is not pressed, and asks to show them", async () => {
  const onShowDone = vi.fn();
  setup({ showDone: false, onShowDone, doneCount: 20 });
  const chip = screen.getByRole("button", { name: "Show done (20)" });
  expect(chip).toHaveAttribute("aria-pressed", "false");
  expect(chip).toBeEnabled();
  await userEvent.click(chip);
  expect(onShowDone).toHaveBeenCalledWith(true);
});

test("Show done reads Hide done, pressed, once done todos are shown, and asks to hide them", async () => {
  const onShowDone = vi.fn();
  setup({ showDone: true, onShowDone, doneCount: 20 });
  const chip = screen.getByRole("button", { name: "Hide done" });
  expect(chip).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(chip);
  expect(onShowDone).toHaveBeenCalledWith(false);
});

test("Show done without a count drops the number, and a missing showDone counts as hidden", () => {
  setup({ onShowDone: vi.fn() });
  const chip = screen.getByTestId("show-done-toggle");
  expect(chip).toHaveTextContent("Show done");
  expect(chip).not.toHaveTextContent("(");
  expect(chip).toHaveAttribute("aria-pressed", "false");
});

test("Show done is disabled while a Done stage is in the filter", () => {
  const stages = [stage("s-new", "Queued", "not_started"), stage("s-fin", "Shipped", "done")];
  const base = {
    tags: [],
    selected: [],
    search: "",
    onSearch: vi.fn(),
    onToggle: vi.fn(),
    onClear: vi.fn(),
    onShowDone: vi.fn(),
    doneCount: 2,
  };
  const { rerender } = render(<FilterBar {...base} />);
  expect(screen.getByTestId("show-done-toggle")).toBeEnabled();
  rerender(<FilterBar {...base} stages={stages} stageIds={["s-new"]} />);
  expect(screen.getByTestId("show-done-toggle")).toBeEnabled();
  rerender(<FilterBar {...base} stages={stages} stageIds={["s-fin"]} />);
  expect(screen.getByTestId("show-done-toggle")).toBeDisabled();
  rerender(<FilterBar {...base} stageCategory={["done"]} />);
  expect(screen.getByTestId("show-done-toggle")).toBeDisabled();
});

test("compact leaves Show done and Overdue to the page", () => {
  setup({ compact: true, onShowDone: vi.fn(), doneCount: 2, onDue: vi.fn(), overdueCount: 1 });
  expect(screen.queryByTestId("show-done-toggle")).toBeNull();
  expect(screen.queryByTestId("quick-overdue")).toBeNull();
});

test("an active filter is a removable chip next to Clear all, labelled as the design words it", async () => {
  const onPriority = vi.fn();
  setup({ priority: ["none"], onPriority, search: "milk", due: "today", onDue: vi.fn() });
  const row = screen.getByRole("group", { name: "Active filters" });
  expect(within(row).getByRole("button", { name: "Remove filter Search: milk" })).toBeInTheDocument();
  expect(within(row).getByRole("button", { name: "Remove filter Expected end today" })).toBeInTheDocument();
  await userEvent.click(within(row).getByRole("button", { name: "Remove filter Priority: No priority" }));
  expect(onPriority).toHaveBeenCalledWith("none");
  expect(within(row).getByRole("button", { name: "Clear all" })).toBeInTheDocument();
});
