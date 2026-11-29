import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Tour } from "./Tour";
import { TOUR_EVENT, TOUR_STEPS, requestTour } from "@/lib/tour";

const KEY = "tour:v1:u1";

function setup(anchors = ["add-todo", "filters", "lists-panel"]) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async () => new Response(JSON.stringify({ id: "u1", email: "a@b.c" }), { status: 200 })),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {anchors.map((a) => (
        <div key={a} data-tour={a}>
          {a}
        </div>
      ))}
      <button>outside</button>
      <Tour />
    </QueryClientProvider>,
  );
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

test("auto-starts on first visit, skips missing anchors, and Finish persists done", async () => {
  setup();
  const dialog = await screen.findByRole("dialog", { name: "Product tour" });
  expect(dialog).toHaveTextContent("1 of 3");
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(dialog).toHaveTextContent("3 of 3");
  await userEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(dialog).toHaveTextContent("2 of 3");
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  await userEvent.click(screen.getByRole("button", { name: "Finish" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(window.localStorage.getItem(KEY)).toBe("done");
});

test("Escape skips and restores focus", async () => {
  setup();
  const outside = screen.getByRole("button", { name: "outside" });
  outside.focus();
  await screen.findByRole("dialog");
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(window.localStorage.getItem(KEY)).toBe("skipped");
  expect(outside).toHaveFocus();
});

test("does not auto-start once recorded, but the event restarts it", async () => {
  window.localStorage.setItem(KEY, "skipped");
  setup();
  await act(() => wait(900));
  expect(screen.queryByRole("dialog")).toBeNull();
  act(() => {
    window.dispatchEvent(new Event(TOUR_EVENT));
  });
  expect(await screen.findByRole("dialog")).toBeInTheDocument();
});

test("renders nothing when no anchor exists", async () => {
  setup([]);
  await act(() => wait(900));
  expect(screen.queryByRole("dialog")).toBeNull();
});

const rectOf = (top: number, height: number) =>
  ({ top, bottom: top + height, left: 100, right: 300, width: 200, height, x: 100, y: top, toJSON: () => ({}) }) as DOMRect;

const originalHeight = window.innerHeight;
afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: originalHeight });
});

test("visits anchors in the design's order, not page order, and the card never overlaps the anchor", async () => {
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 800 });
  const tops: Record<string, number> = { "lists-panel": 700, "add-todo": 100, filters: 500 };
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const tour = this.getAttribute("data-tour");
    if (tour) return rectOf(tops[tour], 40);
    if (this.getAttribute("role") === "dialog") {
      return this.getAttribute("data-placement") === "top" ? rectOf(16, 200) : rectOf(584, 200);
    }
    return rectOf(0, 0);
  });
  setup(["lists-panel", "add-todo", "filters"]);
  const dialog = await screen.findByRole("dialog", { name: "Product tour" });
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    seen.push(screen.getByRole("heading", { level: 2 }).textContent ?? "");
    const anchor = document.querySelector<HTMLElement>(
      `[data-tour="${["add-todo", "filters", "lists-panel"][i]}"]`,
    )!;
    const a = anchor.getBoundingClientRect();
    await waitFor(() => {
      const c = dialog.getBoundingClientRect();
      expect(c.bottom <= a.top || c.top >= a.bottom).toBe(true);
    });
    if (i < 2) await userEvent.click(screen.getByRole("button", { name: "Next" }));
  }
  expect(seen).toEqual(["Add a todo", "Find things fast", "Organise with lists"]);
});

test("step 1 is Add a todo on the add-todo anchor with the design copy, and the other four follow", async () => {
  expect(TOUR_STEPS[0]).toEqual({
    anchor: "add-todo",
    title: "Add a todo",
    body: "Type a title and press Add. Dates, effort, notes and tags are optional.",
  });
  expect(TOUR_STEPS.map((s) => s.anchor)).toEqual(["add-todo", "filters", "lists-panel", "view-switcher", "todo-item"]);
  setup(TOUR_STEPS.map((s) => s.anchor));
  const dialog = await screen.findByRole("dialog", { name: "Product tour" });
  expect(dialog).toHaveTextContent("1 of 5");
  expect(dialog).toHaveTextContent("Type a title and press Add. Dates, effort, notes and tags are optional.");
  const titles: string[] = [];
  for (let i = 0; i < 5; i++) {
    titles.push(screen.getByRole("heading", { level: 2 }).textContent ?? "");
    if (i < 4) await userEvent.click(screen.getByRole("button", { name: "Next" }));
  }
  expect(titles).toEqual(["Add a todo", "Find things fast", "Organise with lists", "Switch views", "Open a todo"]);
  expect(screen.getByRole("button", { name: "Finish" })).toBeInTheDocument();
});

test("the card sits bottom-right and moves to the top only when that would cover the anchor", async () => {
  Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 800 });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const tour = this.getAttribute("data-tour");
    if (tour === "add-todo") return rectOf(100, 40);
    if (tour === "filters") return rectOf(700, 40);
    if (this.getAttribute("role") === "dialog") {
      return this.getAttribute("data-placement") === "top" ? rectOf(16, 200) : rectOf(584, 200);
    }
    return rectOf(0, 0);
  });
  setup(["add-todo", "filters"]);
  const dialog = await screen.findByRole("dialog", { name: "Product tour" });
  await waitFor(() => expect(screen.getByTestId("tour-ring")).toBeInTheDocument());
  expect(dialog).toHaveAttribute("data-placement", "bottom");
  expect(dialog).toHaveClass("tour-card");
  await userEvent.click(screen.getByRole("button", { name: "Next" }));
  await waitFor(() => expect(dialog).toHaveAttribute("data-placement", "top"));
});

test("Skip closes the tour and records skipped", async () => {
  setup();
  await screen.findByRole("dialog");
  await userEvent.click(screen.getByRole("button", { name: "Skip" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(window.localStorage.getItem(KEY)).toBe("skipped");
});

test("a Help request starts the tour on mount even when the flag is skipped, and is consumed once", async () => {
  window.localStorage.setItem(KEY, "skipped");
  requestTour();
  setup();
  expect(await screen.findByRole("button", { name: "Skip" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Skip" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(window.sessionStorage.getItem("tour:v1:pending")).toBeNull();
});

test("without a request a skipped flag keeps the tour closed on mount", async () => {
  window.localStorage.setItem(KEY, "skipped");
  setup();
  await act(() => wait(900));
  expect(screen.queryByRole("dialog")).toBeNull();
});
