import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { CopyButton } from "./CopyButton";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("copies the exact text and announces Copied", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(<CopyButton text="http://x/mcp" label="Copy URL" testId="copy-mcp-url" />);
  await userEvent.click(screen.getByTestId("copy-mcp-url"));
  expect(writeText).toHaveBeenCalledWith("http://x/mcp");
  expect(screen.getByTestId("copy-mcp-url-status").textContent).toBe("Copied");
  expect(screen.getByTestId("copy-mcp-url-status").getAttribute("aria-live")).toBe("polite");
});

test("falls back to execCommand when the clipboard API is missing", async () => {
  Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
  const exec = vi.fn().mockReturnValue(true);
  Object.defineProperty(document, "execCommand", { value: exec, configurable: true });
  render(<CopyButton text="http://x/mcp" label="Copy URL" testId="copy-mcp-url" />);
  await userEvent.click(screen.getByTestId("copy-mcp-url"));
  expect(exec).toHaveBeenCalledWith("copy");
  expect(screen.getByTestId("copy-mcp-url-status").textContent).toBe("Copied");
});

test("draws the copy glyph and keeps the Copied announcement off the screen", async () => {
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
  render(<CopyButton text="http://x/mcp" label="Copy URL" testId="copy-mcp-url" />);
  const button = screen.getByTestId("copy-mcp-url");
  expect(button.querySelector('[data-icon="content_copy"]')).not.toBeNull();
  expect(button.className).toContain("sec");
  await userEvent.click(button);
  expect(button.textContent).toBe("Copied");
  expect(screen.getByTestId("copy-mcp-url-status").className).toContain("sr-only");
});

test("shows the manual-copy hint on screen when both copy routes fail", async () => {
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) }, configurable: true });
  Object.defineProperty(document, "execCommand", { value: vi.fn().mockReturnValue(false), configurable: true });
  render(<CopyButton text="http://x/mcp" label="Copy URL" testId="copy-mcp-url" />);
  await userEvent.click(screen.getByTestId("copy-mcp-url"));
  const status = screen.getByTestId("copy-mcp-url-status");
  expect(status.textContent).toContain("Copy failed");
  expect(status.className).not.toContain("sr-only");
  expect(screen.getByTestId("copy-mcp-url").textContent).toBe("Copy URL");
});
