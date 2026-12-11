import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A pool with no "error" listener turns a dropped idle connection into an uncaught exception that
// ends the process. The pool opens no connection until the first query, so this needs no database.
describe("database pool", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", "postgres://localhost:5432/pool_test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("survives an idle client error and logs only its type and code", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { getPool } = await import("@scaffold/db");
    const failure = Object.assign(new Error("terminating connection due to administrator command"), { code: "57P01" });

    expect(() => getPool().emit("error", failure)).not.toThrow();

    expect(log).toHaveBeenCalledTimes(1);
    const line = String(log.mock.calls[0]?.[0]);
    expect(JSON.parse(line)).toMatchObject({ level: "error", errName: "Error", errCode: "57P01" });
    expect(line).not.toContain("administrator command");
  });
});
