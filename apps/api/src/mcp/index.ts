import express, { Router, type NextFunction, type Request, type Response } from "express";
import type { User } from "@scaffold/shared";
import { hashToken } from "../auth";
import type { Store } from "../store";
import { findTool, listTools, type Json } from "./registry";

const PROTOCOL_VERSION = "2025-03-26";
const MCP_BODY_LIMIT = "3mb";

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/** Stateless MCP over HTTP: one JSON-RPC message per POST, answered with application/json. */
export function mcpRouter(store: Store): Router {
  const router = Router();

  router.use(async (req: Request, res: Response, next: NextFunction) => {
    const match = /^Bearer (tdk_\S+)$/.exec(req.headers.authorization ?? "");
    const user = match ? await store.findApiKeyUser(hashToken(match[1])) : null;
    if (!user) {
      res.status(401).set("WWW-Authenticate", "Bearer").json({ error: "Invalid API key" });
      return;
    }
    res.locals.user = user satisfies User;
    next();
  });

  router.all("/", (req, res, next) => {
    if (req.method === "POST") {
      next();
      return;
    }
    res.status(405).set("Allow", "POST").json({ error: "Method not allowed" });
  });

  router.post("/", express.json({ limit: MCP_BODY_LIMIT }), async (req, res) => {
    const msg: unknown = req.body;
    if (!isObject(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
      res.status(400).json(rpcError(isObject(msg) ? msg.id : null, -32600, "Invalid Request"));
      return;
    }
    const { id, method } = msg;
    const params = isObject(msg.params) ? msg.params : {};
    const reply = (result: unknown) => res.json({ jsonrpc: "2.0", id, result });

    if (method.startsWith("notifications/")) {
      res.status(202).end();
      return;
    }
    if (id === undefined) {
      res.status(202).end();
      return;
    }
    switch (method) {
      case "initialize":
        reply({
          protocolVersion: typeof params.protocolVersion === "string" ? params.protocolVersion : PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: { name: "todo-app", version: "1.0.0" },
        });
        return;
      case "ping":
        reply({});
        return;
      case "tools/list":
        reply({ tools: listTools() });
        return;
      case "tools/call": {
        const tool = typeof params.name === "string" ? findTool(params.name) : undefined;
        if (!tool) {
          res.json(rpcError(id, -32602, "Unknown tool"));
          return;
        }
        const args = isObject(params.arguments) ? params.arguments : {};
        const origin = `${req.protocol}://${req.get("host")}`;
        reply(await tool.handler({ store, userId: (res.locals.user as User).id, origin }, args));
        return;
      }
      default:
        res.json(rpcError(id, -32601, "Method not found"));
    }
  });

  router.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    const status = (err as { status?: number }).status;
    if (typeof status === "number" && status >= 400 && status < 500) {
      res.status(status).json(rpcError(null, -32700, "Parse error"));
      return;
    }
    next(err);
  });

  return router;
}
