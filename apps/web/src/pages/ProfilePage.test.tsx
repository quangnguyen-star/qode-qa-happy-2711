import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import { ME_KEY } from "@/lib/auth";
import ProfilePage from "./ProfilePage";

afterEach(() => vi.unstubAllGlobals());

function setup(displayName: string | null) {
  const client = new QueryClient();
  const user = { id: "u1", email: "qa+a@example.com", displayName, timezone: null };
  client.setQueryData(ME_KEY, user);
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ProfilePage user={user} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return client;
}

function stubFetch(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

test("shows the email and prefills the current name", () => {
  setup("Ada");
  expect(screen.getByTestId("profile-email").textContent).toBe("qa+a@example.com");
  expect((screen.getByLabelText("Display name") as HTMLInputElement).value).toBe("Ada");
});

test("the hero names the person and shows the email under the name", () => {
  setup("Ada");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Ada");
  expect(screen.getAllByText("qa+a@example.com").length).toBe(2);
});

test("without a display name the hero shows the email once", () => {
  setup(null);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("qa+a@example.com");
  expect(screen.getAllByText("qa+a@example.com").length).toBe(2);
  expect(screen.getByTestId("profile-email").textContent).toBe("qa+a@example.com");
});

test("saving updates the cached user", async () => {
  const fetchMock = stubFetch(200, { id: "u1", email: "qa+a@example.com", displayName: "Grace" });
  const client = setup(null);
  await userEvent.type(screen.getByTestId("profile-display-name"), "  Grace ");
  await userEvent.click(screen.getByTestId("profile-save"));
  expect((await screen.findByTestId("profile-saved")).textContent).toBe("Saved");
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/auth/profile",
    expect.objectContaining({ method: "PATCH", body: JSON.stringify({ displayName: "Grace" }) }),
  );
  expect(client.getQueryData<{ displayName: string }>(ME_KEY)?.displayName).toBe("Grace");
});

test("an invalid name shows an error and leaves the user unchanged", async () => {
  const fetchMock = stubFetch(200, {});
  const client = setup("Ada");
  await userEvent.clear(screen.getByTestId("profile-display-name"));
  await userEvent.click(screen.getByTestId("profile-save"));
  const message = await screen.findByText("Enter a display name of 1–50 characters");
  expect(screen.getByTestId("profile-display-name").getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByTestId("profile-display-name").getAttribute("aria-describedby")).toBe(message.id);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(client.getQueryData<{ displayName: string }>(ME_KEY)?.displayName).toBe("Ada");
});

test("a 401 on save clears the session", async () => {
  stubFetch(401, { error: "Not signed in" });
  const client = setup("Ada");
  await userEvent.click(screen.getByTestId("profile-save"));
  await vi.waitFor(() => expect(client.getQueryData(ME_KEY)).toBeNull());
});

test("change password posts current and next, then confirms", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  setup("Ada");
  await userEvent.type(screen.getByTestId("current-password"), "oldpassword");
  await userEvent.type(screen.getByTestId("new-password"), "newpassword1");
  await userEvent.type(screen.getByTestId("confirm-password"), "newpassword1");
  await userEvent.click(screen.getByTestId("password-save"));
  expect((await screen.findByTestId("password-changed")).textContent).toBe("Password changed");
  // The design also confirms it with a success toast.
  expect(screen.getAllByText("Password changed")).toHaveLength(2);
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/auth/password",
    expect.objectContaining({ method: "POST", body: JSON.stringify({ current: "oldpassword", next: "newpassword1" }) }),
  );
});

test("change password rejects a short new password without calling the API", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  setup("Ada");
  await userEvent.type(screen.getByTestId("current-password"), "oldpassword");
  await userEvent.type(screen.getByTestId("new-password"), "short");
  await userEvent.type(screen.getByTestId("confirm-password"), "short");
  await userEvent.click(screen.getByTestId("password-save"));
  expect(screen.getAllByText("At least 8 characters").length).toBeGreaterThan(0);
  expect(document.activeElement).toBe(screen.getByTestId("new-password"));
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a confirm that differs from the new password is flagged without calling the API", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  setup("Ada");
  await userEvent.type(screen.getByTestId("current-password"), "oldpassword");
  await userEvent.type(screen.getByTestId("new-password"), "newpassword1");
  await userEvent.type(screen.getByTestId("confirm-password"), "newpassword2");
  await userEvent.click(screen.getByTestId("password-save"));
  const message = screen.getByText("Passwords do not match");
  const confirm = screen.getByTestId("confirm-password");
  expect(confirm.getAttribute("aria-invalid")).toBe("true");
  expect(confirm.getAttribute("aria-describedby")).toBe(message.id);
  expect(document.activeElement).toBe(confirm);
  expect(fetchMock).not.toHaveBeenCalled();
  expect(screen.queryByTestId("password-changed")).toBeNull();
});

test("an empty confirm asks for the new password again", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  setup("Ada");
  await userEvent.type(screen.getByTestId("current-password"), "oldpassword");
  await userEvent.type(screen.getByTestId("new-password"), "newpassword1");
  await userEvent.click(screen.getByTestId("password-save"));
  expect(screen.getByText("Confirm your new password")).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("the confirm error goes once the two passwords match", async () => {
  vi.stubGlobal("fetch", vi.fn());
  setup("Ada");
  await userEvent.type(screen.getByTestId("current-password"), "oldpassword");
  await userEvent.type(screen.getByTestId("new-password"), "newpassword1");
  await userEvent.type(screen.getByTestId("confirm-password"), "newpassword");
  await userEvent.click(screen.getByTestId("password-save"));
  expect(screen.getByText("Passwords do not match")).toBeTruthy();
  await userEvent.type(screen.getByTestId("confirm-password"), "1");
  expect(screen.queryByText("Passwords do not match")).toBeNull();
});

test("a new password equal to the current one is refused", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  setup("Ada");
  await userEvent.type(screen.getByTestId("current-password"), "samepassword");
  await userEvent.type(screen.getByTestId("new-password"), "samepassword");
  await userEvent.type(screen.getByTestId("confirm-password"), "samepassword");
  await userEvent.click(screen.getByTestId("password-save"));
  expect(screen.getByText("New password must be different from the current one")).toBeTruthy();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("one toggle shows and hides all three password fields", async () => {
  setup("Ada");
  const fields = ["current-password", "new-password", "confirm-password"].map((id) => screen.getByTestId(id));
  for (const field of fields) expect(field.getAttribute("type")).toBe("password");
  const toggle = screen.getByRole("button", { name: "Show passwords" });
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
  await userEvent.click(toggle);
  expect(screen.getByRole("button", { name: "Hide passwords" }).getAttribute("aria-pressed")).toBe("true");
  for (const field of fields) expect(field.getAttribute("type")).toBe("text");
  await userEvent.click(screen.getByRole("button", { name: "Hide passwords" }));
  for (const field of fields) expect(field.getAttribute("type")).toBe("password");
});

test("the delete form is behind a toggle and closes again", async () => {
  setup("Ada");
  expect(screen.getByTestId("danger-zone")).toBeTruthy();
  const toggle = screen.getByTestId("delete-toggle");
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByTestId("delete-confirm")).toBeNull();
  expect(screen.queryByTestId("delete-account")).toBeNull();
  await userEvent.click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByLabelText("Type qa+a@example.com to confirm")).toBe(screen.getByTestId("delete-confirm"));
  expect(document.activeElement).toBe(screen.getByTestId("delete-confirm"));
  await userEvent.type(screen.getByTestId("delete-confirm"), "qa+a");
  await userEvent.click(toggle);
  expect(screen.queryByTestId("delete-confirm")).toBeNull();
  await userEvent.click(toggle);
  expect((screen.getByTestId("delete-confirm") as HTMLInputElement).value).toBe("");
});

test("delete account stays disabled until the typed email matches", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("location", { ...window.location, assign: vi.fn() });
  setup("Ada");
  await userEvent.click(screen.getByTestId("delete-toggle"));
  const button = screen.getByTestId("delete-account") as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  await userEvent.type(screen.getByTestId("delete-confirm"), "qa+wrong@example.com");
  expect(button.disabled).toBe(true);
  await userEvent.clear(screen.getByTestId("delete-confirm"));
  await userEvent.type(screen.getByTestId("delete-confirm"), " QA+A@example.com ");
  expect(button.disabled).toBe(false);
  await userEvent.click(button);
  await vi.waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/account",
      expect.objectContaining({ method: "DELETE", body: JSON.stringify({ email: "qa+a@example.com" }) }),
    ),
  );
});
