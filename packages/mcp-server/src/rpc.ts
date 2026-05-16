/**
 * Minimal MCP-compatible JSON-RPC 2.0 server over a transport.
 *
 * Speaks the subset of MCP that Cursor / Claude Code MCP clients use to
 * discover and call tools:
 *
 *   - method: "initialize"  -> server info + capabilities
 *   - method: "tools/list"  -> [{name, description, inputSchema}]
 *   - method: "tools/call"  -> { content: [{ type: "text", text: ... }] }
 *
 * The transport is abstract so we can unit-test the server in-process by
 * piping JSON objects directly, without spawning a child process.
 */
import { z, type ZodTypeAny } from "zod";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface ToolDef<A extends ZodTypeAny = ZodTypeAny, R = unknown> {
  name: string;
  description: string;
  args: A;
  handle: (args: z.infer<A>) => Promise<R> | R;
}

export interface ServerInfo {
  name: string;
  version: string;
}

export class RpcServer {
  private tools = new Map<string, ToolDef>();
  constructor(private readonly info: ServerInfo) {}

  register<A extends ZodTypeAny, R>(tool: ToolDef<A, R>): void {
    this.tools.set(tool.name, tool as unknown as ToolDef);
  }

  async handle(req: JsonRpcRequest): Promise<JsonRpcResponse | null> {
    const id = req.id ?? null;
    try {
      switch (req.method) {
        case "initialize":
          return ok(id, {
            protocolVersion: "2024-11-05",
            serverInfo: this.info,
            capabilities: { tools: {} },
          });
        case "tools/list": {
          const tools = Array.from(this.tools.values()).map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: zodToJsonSchema(t.args),
          }));
          return ok(id, { tools });
        }
        case "tools/call": {
          const p = req.params as
            | { name?: string; arguments?: unknown }
            | undefined;
          const name = p?.name;
          if (!name || !this.tools.has(name)) {
            return err(id, -32601, `unknown tool: ${name}`);
          }
          const tool = this.tools.get(name)!;
          const parsed = tool.args.safeParse(p?.arguments ?? {});
          if (!parsed.success) {
            return ok(id, {
              isError: true,
              content: [
                {
                  type: "text",
                  text: JSON.stringify(
                    {
                      ok: false,
                      errors: parsed.error.issues.map((i) => ({
                        message: i.message,
                        path: i.path.join("."),
                      })),
                    },
                    null,
                    2
                  ),
                },
              ],
            });
          }
          const result = await tool.handle(parsed.data);
          return ok(id, {
            content: [
              {
                type: "text",
                text: JSON.stringify(result, null, 2),
              },
            ],
          });
        }
        case "notifications/initialized":
          return null; // notification, no response
        case "ping":
          return ok(id, {});
        default:
          return err(id, -32601, `unknown method: ${req.method}`);
      }
    } catch (e) {
      return err(id, -32603, (e as Error).message);
    }
  }
}

function ok(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, result };
}

function err(
  id: string | number | null,
  code: number,
  message: string
): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

/**
 * Very small subset of zod->json-schema, sufficient for tool inputs we use.
 * MCP clients (Claude Code / Cursor) use this to render UI and validate.
 */
function zodToJsonSchema(t: ZodTypeAny): Record<string, unknown> {
  const def = (t as { _def: any })._def;
  const typeName: string = def.typeName;
  switch (typeName) {
    case "ZodObject": {
      const shape: Record<string, ZodTypeAny> = def.shape();
      const properties: Record<string, unknown> = {};
      const required: string[] = [];
      for (const [k, v] of Object.entries(shape)) {
        properties[k] = zodToJsonSchema(v);
        if (!isOptional(v)) required.push(k);
      }
      return required.length > 0
        ? { type: "object", properties, required }
        : { type: "object", properties };
    }
    case "ZodOptional":
      return zodToJsonSchema(def.innerType);
    case "ZodDefault":
      return zodToJsonSchema(def.innerType);
    case "ZodString":
      return { type: "string" };
    case "ZodNumber":
      return { type: "number" };
    case "ZodBoolean":
      return { type: "boolean" };
    case "ZodArray":
      return { type: "array", items: zodToJsonSchema(def.type) };
    case "ZodEnum":
      return { type: "string", enum: def.values };
    case "ZodLiteral":
      return { const: def.value };
    case "ZodNullable":
      return { ...zodToJsonSchema(def.innerType), nullable: true };
    case "ZodUnknown":
    case "ZodAny":
      return {};
    default:
      return {};
  }
}

function isOptional(t: ZodTypeAny): boolean {
  const tn = (t as { _def: any })._def.typeName;
  return tn === "ZodOptional" || tn === "ZodDefault";
}
