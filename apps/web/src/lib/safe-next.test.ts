import { describe, expect, it } from "vitest";
import { loginUrlForExpiry, safeNext } from "./safe-next";

describe("safeNext", () => {
  it("accepts same-origin relative paths", () => {
    expect(safeNext("/board")).toBe("/board");
    expect(safeNext("/timeline?x=1")).toBe("/timeline?x=1");
  });
  it("rejects absolute, protocol-relative, backslash and auth paths", () => {
    expect(safeNext("https://evil.example/")).toBeNull();
    expect(safeNext("//evil.example")).toBeNull();
    expect(safeNext("/\\evil.example")).toBeNull();
    expect(safeNext("/login")).toBeNull();
    expect(safeNext(null)).toBeNull();
    expect(safeNext("")).toBeNull();
  });
});

describe("loginUrlForExpiry", () => {
  it("encodes the current path as next", () => {
    expect(loginUrlForExpiry("/board?a=b")).toBe("/login?expired=1&next=%2Fboard%3Fa%3Db");
  });
  it("omits next when the path is not safe", () => {
    expect(loginUrlForExpiry("/login")).toBe("/login?expired=1");
  });
});
