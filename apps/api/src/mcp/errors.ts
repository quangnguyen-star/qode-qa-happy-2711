export type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

export type ToolErrorStatus = 400 | 404 | 409;

export const ok = (value: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

/** Every tool failure: isError true with text JSON {"status", "field"?, "error"}. */
export function toolError(status: ToolErrorStatus, error: string, field?: string): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(field === undefined ? { status, error } : { status, field, error }) }], isError: true };
}

export const notFound = (error = "not found", field?: string): ToolResult => toolError(404, error, field);

/** First human-readable message and failing field for a failed zod parse. */
export function describeIssue(error: { issues: { path: PropertyKey[]; message: string }[] }, preferred: { message: string; field: string }[] = []): { error: string; field?: string } {
  for (const p of preferred) if (error.issues.some((i) => i.message === p.message)) return { error: p.message, field: p.field };
  const issue = error.issues[0];
  const field = issue.path.length ? String(issue.path[0]) : undefined;
  return { error: issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message, field };
}
