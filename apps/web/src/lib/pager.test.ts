import { expect, test } from "vitest";
import { DEFAULT_PAGE_SIZE, isPageSize, PAGE_SIZES, pageMarks, pageWindow, rangeLabel } from "./pager";

test("the page sizes are 10, 20 and 50 and the default is 10", () => {
  expect([...PAGE_SIZES]).toEqual([10, 20, 50]);
  expect(DEFAULT_PAGE_SIZE).toBe(10);
  expect(isPageSize(20)).toBe(true);
  expect(isPageSize(15)).toBe(false);
});

test("pageWindow slices the first, a middle and a short last page", () => {
  expect(pageWindow(25, 10, 1)).toEqual({ page: 1, pageCount: 3, from: 1, to: 10, start: 0, end: 10 });
  expect(pageWindow(25, 10, 2)).toEqual({ page: 2, pageCount: 3, from: 11, to: 20, start: 10, end: 20 });
  expect(pageWindow(25, 10, 3)).toEqual({ page: 3, pageCount: 3, from: 21, to: 25, start: 20, end: 25 });
});

test("pageWindow keeps one page for an exact fit, a short list and an empty list", () => {
  expect(pageWindow(10, 10, 1).pageCount).toBe(1);
  expect(pageWindow(11, 10, 1).pageCount).toBe(2);
  expect(pageWindow(3, 50, 1)).toEqual({ page: 1, pageCount: 1, from: 1, to: 3, start: 0, end: 3 });
  expect(pageWindow(0, 10, 1)).toEqual({ page: 1, pageCount: 1, from: 0, to: 0, start: 0, end: 0 });
});

test("pageWindow clamps a page that is past the end or before the start", () => {
  expect(pageWindow(25, 10, 9).page).toBe(3);
  expect(pageWindow(25, 10, 0).page).toBe(1);
  expect(pageWindow(25, 10, -4).page).toBe(1);
  expect(pageWindow(5, 10, 3)).toMatchObject({ page: 1, from: 1, to: 5 });
});

test("a bigger page size regroups the same list", () => {
  expect(pageWindow(120, 50, 3)).toMatchObject({ pageCount: 3, from: 101, to: 120 });
  expect(pageWindow(120, 20, 6)).toMatchObject({ pageCount: 6, from: 101, to: 120 });
});

test("pageMarks lists every page when there are few", () => {
  expect(pageMarks(1, 1)).toEqual([1]);
  expect(pageMarks(1, 3)).toEqual([1, 2, 3]);
  expect(pageMarks(2, 4)).toEqual([1, 2, 3, 4]);
});

test("pageMarks keeps the ends and the neighbours, with one gap per skipped run", () => {
  expect(pageMarks(1, 10)).toEqual([1, 2, "gap", 10]);
  expect(pageMarks(5, 10)).toEqual([1, "gap", 4, 5, 6, "gap", 10]);
  expect(pageMarks(10, 10)).toEqual([1, "gap", 9, 10]);
  expect(pageMarks(3, 6)).toEqual([1, 2, 3, 4, "gap", 6]);
});

test("rangeLabel reads a-b of n, and names the done todos held back", () => {
  expect(rangeLabel({ from: 1, to: 10 }, 25, 0)).toBe("1–10 of 25");
  expect(rangeLabel({ from: 21, to: 25 }, 25, 0)).toBe("21–25 of 25");
  expect(rangeLabel({ from: 1, to: 10 }, 25, 4)).toBe("1–10 of 25, 4 done hidden");
});
