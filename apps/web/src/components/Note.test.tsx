import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { Note } from "./Note";

function renderNote(source: string) {
  render(<Note source={source} />);
  return screen.getByTestId("todo-note");
}

test("renders bold, italics, links and bullet lists", () => {
  const el = renderNote("**bold** and *it* and _under_ [x](https://e.com)\n\n- a\n* b");
  expect(el.querySelector("strong")?.textContent).toBe("bold");
  expect(Array.from(el.querySelectorAll("em")).map((e) => e.textContent)).toEqual(["it", "under"]);
  expect(el.querySelectorAll("li")).toHaveLength(2);
  expect(el.querySelector("ul")).not.toBeNull();
  const a = el.querySelector("a");
  expect(a?.textContent).toBe("x");
  expect(a?.getAttribute("href")).toBe("https://e.com");
  expect(a?.getAttribute("target")).toBe("_blank");
  expect(a?.getAttribute("rel")).toBe("noopener noreferrer");
});

test("blank lines separate paragraphs", () => {
  const el = renderNote("one\n\ntwo");
  expect(el.querySelectorAll("p")).toHaveLength(2);
});

test("allows mailto links", () => {
  const el = renderNote("[me](mailto:a@e.com)");
  expect(el.querySelector("a")?.getAttribute("href")).toBe("mailto:a@e.com");
});

test("script tags appear as text, not elements", () => {
  const el = renderNote("hi <script>window.__pwned = true</script>");
  expect(el.querySelector("script")).toBeNull();
  expect(el.textContent).toContain("<script>");
  expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined();
});

test("img onerror appears as text, not an element", () => {
  const el = renderNote('<img src="x" onerror="window.__pwned = true">');
  expect(el.querySelector("img")).toBeNull();
  expect(el.textContent).toContain("onerror");
});

test("iframes appear as text, not elements", () => {
  const el = renderNote('<iframe src="https://e.com"></iframe>');
  expect(el.querySelector("iframe")).toBeNull();
  expect(el.textContent).toContain("<iframe");
});

test.each([
  "[click](javascript:alert(1))",
  "[click](JaVaScRiPt:alert(1))",
  "[click](java\tscript:alert(1))",
  "[click](java\u0000script:alert(1))",
  "[click](data:text/html,x)",
  "[click](vbscript:x)",
  "[click](//evil.com)",
])("unsafe link %j is plain text, not a link", (src) => {
  const el = renderNote(src);
  expect(el.querySelector("a")).toBeNull();
  expect(el.querySelector('a[href^="javascript"]')).toBeNull();
  expect(el.textContent).toContain("click");
});

test("an empty note renders nothing", () => {
  const { container } = render(<Note source="   " />);
  expect(container.innerHTML).toBe("");
});
