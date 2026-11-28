import { afterEach, expect, test, vi } from "vitest";
import { SESSION_EXPIRED_EVENT, api } from "./api";

afterEach(() => vi.unstubAllGlobals());

function respond(status: number) {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response("{}", { status })));
}

test("401s on a non-auth endpoint fire one session-expired event until a request succeeds", async () => {
  const handler = vi.fn();
  window.addEventListener(SESSION_EXPIRED_EVENT, handler);
  respond(401);
  await Promise.allSettled([api.listTodos(), api.listLists(), api.listTags()]);
  expect(handler).toHaveBeenCalledTimes(1);
  respond(200);
  await api.listTags();
  respond(401);
  await Promise.allSettled([api.listTags()]);
  expect(handler).toHaveBeenCalledTimes(2);
  window.removeEventListener(SESSION_EXPIRED_EVENT, handler);
});

test("a 401 from login does not fire the event", async () => {
  const handler = vi.fn();
  window.addEventListener(SESSION_EXPIRED_EVENT, handler);
  respond(200);
  await api.listTags();
  respond(401);
  await Promise.allSettled([api.login({ email: "qa+a@example.com", password: "x" }), api.me()]);
  expect(handler).not.toHaveBeenCalled();
  window.removeEventListener(SESSION_EXPIRED_EVENT, handler);
});
