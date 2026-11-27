import type { Attachment } from "@scaffold/shared";
import { MAX_ATTACHMENTS, type WriteOptions } from "../store";
import { notFound, ok, toolError } from "./errors";
import type { Json, ToolDef } from "./registry";

const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];
const JPEG_MAGIC = [0xff, 0xd8, 0xff];
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const CLAUDE: WriteOptions = { source: "claude" };

const str = (description: string) => ({ type: "string", description });
const requiredId = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
const invalid = (error: string, field?: string) => toolError(400, error, field);
const hasPrefix = (buf: Buffer, magic: number[]) => magic.every((b, i) => buf[i] === b);
const extensionOf = (contentType: Attachment["contentType"]) => (contentType === "image/png" ? "png" : "jpg");

const def = (name: string, description: string, properties: Json, required: string[], handler: ToolDef["handler"]): ToolDef => ({
  name,
  description,
  parameters: { type: "object", properties, required },
  handler,
});

export const tools: ToolDef[] = [
  def("list_attachments", "List a todo's images with a download link valid for 10 minutes", { todoId: str("Todo id") }, ["todoId"], async ({ store, userId, origin }, args) => {
    const todoId = requiredId(args.todoId);
    if (!todoId) return invalid("todoId is required", "todoId");
    const todo = await store.getTodoDetail(userId, todoId);
    if (!todo || todo.access === "shared") return notFound();
    const listed = [];
    for (const [i, att] of (todo.attachments ?? []).entries()) {
      const link = await store.createAttachmentLink(userId, todoId, att.id);
      if (!link) continue;
      listed.push({
        id: att.id,
        name: `image-${i + 1}.${extensionOf(att.contentType)}`,
        size: att.size,
        contentType: att.contentType,
        downloadUrl: `${origin ?? ""}/api/attachments/dl/${link.token}`,
        expiresAt: link.expiresAt,
      });
    }
    return ok(listed);
  }),
  def(
    "add_attachment",
    "Attach a PNG or JPEG image (up to 2 MB, at most 3 per todo) to a todo",
    { todoId: str("Todo id"), contentType: { type: "string", enum: ["image/png", "image/jpeg"], description: "image/png or image/jpeg" }, dataBase64: str("The image bytes, base64-encoded") },
    ["todoId", "contentType", "dataBase64"],
    async ({ store, userId }, args) => {
      const todoId = requiredId(args.todoId);
      if (!todoId) return invalid("todoId is required", "todoId");
      const { contentType, dataBase64 } = args;
      if (contentType !== "image/png" && contentType !== "image/jpeg") return invalid("contentType must be image/png or image/jpeg", "contentType");
      if (typeof dataBase64 !== "string" || dataBase64 === "" || dataBase64.length % 4 !== 0 || !BASE64.test(dataBase64)) return invalid("dataBase64 must be valid base64", "dataBase64");
      if ((dataBase64.length / 4) * 3 - 2 > MAX_ATTACHMENT_BYTES) return invalid("Image must be at most 2 MB", "dataBase64");
      const data = Buffer.from(dataBase64, "base64");
      if (data.length > MAX_ATTACHMENT_BYTES) return invalid("Image must be at most 2 MB", "dataBase64");
      const actual = hasPrefix(data, PNG_MAGIC) ? "image/png" : hasPrefix(data, JPEG_MAGIC) ? "image/jpeg" : null;
      if (!actual) return invalid("dataBase64 is not a valid PNG or JPEG image", "dataBase64");
      if (actual !== contentType) return invalid(`contentType ${contentType} does not match the image data (${actual})`, "contentType");
      const result = await store.addAttachment(userId, todoId, contentType, data, CLAUDE);
      if (result === "not_found") return notFound();
      if (result === "limit") return toolError(409, `A todo can have at most ${MAX_ATTACHMENTS} images`);
      return ok(result);
    },
  ),
  def("delete_attachment", "Remove an image from a todo", { todoId: str("Todo id"), attachmentId: str("Attachment id") }, ["todoId", "attachmentId"], async ({ store, userId }, args) => {
    const todoId = requiredId(args.todoId);
    const attachmentId = requiredId(args.attachmentId);
    if (!todoId) return invalid("todoId is required", "todoId");
    if (!attachmentId) return invalid("attachmentId is required", "attachmentId");
    return (await store.removeAttachment(userId, todoId, attachmentId, CLAUDE)) ? ok({ deleted: true }) : notFound();
  }),
];
