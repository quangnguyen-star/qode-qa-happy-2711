import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Attachment } from "@scaffold/shared";
import { ATTACHMENT_LINK_TTL_MS, MAX_ATTACHMENTS, type Store, type WriteOptions } from "../store";
import { tools } from "./attachments";

type Stored = Attachment & { todoId: string; userId: string; data: Buffer };

function fakeStore(now: { t: number }) {
  const todos = [
    { id: "t-a", userId: "user-a" },
    { id: "t-b", userId: "user-b" },
  ];
  const atts: Stored[] = [];
  const links = new Map<string, { attId: string; expires: number }>();
  const events: { todoId: string; kind: string; source?: string }[] = [];
  const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
  const store = {
    async getTodoDetail(userId: string, todoId: string) {
      const todo = todos.find((t) => t.id === todoId && t.userId === userId);
      if (!todo) return null;
      return { id: todoId, access: "owner", attachments: atts.filter((a) => a.todoId === todoId).map(({ id, contentType, size, createdAt }) => ({ id, contentType, size, createdAt })) };
    },
    async addAttachment(userId: string, todoId: string, contentType: Attachment["contentType"], data: Buffer, opts?: WriteOptions) {
      if (!todos.some((t) => t.id === todoId && t.userId === userId)) return "not_found" as const;
      if (atts.filter((a) => a.todoId === todoId).length >= MAX_ATTACHMENTS) return "limit" as const;
      const att: Stored = { id: randomUUID(), todoId, userId, contentType, size: data.length, createdAt: new Date(now.t).toISOString(), data };
      atts.push(att);
      events.push({ todoId, kind: "attachment_added", source: opts?.source });
      return { id: att.id, contentType, size: att.size, createdAt: att.createdAt };
    },
    async removeAttachment(userId: string, todoId: string, attId: string, opts?: WriteOptions) {
      const i = atts.findIndex((a) => a.id === attId && a.todoId === todoId && a.userId === userId);
      if (i < 0) return false;
      atts.splice(i, 1);
      events.push({ todoId, kind: "attachment_removed", source: opts?.source });
      return true;
    },
    async createAttachmentLink(userId: string, todoId: string, attId: string) {
      if (!atts.some((a) => a.id === attId && a.todoId === todoId && a.userId === userId)) return null;
      const token = randomUUID();
      const expires = now.t + ATTACHMENT_LINK_TTL_MS;
      links.set(hashOf(token), { attId, expires });
      return { token, expiresAt: new Date(expires).toISOString() };
    },
    async resolveAttachmentLink(token: string) {
      const link = links.get(hashOf(token));
      const att = link && link.expires > now.t ? atts.find((a) => a.id === link.attId) : undefined;
      return att ? { contentType: att.contentType, data: att.data } : null;
    },
  };
  return { store: store as unknown as Store, resolve: store.resolveAttachmentLink, events };
}

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("pixels")]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("pixels")]);
const tool = (name: string) => tools.find((t) => t.name === name)!;
const body = (r: { content: { text: string }[] }) => JSON.parse(r.content[0].text);

function setup() {
  const now = { t: Date.UTC(2026, 0, 1) };
  const fake = fakeStore(now);
  const run = (name: string, args: Record<string, unknown>, userId = "user-a") => tool(name).handler({ store: fake.store, userId, origin: "https://app.test" }, args);
  const add = (data: Buffer, contentType = "image/png", todoId = "t-a") => run("add_attachment", { todoId, contentType, dataBase64: data.toString("base64") });
  return { now, fake, run, add };
}

describe("attachment tools", () => {
  it("adds a PNG and a JPEG as claude and records the activity", async () => {
    const { add, fake } = setup();
    const png = await add(PNG);
    expect(png.isError).toBeUndefined();
    expect(body(png)).toMatchObject({ contentType: "image/png", size: PNG.length });
    expect((await add(JPEG, "image/jpeg")).isError).toBeUndefined();
    expect(fake.events).toEqual([
      { todoId: "t-a", kind: "attachment_added", source: "claude" },
      { todoId: "t-a", kind: "attachment_added", source: "claude" },
    ]);
  });

  it("refuses a fourth image with 409", async () => {
    const { add } = setup();
    for (let i = 0; i < MAX_ATTACHMENTS; i++) await add(PNG);
    expect(body(await add(PNG))).toMatchObject({ status: 409 });
  });

  it("rejects bad content types, mismatches, non-images, bad base64 and oversize with a field", async () => {
    const { add, run } = setup();
    expect(body(await add(PNG, "image/gif"))).toMatchObject({ status: 400, field: "contentType" });
    expect(body(await add(PNG, "image/jpeg"))).toMatchObject({ status: 400, field: "contentType" });
    expect(body(await add(Buffer.from("not an image")))).toMatchObject({ status: 400, field: "dataBase64" });
    expect(body(await run("add_attachment", { todoId: "t-a", contentType: "image/png", dataBase64: "@@@" }))).toMatchObject({ status: 400, field: "dataBase64" });
    const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);
    expect(body(await add(big))).toMatchObject({ status: 400, field: "dataBase64" });
  });

  it("answers 404 for another person's todo", async () => {
    const { add, run } = setup();
    expect(body(await add(PNG, "image/png", "t-b"))).toMatchObject({ status: 404 });
    expect(body(await run("list_attachments", { todoId: "t-b" }))).toMatchObject({ status: 404 });
    expect(body(await run("delete_attachment", { todoId: "t-b", attachmentId: "x" }))).toMatchObject({ status: 404 });
  });

  it("lists derived names and a link that serves the same bytes until it expires", async () => {
    const { add, run, now, fake } = setup();
    await add(PNG);
    await add(JPEG, "image/jpeg");
    const listed = body(await run("list_attachments", { todoId: "t-a" }));
    expect(listed.map((a: { name: string }) => a.name)).toEqual(["image-1.png", "image-2.jpg"]);
    expect(listed[0]).toMatchObject({ size: PNG.length, contentType: "image/png" });
    expect(listed[0].downloadUrl).toMatch(/^https:\/\/app\.test\/api\/attachments\/dl\/.+/);
    const token = listed[0].downloadUrl.split("/").pop();
    expect((await fake.resolve(token))?.data.equals(PNG)).toBe(true);
    now.t += ATTACHMENT_LINK_TTL_MS + 1;
    expect(await fake.resolve(token)).toBeNull();
  });

  it("deletes an attachment as claude", async () => {
    const { add, run, fake } = setup();
    const { id } = body(await add(PNG));
    expect(body(await run("delete_attachment", { todoId: "t-a", attachmentId: id }))).toEqual({ deleted: true });
    expect(fake.events.at(-1)).toEqual({ todoId: "t-a", kind: "attachment_removed", source: "claude" });
    expect(body(await run("delete_attachment", { todoId: "t-a", attachmentId: id }))).toMatchObject({ status: 404 });
  });
});
