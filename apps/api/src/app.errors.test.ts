import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import type { Store } from "./store";

const validPassword = randomUUID();

// A database created before a later column (such as users.timezone) makes the insert throw a driver
// error whose message carries the statement's parameters.
function failingStore(): Store {
  const fail = async () => {
    throw new Error('Failed query: insert into "users" params: ann@example.com,secret-hash');
  };
  return { createUser: fail, findUserByEmail: fail } as unknown as Store;
}

describe("unexpected errors", () => {
  it("answers signup with a JSON 500 and no internals", async () => {
    const res = await request(createApp(failingStore()))
      .post("/api/auth/signup")
      .send({ email: "ann@example.com", password: validPassword });
    expect(res.status).toBe(500);
    expect(res.headers["content-type"]).toMatch(/json/);
    expect(res.body).toEqual({ error: "Internal server error" });
    expect(res.text).not.toContain("secret-hash");
  });

  it("answers login with a JSON 500", async () => {
    const res = await request(createApp(failingStore()))
      .post("/api/auth/login")
      .send({ email: "ann@example.com", password: validPassword });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Internal server error" });
  });
});
