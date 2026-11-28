import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import AuthPage from "./AuthPage";

function setup(mode: "login" | "signup") {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthPage mode={mode} />
    </QueryClientProvider>,
  );
}

test("empty login submit shows both required errors, focuses email, and typing clears", async () => {
  setup("login");
  await userEvent.click(screen.getByTestId("submit"));
  expect(screen.getByText("Email is required")).toBeTruthy();
  expect(screen.getByText("Password is required")).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByTestId("email"));
  await userEvent.type(screen.getByTestId("email"), "a");
  expect(screen.queryByText("Email is required")).toBeNull();
  expect(screen.getByText("Password is required")).toBeTruthy();
});

test("sign up shows the password hint and flags a short password", async () => {
  setup("signup");
  const password = screen.getByTestId("password");
  expect(screen.getByText("At least 8 characters").id).toBe(password.getAttribute("aria-describedby"));
  await userEvent.type(screen.getByTestId("email"), "qa+a@example.com");
  await userEvent.type(password, "short");
  await userEvent.click(screen.getByTestId("submit"));
  expect(password.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(password);
});

test("an invalid email gets the friendly message", async () => {
  setup("signup");
  await userEvent.type(screen.getByTestId("email"), "nope");
  await userEvent.click(screen.getByTestId("submit"));
  expect(screen.getByText("Enter a valid email address")).toBeTruthy();
});

test("switching modes keeps the original link names and resets errors", async () => {
  const view = setup("login");
  await userEvent.click(screen.getByTestId("submit"));
  expect(screen.getByText("Email is required")).toBeTruthy();
  view.rerender(
    <QueryClientProvider client={new QueryClient()}>
      <AuthPage mode="signup" />
    </QueryClientProvider>,
  );
  expect(screen.getByRole("link", { name: "Log in" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Sign up" })).toBeTruthy();
  expect(screen.queryByText("Email is required")).toBeNull();
  expect(screen.getByText("At least 8 characters")).toBeTruthy();
  expect(screen.getByTestId("email").getAttribute("aria-invalid")).toBeNull();
});
