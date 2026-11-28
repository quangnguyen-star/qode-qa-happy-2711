import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { ME_KEY } from "@/lib/auth";
import ProfilePage from "./ProfilePage";

afterEach(() => vi.unstubAllGlobals());

function setup(displayName: string | null) {
  const client = new QueryClient();
  const user = { id: "u1", email: "qa+a@example.com", displayName };
  client.setQueryData(ME_KEY, user);
  render(
    <QueryClientProvider client={client}>
      <ProfilePage user={user} />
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

test("saving updates the cached user", async () => {
  const fetchMock = stubFetch(200, { id: "u1", email: "qa+a@example.com", displayName: "Grace" });
  const client = setup(null);
  await userEvent.type(screen.getByTestId("profile-display-name"), "  Grace ");
  await userEvent.click(screen.getByTestId("profile-save"));
  expect(await screen.findByText("Profile saved")).toBeTruthy();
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
  await userEvent.click(screen.getByTestId("password-save"));
  expect(await screen.findByTestId("password-changed")).toBeTruthy();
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
  await userEvent.click(screen.getByTestId("password-save"));
  expect(screen.getAllByText("At least 8 characters").length).toBeGreaterThan(0);
  expect(fetchMock).not.toHaveBeenCalled();
});

test("delete account stays disabled until the typed email matches", async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("location", { ...window.location, assign: vi.fn() });
  setup("Ada");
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
