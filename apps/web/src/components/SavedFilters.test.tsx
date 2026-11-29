import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import type { SavedFilter, SavedFilterInput } from "@/lib/api";
import { SavedFilters } from "./SavedFilters";

afterEach(() => vi.unstubAllGlobals());

const saved: SavedFilter = {
  id: "sf1",
  name: "Mine",
  tags: [],
  q: "",
  priority: ["urgent"],
  stageCategory: [],
  sortBy: "createdAt",
  sortDir: "desc",
};
const current: SavedFilterInput = {
  name: "",
  tags: [],
  q: "",
  priority: [],
  stageCategory: [],
  sortBy: "createdAt",
  sortDir: "desc",
};

function setup() {
  const fetchMock = vi
    .fn()
    .mockImplementation(async (p: string) => new Response(JSON.stringify(p === "/api/saved-filters" ? [saved] : null), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  const onApply = vi.fn();
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SavedFilters current={current} onApply={onApply} />
    </QueryClientProvider>,
  );
  return Object.assign(fetchMock, { unmount: view.unmount, onApply });
}

async function selectMine() {
  await userEvent.click(screen.getByTestId("saved-menu-toggle"));
  await screen.findByTestId("saved-filter-option-sf1");
  await userEvent.selectOptions(screen.getByTestId("saved-filter-pick"), "sf1");
}

test("Saved is a text button whose popover is the design's .pop with the picker and Save current filters", async () => {
  setup();
  const toggle = screen.getByTestId("saved-menu-toggle");
  expect(toggle).toHaveTextContent("Saved");
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("group", { name: "Saved filters" })).toHaveClass("pop", "pad");
  expect(screen.getByRole("option", { name: "Choose a saved filter" })).toBeInTheDocument();
  expect(screen.getByTestId("saved-filter-start-save")).toHaveTextContent("Save current filters");
  expect(screen.queryByTestId("saved-filter-name")).toBeNull();
});

test("Save current filters toggles the name form, which holds a 60 character field and Save filter", async () => {
  setup();
  await userEvent.click(screen.getByTestId("saved-menu-toggle"));
  await userEvent.click(screen.getByTestId("saved-filter-start-save"));
  const name = screen.getByTestId("saved-filter-name");
  expect(name).toHaveAccessibleName("Saved filter name");
  expect(name).toHaveAttribute("maxlength", "60");
  expect(screen.getByTestId("saved-filter-save")).toHaveTextContent("Save filter");
  await userEvent.click(screen.getByTestId("saved-filter-start-save"));
  expect(screen.queryByTestId("saved-filter-name")).toBeNull();
});

test("picking a saved filter applies it and shows the delete icon button", async () => {
  const fetchMock = setup();
  await selectMine();
  expect(fetchMock.onApply).toHaveBeenCalledWith(saved);
  expect(screen.getByTestId("saved-filter-delete-sf1")).toHaveAccessibleName('Delete saved filter "Mine"');
});

test("Delete asks first, and Cancel keeps the filter and sends nothing", async () => {
  const fetchMock = setup();
  await selectMine();
  await userEvent.click(screen.getByTestId("saved-filter-delete-sf1"));
  expect(await screen.findByRole("alertdialog", { name: 'Delete Saved filter "Mine"?' })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByTestId("saved-filter-option-sf1")).toBeInTheDocument();
  fetchMock.unmount();
  expect(fetchMock).not.toHaveBeenCalledWith("/api/saved-filters/sf1", expect.objectContaining({ method: "DELETE" }));
});

test("Escape on the delete dialog cancels it and leaves the popover open", async () => {
  setup();
  await selectMine();
  await userEvent.click(screen.getByTestId("saved-filter-delete-sf1"));
  await screen.findByRole("alertdialog");
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(screen.getByTestId("saved-filter-pick")).toBeInTheDocument();
});

test("confirming Delete hides the filter and deletes it when the Undo window ends", async () => {
  const fetchMock = setup();
  await selectMine();
  await userEvent.click(screen.getByTestId("saved-filter-delete-sf1"));
  await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
  await vi.waitFor(() => expect(screen.queryByTestId("saved-filter-option-sf1")).toBeNull());
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(fetchMock).not.toHaveBeenCalledWith("/api/saved-filters/sf1", expect.objectContaining({ method: "DELETE" }));
  fetchMock.unmount();
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith("/api/saved-filters/sf1", expect.objectContaining({ method: "DELETE" })),
  );
});
