/**
 * Line-delimited JSON-RPC transport over stdio.
 *
 * MCP clients (Cursor, Claude Code) typically frame messages as either
 * line-delimited JSON or LSP-style "Content-Length" headers. We support
 * both: messages are written as a single JSON line; on input we accept
 * either bare JSON-per-line or LSP framing.
 */
import { Readable, Writable } from "node:stream";
import type { RpcServer, JsonRpcRequest } from "./rpc.js";

export async function runStdio(
  server: RpcServer,
  stdin: Readable = process.stdin,
  stdout: Writable = process.stdout
): Promise<void> {
  let buf = "";
  stdin.setEncoding("utf8");

  const writeMsg = (obj: unknown): void => {
    stdout.write(JSON.stringify(obj) + "\n");
  };

  return new Promise((resolve, reject) => {
    stdin.on("data", async (chunk: string) => {
      buf += chunk;
      // Try LSP framing first.
      while (true) {
        const lsp = tryDecodeLsp(buf);
        if (lsp) {
          buf = lsp.rest;
          await dispatch(lsp.payload);
          continue;
        }
        // Try line-delimited JSON.
        const nl = buf.indexOf("\n");
        if (nl === -1) break;
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        await dispatch(line);
      }
    });
    stdin.on("end", () => resolve());
    stdin.on("error", (e) => reject(e));

    async function dispatch(line: string): Promise<void> {
      let req: JsonRpcRequest;
      try {
        req = JSON.parse(line);
      } catch {
        writeMsg({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "parse error" },
        });
        return;
      }
      const res = await server.handle(req);
      if (res !== null) writeMsg(res);
    }
  });
}

function tryDecodeLsp(
  buf: string
): { payload: string; rest: string } | null {
  if (!buf.startsWith("Content-Length:")) return null;
  const headerEnd = buf.indexOf("\r\n\r\n");
  if (headerEnd === -1) return null;
  const header = buf.slice(0, headerEnd);
  const m = header.match(/Content-Length:\s*(\d+)/i);
  if (!m) return null;
  const len = parseInt(m[1], 10);
  const start = headerEnd + 4;
  if (buf.length < start + len) return null;
  const payload = buf.slice(start, start + len);
  return { payload, rest: buf.slice(start + len) };
}
