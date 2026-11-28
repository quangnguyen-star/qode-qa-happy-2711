import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ErrorBoundary } from "./ErrorBoundary";

function Boom(): never {
  throw new Error("boom");
}

test("shows a plain message with a Reload button when a child throws", () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  render(
    <ErrorBoundary>
      <Boom />
    </ErrorBoundary>,
  );
  expect(screen.getByTestId("error-boundary").textContent).toContain("Something went wrong on this page. Reload to try again.");
  expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
  expect(spy).toHaveBeenCalled();
  spy.mockRestore();
});

test("renders children when nothing throws", () => {
  render(
    <ErrorBoundary>
      <p>fine</p>
    </ErrorBoundary>,
  );
  expect(screen.getByText("fine")).toBeTruthy();
  expect(screen.queryByTestId("error-boundary")).toBeNull();
});
