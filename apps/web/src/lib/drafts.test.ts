import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { clearDrafts, getDraft, setDraft, useDraft } from "./drafts";

afterEach(clearDrafts);

describe("drafts", () => {
  it("stores and clears text", () => {
    setDraft("k", "hello");
    expect(getDraft("k")).toBe("hello");
    setDraft("k", "");
    expect(getDraft("k")).toBe("");
  });

  it("restores the text when the hook remounts", () => {
    const first = renderHook(() => useDraft("comment:1"));
    act(() => first.result.current[1]("unsent"));
    first.unmount();
    const second = renderHook(() => useDraft("comment:1"));
    expect(second.result.current[0]).toBe("unsent");
  });

  it("keeps drafts apart by key", () => {
    setDraft("a", "1");
    expect(renderHook(() => useDraft("b")).result.current[0]).toBe("");
  });
});
