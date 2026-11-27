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
