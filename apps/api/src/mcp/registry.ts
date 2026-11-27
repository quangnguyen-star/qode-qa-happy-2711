import type { Store } from "../store";
import type { ToolResult } from "./errors";
import { tools as annotations } from "./annotations";
import { tools as attachments } from "./attachments";
import { tools as core } from "./core";
import { tools as lists } from "./lists";
import { tools as progress } from "./progress";
import { tools as stages } from "./stages";
import { tools as tags } from "./tags";
import { tools as todos } from "./todos";

export type Json = Record<string, unknown>;

export type ToolCtx = { store: Store; userId: string; origin?: string };

export type ToolDef = {
  name: string;
  /** One line. */
  description: string;
  /** JSON schema of the arguments. */
  parameters: Json;
  handler(ctx: ToolCtx, args: Json): Promise<ToolResult>;
};

export const registry: ToolDef[] = [...core, ...lists, ...tags, ...todos, ...attachments, ...progress, ...annotations, ...stages];

export const findTool = (name: string): ToolDef | undefined => registry.find((t) => t.name === name);

/** The one list served by MCP tools/list and GET /api/mcp-tools (inputSchema repeats parameters for MCP clients). */
export function listTools() {
  return registry.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters, inputSchema: t.parameters }));
}
