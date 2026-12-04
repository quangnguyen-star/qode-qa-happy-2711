import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, test } from "vitest";
import AuthPage from "./AuthPage";

afterEach(() => {
  window.history.replaceState({}, "", "/");
});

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

test("a filled email with an empty password focuses the password, and the errors sit under their fields", async () => {
  setup("login");
  await userEvent.type(screen.getByTestId("email"), "qa+a@example.com");
  await userEvent.click(screen.getByTestId("submit"));
  expect(document.activeElement).toBe(screen.getByTestId("password"));
  const error = screen.getByText("Password is required");
  expect(error.id).toBe(screen.getByTestId("password").getAttribute("aria-describedby"));
  expect(error.closest(".fld")?.contains(screen.getByTestId("password"))).toBe(true);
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

test("switching modes swaps the copy and resets errors", async () => {
  const view = setup("login");
  await userEvent.click(screen.getByTestId("submit"));
  expect(screen.getByText("Email is required")).toBeTruthy();
  view.rerender(
    <QueryClientProvider client={new QueryClient()}>
      <AuthPage mode="signup" />
    </QueryClientProvider>,
  );
  expect(screen.getByRole("link", { name: "Log in" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Create account" })).toBeTruthy();
  expect(screen.queryByText("Email is required")).toBeNull();
  expect(screen.getByText("At least 8 characters")).toBeTruthy();
  expect(screen.getByTestId("email").getAttribute("aria-invalid")).toBeNull();
});

test("the form is the content of the shell's card, with no card of its own and no line under the heading", () => {
  setup("login");
  const card = screen.getByTestId("auth-card");
  expect(card.classList.contains("card")).toBe(false);
  expect(card.closest(".card")).toBeNull();
  expect(card.classList.contains("auth-form")).toBe(true);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome back");
  expect(screen.queryByText("Log in to pick up where you left off.")).toBeNull();
  expect(screen.getByTestId("submit").textContent).toBe("Log in");
});

test("both fields carry a screen-reader label, a placeholder naming the field, and the right autocomplete", () => {
  setup("login");
  expect(screen.getByText("Email", { selector: "label" }).classList.contains("sr-only")).toBe(true);
  expect(screen.getByText("Password", { selector: "label" }).classList.contains("sr-only")).toBe(true);
  expect(screen.getByTestId("email").getAttribute("placeholder")).toBe("Email");
  expect(screen.getByTestId("password").getAttribute("placeholder")).toBe("Password");
  expect(screen.getByLabelText("Email")).toBe(screen.getByTestId("email"));
  expect(screen.getByLabelText("Password")).toBe(screen.getByTestId("password"));
  expect(screen.getByTestId("email").getAttribute("autocomplete")).toBe("email");
  expect(screen.getByTestId("password").getAttribute("autocomplete")).toBe("current-password");
});

test("sign up keeps the new-password autocomplete", () => {
  setup("signup");
  expect(screen.getByTestId("email").getAttribute("autocomplete")).toBe("email");
  expect(screen.getByTestId("password").getAttribute("autocomplete")).toBe("new-password");
});

test("login submits with the arrow inside the password field, and offers Forgot password and Sign up under the form", () => {
  setup("login");
  const submit = screen.getByTestId("submit");
  expect(submit.closest(".af-pw")).toContainElement(screen.getByTestId("password"));
  expect(submit.getAttribute("type")).toBe("submit");
  const forgot = screen.getByRole("link", { name: "Forgot password?" });
  expect(forgot.getAttribute("href")).toBe("/login?forgot=1");
  expect(forgot.closest(".af-links")).toBeTruthy();
  const link = screen.getByRole("link", { name: "Sign up" });
  expect(link.getAttribute("href")).toBe("/signup");
  expect(link.closest(".af-swap")?.textContent).toBe("No account yet?Sign up");
  expect(screen.getByTestId("submit").textContent).toBe("Log in");
  expect(screen.queryByTestId("confirm-password")).toBeNull();
});

test("the Forgot password link carries the internal destination through", () => {
  window.history.replaceState({}, "", "/login?next=%2Fboard");
  setup("login");
  expect(screen.getByRole("link", { name: "Forgot password?" }).getAttribute("href")).toBe("/login?forgot=1&next=%2Fboard");
});

test("sign up has no Forgot password and its footer links to Log in", () => {
  setup("signup");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Create your account");
  expect(screen.getByTestId("password").getAttribute("placeholder")).toBe("Password, 8+ characters");
  expect(screen.getByTestId("submit").textContent).toBe("Create account");
  expect(screen.queryByRole("link", { name: "Forgot password?" })).toBeNull();
  const link = screen.getByRole("link", { name: "Log in" });
  expect(link.getAttribute("href")).toBe("/login");
  expect(link.closest(".af-swap")?.textContent).toBe("Already have an account?Log in");
});

test("sign up asks to confirm the password, with the new-password autocomplete and the shared eye", async () => {
  setup("signup");
  const confirm = screen.getByLabelText("Confirm password");
  expect(confirm).toBe(screen.getByTestId("confirm-password"));
  expect(confirm.getAttribute("autocomplete")).toBe("new-password");
  expect(confirm.getAttribute("type")).toBe("password");
  await userEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(confirm.getAttribute("type")).toBe("text");
});

test("sign up flags a missing confirmation, then a mismatch, and focuses the field", async () => {
  setup("signup");
  await userEvent.type(screen.getByTestId("email"), "qa+a@example.com");
  await userEvent.type(screen.getByTestId("password"), "longenough1");
  await userEvent.click(screen.getByTestId("submit"));
  expect(screen.getByText("Confirm your password")).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByTestId("confirm-password"));
  await userEvent.type(screen.getByTestId("confirm-password"), "different1");
  await userEvent.click(screen.getByTestId("submit"));
  expect(screen.getByText("Passwords do not match")).toBeTruthy();
  expect(screen.getByTestId("confirm-password").getAttribute("aria-invalid")).toBe("true");
});

test("a short password is reported first; the confirmation is not checked until it is valid", async () => {
  setup("signup");
  await userEvent.type(screen.getByTestId("email"), "qa+a@example.com");
  await userEvent.type(screen.getByTestId("password"), "short");
  await userEvent.click(screen.getByTestId("submit"));
  expect(screen.queryByText("Confirm your password")).toBeNull();
});

test("Forgot password swaps in the reset form and Back to log in returns to the login form", async () => {
  setup("login");
  await userEvent.click(screen.getByRole("link", { name: "Forgot password?" }));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Reset your password");
  expect(screen.getByTestId("email").getAttribute("placeholder")).toBe("Your account email");
  expect(screen.getByRole("button", { name: "Send reset link" }).closest(".af-pw")).toContainElement(screen.getByTestId("email"));
  expect(document.title).toBe("Reset your password - qa-happy-2711");
  await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
  expect(screen.getByText("Email is required")).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByTestId("email"));
  await userEvent.click(screen.getByRole("link", { name: "Back to log in" }));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Welcome back");
  expect(screen.getByTestId("password")).toBeTruthy();
});

test("the stylesheet keeps the eye and the arrow 44px hit areas on coarse pointers and moves the form out of account.css", () => {
  const dir = dirname(fileURLToPath(import.meta.url));
  const form = readFileSync(resolve(dir, "auth-form.css"), "utf8");
  const account = readFileSync(resolve(dir, "account.css"), "utf8");
  expect(form).toMatch(/@media \(pointer: coarse\)[^{]*\{[\s\S]*?\.af-eye\s*\{[^}]*width: 44px[^}]*min-height: 44px/);
  expect(form).toMatch(/@media \(pointer: coarse\)[^{]*\{[\s\S]*?\.af-go\s*\{[^}]*width: 44px[^}]*height: 44px/);
  expect(form).toMatch(/\.auth-form \.inp\s*\{[^}]*border-radius: 999px/);
  expect(account).not.toMatch(/\.auth-form|\.pw-row/);
});
