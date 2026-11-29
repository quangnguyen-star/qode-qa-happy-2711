import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { Activity } from "@/lib/api";
import { TodoThread, describeActivity } from "./TodoThread";

afterEach(() => vi.unstubAllGlobals());

function act(kind: string, data: Record<string, unknown>): Activity {
  return { id: "a1", kind, data, source: "claude", createdAt: "2026-01-01T00:00:00Z" } as unknown as Activity;
}

test("describes the new activity kinds", () => {
  expect(describeActivity(act("tags_changed", { added: ["x"] }))).toBe("Added tag x");
  expect(describeActivity(act("tags_changed", { removed: ["x"] }))).toBe("Removed tag x");
  expect(describeActivity(act("list_changed", { from: "A", to: "B" }))).toBe("Moved from list A to list B");
  expect(describeActivity(act("list_changed", { from: null, to: "B" }))).toBe("Moved from list No list to list B");
  expect(describeActivity(act("attachment_added", { name: "a.png" }))).toBe("Added attachment a.png");
  expect(describeActivity(act("attachment_removed", { name: "a.png" }))).toBe("Removed attachment a.png");
});

test("an activity is one muted line, text then time, and a comment is a bubble with icon-only actions", async () => {
  const items = [
    { type: "activity", id: "a1", kind: "created", data: {}, source: "user", createdAt: "2026-01-01T09:00:00Z" },
    { type: "comment", id: "c1", body: "Looks good", source: "user", createdAt: "2026-01-02T09:00:00Z", editedAt: null },
  ];
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(JSON.stringify(items), { status: 200 })));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TodoThread todoId="t1" access="owner" />
    </QueryClientProvider>,
  );

  const activity = await screen.findByTestId("thread-activity-a1");
  expect(activity.textContent).toMatch(/^Created · /);
  expect(activity.querySelector("time")).not.toBeNull();

  expect(screen.getByTestId("thread-comment-c1")).toHaveTextContent("Looks good");
  for (const action of ["edit", "delete"]) {
    const button = screen.getByTestId(`thread-comment-${action}-c1`);
    expect(button.textContent).toBe("");
    expect(button.querySelector("svg")).not.toBeNull();
  }
  expect(screen.getByTestId("thread-comment-delete-c1")).toHaveClass("del");
  expect(screen.getByRole("heading", { name: "Thread" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Post comment" })).toHaveTextContent("Post");
});
