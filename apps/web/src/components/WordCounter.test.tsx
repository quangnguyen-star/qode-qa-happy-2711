import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { WordCounter } from "./WordCounter";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("the count follows the text on every keystroke", async () => {
  render(<WordCounter />);
  const input = screen.getByLabelText("Text to count");
  expect(input).toBe(screen.getByTestId("word-count-input"));
  expect(screen.getByTestId("word-count").textContent).toBe("0 words");

  await userEvent.type(input, "hello");
  expect(screen.getByTestId("word-count").textContent).toBe("1 word");

  await userEvent.type(input, " big  world ");
  expect(screen.getByTestId("word-count").textContent).toBe("3 words");

  await userEvent.clear(input);
  expect(screen.getByTestId("word-count").textContent).toBe("0 words");
});

test("whitespace alone adds no words", async () => {
  render(<WordCounter />);
  await userEvent.type(screen.getByLabelText("Text to count"), "  {Enter}{Enter}  ");
  expect(screen.getByTestId("word-count").textContent).toBe("0 words");
});

test("typing makes no request", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  render(<WordCounter />);
  await userEvent.type(screen.getByLabelText("Text to count"), "hello big world");
  expect(fetchMock).not.toHaveBeenCalled();
});
