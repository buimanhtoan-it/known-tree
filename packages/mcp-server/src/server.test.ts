import { describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "./server.js";

const PAPER = String.raw`\documentclass{article}
\title{Test Paper}
\begin{document}
\begin{abstract}A simple paper.\end{abstract}

\section{Introduction}
Intro text.

\section{Method}
We define foo.

\begin{definition}
Foo is a thing.
\end{definition}

\end{document}
`;

async function setup() {
  const root = await mkdtemp(join(tmpdir(), "kt-mcp-"));
  const paper = join(root, "paper.tex");
  await writeFile(paper, PAPER, "utf8");
  const units = join(root, "units");
  const cache = join(root, "cache");
  const { server, session } = await createServer({
    paperPath: paper,
    unitsDir: units,
    cacheDir: cache,
    model: "test",
  });
  return { server, session, root, units };
}

async function call(server: Awaited<ReturnType<typeof setup>>["server"], name: string, args: unknown = {}) {
  const res = await server.handle({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  });
  if (!res || !res.result) throw new Error("no result");
  const content = (res.result as any).content[0].text;
  return JSON.parse(content);
}

describe("RpcServer + tools", () => {
  it("initialize and tools/list expose 6 tools", async () => {
    const { server, root } = await setup();
    try {
      const init = await server.handle({
        jsonrpc: "2.0",
        id: 0,
        method: "initialize",
      });
      expect(init?.result).toBeTruthy();

      const list = await server.handle({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
      });
      const tools = (list?.result as any).tools.map((t: any) => t.name);
      expect(tools.sort()).toEqual([
        "finish",
        "get_ast",
        "list_units",
        "propose_unit",
        "verify_all",
        "write_unit",
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("get_ast returns chunks including root", async () => {
    const { server, root } = await setup();
    try {
      const r = await call(server, "get_ast", {});
      expect(r.ok).toBe(true);
      expect(r.total).toBeGreaterThan(0);
      expect(r.chunks[0].id).toBe("root");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("propose_unit rejects bad schema", async () => {
    const { server, root } = await setup();
    try {
      const r = await call(server, "propose_unit", { unit: { id: "Bad" } });
      expect(r.ok).toBe(false);
      expect(r.errors.length).toBeGreaterThan(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("write_unit -> verify_all -> finish loop", async () => {
    const { server, root, units: _units } = await setup();
    try {
      // root unit
      const rootUnit = {
        id: "paper_root",
        type: "method",
        parent: null,
        children: [],
        requires: [],
        defines_symbols: ["x"],
        explains_parent: "",
        source_span: { file: "paper.tex", start: 0, end: 1 },
        hash: "h0",
        body_markdown: "Paper root.",
        cites: [],
      };
      const wr1 = await call(server, "write_unit", { unit: rootUnit });
      expect(wr1.ok).toBe(true);

      // child explaining root
      const childUnit = {
        id: "intro",
        type: "definition",
        parent: "paper_root",
        children: [],
        requires: ["paper_root"],
        defines_symbols: [],
        explains_parent: "Introduction tells the reader why the paper exists.",
        source_span: { file: "paper.tex", start: 1, end: 2 },
        hash: "h1",
        body_markdown: "Intro body.",
        cites: [],
      };
      const wr2 = await call(server, "write_unit", { unit: childUnit });
      expect(wr2.ok).toBe(true);

      const v = await call(server, "verify_all");
      expect(v.ok).toBe(true);
      expect(v.unit_count).toBe(2);

      const f = await call(server, "finish");
      expect(f.ok).toBe(true);
      expect(f.tree_path).toMatch(/tree\.json$/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("write_unit returns errors when verification fails", async () => {
    const { server, root } = await setup();
    try {
      // write a single non-root unit (parent=null is fine but children of nothing)
      // then write a unit that requires a ghost id
      const r0 = {
        id: "rootu",
        type: "method",
        parent: null,
        children: [],
        requires: [],
        defines_symbols: [],
        explains_parent: "",
        source_span: { file: "p.tex", start: 0, end: 1 },
        hash: "h",
        body_markdown: "x",
        cites: [],
      };
      await call(server, "write_unit", { unit: r0 });

      const bad = {
        id: "child",
        type: "method",
        parent: "rootu",
        children: [],
        requires: ["ghost"],
        defines_symbols: [],
        explains_parent: "explains rootu",
        source_span: { file: "p.tex", start: 1, end: 2 },
        hash: "h",
        body_markdown: "x",
        cites: [],
      };
      const w = await call(server, "write_unit", { unit: bad });
      expect(w.ok).toBe(false);
      const rules = w.errors.map((e: any) => e.rule);
      expect(rules).toContain("R1_require_resolves");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
