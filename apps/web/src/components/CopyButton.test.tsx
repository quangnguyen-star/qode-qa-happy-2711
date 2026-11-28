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
