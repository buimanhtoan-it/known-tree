import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  RuleBasedExtractor,
  chunkDocument,
  parseLatex,
  writeUnit,
} from "@known-tree/core";
import { UnitsApi, buildApiTree, buildGraph } from "./api.js";

const PAPER = resolve(
  __dirname,
  "../../../fixtures/golden/attention/paper.tex"
);

async function compileGolden(unitsDir: string): Promise<void> {
  const src = await readFile(PAPER, "utf8");
  const drafts = new RuleBasedExtractor().extract(
    chunkDocument(parseLatex(src)),
    src
  );
  const idToParent = new Map<string, string | null>();
  for (const d of drafts) idToParent.set(d.id, d.parent);
  for (const d of drafts) {
    await writeUnit(d, { rootDir: unitsDir, idToParent });
  }
}

describe("UnitsApi", () => {
  it("lists units, returns tree+graph, verifies clean", async () => {
    const tmp = await mkdtemp(join(tmpdir(), "kt-viewer-api-"));
    try {
      const out = join(tmp, "units");
      await compileGolden(out);

      const api = new UnitsApi(out);
      const units = await api.listUnits();
      expect(units.length).toBeGreaterThan(8);

      const tree = await api.getTree();
      expect(tree.root?.id).toBe("root");

      const graph = await api.getGraph();
      expect(graph.nodes.length).toBe(units.length);
      // every parent edge has both endpoints in nodes
      const ids = new Set(graph.nodes.map((n) => n.id));
      for (const e of graph.edges) {
        expect(ids.has(e.from)).toBe(true);
        expect(ids.has(e.to)).toBe(true);
      }
      // depth==0 only for root
      const roots = graph.nodes.filter((n) => n.depth === 0);
      expect(roots).toHaveLength(1);
      expect(roots[0].id).toBe("root");

      const verify = await api.getVerify();
      expect(verify.ok).toBe(true);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});

describe("buildApiTree / buildGraph pure functions", () => {
  it("buildApiTree sorts children deterministically", () => {
    const units = [
      mk("root", null),
      mk("z", "root"),
      mk("a", "root"),
      mk("m", "root"),
    ];
    const { root } = buildApiTree(units);
    expect(root!.children.map((c) => c.id)).toEqual(["a", "m", "z"]);
  });

  it("buildGraph produces requires edges in addition to parent edges", () => {
    const units = [
      mk("root", null),
      mk("a", "root", []),
      mk("b", "root", ["a"]),
    ];
    const g = buildGraph(units);
    const kinds = g.edges.map((e) => `${e.kind}:${e.from}->${e.to}`).sort();
    expect(kinds).toContain("parent:root->a");
    expect(kinds).toContain("parent:root->b");
    expect(kinds).toContain("requires:a->b");
  });
});

function mk(id: string, parent: string | null, requires: string[] = []) {
  return {
    id,
    type: "method" as const,
    parent,
    children: [],
    requires,
    defines_symbols: [],
    explains_parent: parent ? `child of ${parent}` : "",
    source_span: { file: "x.tex", start: 0, end: 0 },
    hash: "h",
    body_markdown: "",
    equations_tex: "",
    cites: [],
    folder: `/u/${id}`,
  };
}
