/**
 * Tiny HTTP viewer server.
 *
 * Implemented with built-in `node:http` so the package has zero runtime
 * dependencies beyond `@known-tree/core`. The UI is shipped as static
 * files in `dist/ui/` (copied by `scripts/bundle-ui.mjs` during build).
 *
 * Routes:
 *   GET /                       index.html
 *   GET /static/...             ui/<file>
 *   GET /api/info               { unitsDir, version }
 *   GET /api/units              [list]
 *   GET /api/units/:id          full unit
 *   GET /api/tree               { root, index }
 *   GET /api/graph              { nodes, edges, layout }
 *   GET /api/verify             { ok, errors, order? }
 *
 * The server reads from disk on every API request, so the view stays in
 * sync while an LLM (via MCP) writes new units in the background.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, resolve, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { UnitsApi } from "./api.js";

export interface ViewerOptions {
  unitsDir: string;
  port: number;
  host: string;
  /** path to dist/ui/. Resolved relative to this module by default. */
  uiDir?: string;
  /** if provided, called once when the server is listening with the URL. */
  onListen?: (url: string) => void;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

export interface ViewerHandle {
  url: string;
  close: () => Promise<void>;
}

export async function startViewer(opts: ViewerOptions): Promise<ViewerHandle> {
  const api = new UnitsApi(opts.unitsDir);
  const uiDir = resolve(
    opts.uiDir ??
      fileURLToPath(new URL("../dist/ui/", import.meta.url))
  );
  if (!existsSync(uiDir)) {
    // Dev fallback: when running from src/ via tsx/ts-node, dist/ui doesn't exist.
    // Fall back to ../ui/.
    const dev = resolve(uiDir, "../../ui");
    if (existsSync(dev)) {
      // eslint-disable-next-line no-param-reassign
      opts.uiDir = dev;
    }
  }
  const effectiveUiDir = opts.uiDir ? resolve(opts.uiDir) : uiDir;

  const server = createServer(async (req, res) => {
    try {
      await handle(req, res, api, effectiveUiDir, opts.unitsDir);
    } catch (e) {
      sendJson(res, 500, { error: (e as Error).message });
    }
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(opts.port, opts.host, () => {
      server.off("error", rejectListen);
      resolveListen();
    });
  });

  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : opts.port;
  const url = `http://${opts.host}:${port}`;
  opts.onListen?.(url);

  return {
    url,
    close: () =>
      new Promise<void>((res, rej) =>
        server.close((err) => (err ? rej(err) : res()))
      ),
  };
}

async function handle(
  req: IncomingMessage,
  res: ServerResponse,
  api: UnitsApi,
  uiDir: string,
  unitsDir: string
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = decodeURIComponent(url.pathname);

  // CORS for dev usage
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET" && req.method !== "HEAD") {
    sendJson(res, 405, { error: "method not allowed" });
    return;
  }

  if (path === "/" || path === "/index.html") {
    serveStatic(res, join(uiDir, "index.html"));
    return;
  }
  if (path.startsWith("/static/")) {
    const rel = path.slice("/static/".length);
    const safe = safeJoin(uiDir, rel);
    if (!safe) {
      sendJson(res, 400, { error: "bad path" });
      return;
    }
    serveStatic(res, safe);
    return;
  }
  if (path === "/api/info") {
    sendJson(res, 200, { unitsDir, version: "0.1.1" });
    return;
  }
  if (path === "/api/units") {
    sendJson(res, 200, await api.listUnits());
    return;
  }
  if (path.startsWith("/api/units/")) {
    const id = path.slice("/api/units/".length);
    const u = await api.getUnit(id);
    if (!u) {
      sendJson(res, 404, { error: `unit ${id} not found` });
      return;
    }
    sendJson(res, 200, u);
    return;
  }
  if (path === "/api/tree") {
    sendJson(res, 200, await api.getTree());
    return;
  }
  if (path === "/api/graph") {
    sendJson(res, 200, await api.getGraph());
    return;
  }
  if (path === "/api/verify") {
    sendJson(res, 200, await api.getVerify());
    return;
  }
  sendJson(res, 404, { error: "not found", path });
}

function safeJoin(base: string, rel: string): string | null {
  const norm = normalize(rel).replace(/^[\\/]+/, "");
  if (norm.split(sep).some((p) => p === "..")) return null;
  return join(base, norm);
}

function serveStatic(res: ServerResponse, file: string): void {
  if (!existsSync(file)) {
    sendJson(res, 404, { error: "not found", file });
    return;
  }
  const stat = statSync(file);
  if (!stat.isFile()) {
    sendJson(res, 404, { error: "not a file", file });
    return;
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", MIME[extname(file)] ?? "application/octet-stream");
  res.setHeader("Content-Length", String(stat.size));
  createReadStream(file).pipe(res);
}

function sendJson(res: ServerResponse, code: number, body: unknown): void {
  const buf = Buffer.from(JSON.stringify(body));
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Length", String(buf.length));
  res.end(buf);
}
