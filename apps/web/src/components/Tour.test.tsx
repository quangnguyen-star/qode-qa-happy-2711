import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Tour } from "./Tour";
import { TOUR_EVENT } from "@/lib/tour";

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

beforeEach(() => window.localStorage.clear());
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
