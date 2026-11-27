import { expect, test } from "vitest";
import type { Activity } from "@/lib/api";
import { describeActivity } from "./TodoThread";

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
