import { describe, expect, it } from "vitest";
import { continueList, insertLink, toggleList, toggleWrap } from "./markdown-edit";

describe("toggleWrap", () => {
  it("wraps the selection and keeps it selected", () => {
    expect(toggleWrap("say hi now", 4, 6, "**", "bold")).toEqual({ value: "say **hi** now", start: 6, end: 8 });
  });
  it("inserts a selected placeholder when nothing is selected", () => {
    expect(toggleWrap("ab", 1, 1, "_", "italic")).toEqual({ value: "a_italic_b", start: 2, end: 8 });
  });
  it("unwraps when the marks sit just outside the selection", () => {
    expect(toggleWrap("say **hi** now", 6, 8, "**", "bold")).toEqual({ value: "say hi now", start: 4, end: 6 });
  });
  it("unwraps when the selection includes the marks", () => {
    expect(toggleWrap("say **hi** now", 4, 10, "**", "bold")).toEqual({ value: "say hi now", start: 4, end: 6 });
  });
});

describe("insertLink", () => {
  it("links the selection and selects the address", () => {
    const r = insertLink("see docs", 4, 8);
    expect(r.value).toBe("see [docs](https://)");
    expect(r.value.slice(r.start, r.end)).toBe("https://");
  });
  it("uses a default label with no selection", () => {
    expect(insertLink("", 0, 0).value).toBe("[link](https://)");
  });
});

describe("toggleList", () => {
  it("bullets every non-blank line the selection touches", () => {
    expect(toggleList("one\n\ntwo\nthree", 0, 8).value).toBe("- one\n\n- two\nthree");
  });
  it("removes the bullets when all touched lines have them", () => {
    expect(toggleList("- one\n- two", 0, 11).value).toBe("one\ntwo");
  });
  it("bullets an empty line and leaves the caret after the bullet", () => {
    expect(toggleList("a\n", 2, 2)).toEqual({ value: "a\n- ", start: 4, end: 4 });
  });
});

describe("continueList", () => {
  it("starts a new bullet after a filled one", () => {
    expect(continueList("- one", 5, 5)).toEqual({ value: "- one\n- ", start: 8, end: 8 });
  });
  it("ends the list on an empty bullet", () => {
    expect(continueList("- one\n- ", 8, 8)).toEqual({ value: "- one\n", start: 6, end: 6 });
  });
  it("does nothing outside a list", () => {
    expect(continueList("plain", 5, 5)).toBeNull();
  });
});
