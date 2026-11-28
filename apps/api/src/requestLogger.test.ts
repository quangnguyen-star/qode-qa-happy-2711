import { Writable } from "node:stream";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { requestLogger } from "./app";

describe("request logger", () => {
  it("logs one JSON line per request without credentials, bodies or query strings", async () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _enc, cb) {
        lines.push(...chunk.toString().split("\n").filter(Boolean));
        cb();
      },
    });
    const app = express();
    app.use(requestLogger(stream));
    app.use(express.json());
    app.post("/api/x", (_req, res) => {
      res.cookie("sid", "set-cookie-secret").json({ ok: true });
    });

    const res = await request(app)
      .post("/api/x?token=query-secret")
      .set("Cookie", "sid=cookie-secret")
      .set("Authorization", "Bearer bearer-secret")
      .send({ note: "body-marker" });
    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 20));

    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]);
    expect(entry.res.statusCode).toBe(200);
    expect(typeof entry.responseTime).toBe("number");
    for (const secret of ["cookie-secret", "bearer-secret", "body-marker", "set-cookie-secret", "query-secret"]) {
      expect(lines[0]).not.toContain(secret);
    }
  });
});
