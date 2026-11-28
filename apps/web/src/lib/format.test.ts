import { describe, expect, it } from "vitest";
import { FIELD_LABELS, formatDate, formatDateTime } from "./format";

describe("formatDate", () => {
  it("formats a local calendar date without a timezone shift", () => {
    expect(formatDate("2026-11-20", "en-US")).toBe("Nov 20, 2026");
    expect(formatDate("2026-01-01", "en-US")).toBe("Jan 1, 2026");
  });
  it("returns an empty string for null or invalid input", () => {
    expect(formatDate(null)).toBe("");
    expect(formatDate("")).toBe("");
    expect(formatDate("nope")).toBe("");
    expect(formatDate("2026-02-31", "en-US")).toBe("");
  });
});

describe("formatDateTime", () => {
  it("tolerates bad input", () => {
    expect(formatDateTime(null)).toBe("");
    expect(formatDateTime("x")).toBe("");
    expect(formatDateTime("2026-11-20T10:00:00Z", "en-US")).toContain("2026");
  });
});

describe("invalid locales", () => {
  it("never throw", () => {
    for (const locale of ["zz-invalid-@@", ""]) {
      expect(formatDate("2026-11-20", locale)).toContain("2026");
      expect(formatDateTime("2026-11-20T10:00:00Z", locale)).toContain("2026");
    }
  });
});

describe("FIELD_LABELS", () => {
  it("holds the canonical words", () => {
    expect(FIELD_LABELS.dueDate).toBe("Expected end");
    expect(FIELD_LABELS.endDate).toBe("Actual end");
  });
});

describe("shared field labels", () => {
  it("uses sentence case and (h) units", () => {
    expect(FIELD_LABELS.effortHours).toBe("Planned effort (h)");
    expect(FIELD_LABELS.startDate).toBe("Start date");
    expect(FIELD_LABELS.dueDate).toBe("Expected end");
    expect(FIELD_LABELS.endDate).toBe("Actual end");
  });
});
