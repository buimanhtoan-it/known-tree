import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  RuleBasedExtractor,
  chunkDocument,
  parseLatex,
  readAllUnits,
  verifyAll,
  writeUnit,
} from "@known-tree/core";
import { cmdCompile, cmdVerify, defaultIo } from "../src/commands.js";

/**
 * Path to the golden fixture. We compute it relative to this test file so
 * the test works regardless of the workspace cwd.
 */
const GOLDEN_DIR = resolve(__dirname, "../../../fixtures/golden/attention");
const GOLDEN_PAPER = join(GOLDEN_DIR, "paper.tex");

function quietIo() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    io: {
      stdout: (s: string) => out.push(s),
      stderr: (s: string) => err.push(s),
    },
    out,
    err,
  };
}

describe("golden integration: Attention paper", () => {
  it("compiles to a verifiable tree under 5 minutes", async () => {
    const tmp = await mkdtemp(join(tmpdir(), "kt-golden-"));
    try {
      const t0 = Date.now();
      const { io } = quietIo();
      const r = await cmdCompile(
        { paperPath: GOLDEN_PAPER, unitsDir: tmp, clean: true },
        io
      );
      const elapsedMs = Date.now() - t0;
      expect(r.code).toBe(0);
      expect(elapsedMs).toBeLessThan(5 * 60 * 1000);
      expect(r.treePath).toMatch(/tree\.json$/);

      const tree = JSON.parse(await readFile(r.treePath, "utf8")) as any;
      expect(tree.root.id).toBe("root");
      // Acceptance: at least 8 atomic units extracted from this paper
      const ids = Object.keys(tree.index);
      expect(ids.length).toBeGreaterThanOrEqual(8);

      // Verifier must pass independently via `kt verify`
      const verifyCode = await cmdVerify(tmp, io);
      expect(verifyCode).toBe(0);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("extracts >= 80% of the gold theorem-like environments", async () => {
    const src = await readFile(GOLDEN_PAPER, "utf8");
    const doc = parseLatex(src);
    const chunks = chunkDocument(doc);
    const drafts = new RuleBasedExtractor().extract(chunks, src);

    // Gold environment count from the fixture (manual inspection):
    //   2 definitions, 1 assumption, 1 theorem  =>  4 theorem-like units
    const theoremLike = drafts.filter((d) =>
      ["definition", "theorem", "lemma", "proof", "assumption"].includes(d.type)
    );
    const gold = 4;
    const recall = theoremLike.length / gold;
    expect(recall).toBeGreaterThanOrEqual(0.8);
  });
});

describe("property: shuffling sections preserves tree shape", () => {
  it("produces the same set of (id, parent, type) regardless of section order", async () => {
    const original = await readFile(GOLDEN_PAPER, "utf8");
    const shuffled = shuffleTopLevelSections(original);
    const a = extractTriples(original);
    const b = extractTriples(shuffled);
    // Tree shape over types+parent shapes is preserved when section text is
    // shuffled, because chunker derives ids from titles (stable) and parent
    // links from structural depth, not from absolute position.
    //
    // We compare as a set: identical multiset of triples means identical
    // tree shape.
    expect(asMultiset(a)).toEqual(asMultiset(b));
  });
});

describe("round-trip: node.md <-> meta.json", () => {
  it("re-reading a written unit preserves all fields", async () => {
    const tmp = await mkdtemp(join(tmpdir(), "kt-rt-"));
    try {
      const src = await readFile(GOLDEN_PAPER, "utf8");
      const drafts = new RuleBasedExtractor().extract(
        chunkDocument(parseLatex(src)),
        src
      );
      const idToParent = new Map<string, string | null>();
      for (const d of drafts) idToParent.set(d.id, d.parent);
      for (const d of drafts) {
        await writeUnit(d, { rootDir: tmp, idToParent });
      }
      const back = await readAllUnits(tmp);
      // Same ids
      const a = drafts.map((d) => d.id).sort();
      const b = back.map((u) => u.id).sort();
      expect(b).toEqual(a);
      // Same parent links
      for (const u of back) {
        const original = drafts.find((d) => d.id === u.id)!;
        expect(u.parent).toBe(original.parent);
        expect(u.type).toBe(original.type);
        expect(u.requires.sort()).toEqual(original.requires.sort());
      }
      // Verifier passes
      expect(verifyAll(back).ok).toBe(true);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});

function extractTriples(src: string): Array<[string, string | null, string]> {
  const doc = parseLatex(src);
  const chunks = chunkDocument(doc);
  const drafts = new RuleBasedExtractor().extract(chunks, src);
  return drafts.map((d) => [d.id, d.parent, d.type]);
}

function asMultiset<T>(xs: T[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of xs) {
    const k = JSON.stringify(x);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

/**
 * Reorder top-level \section blocks inside \begin{document}..\end{document}.
 * Anything before the first \section is left as-is; the order of sections
 * is reversed.
 */
function shuffleTopLevelSections(tex: string): string {
  const doc = tex.match(/(\\begin\{document\}[\s\S]*?\\end\{document\})/);
  if (!doc) return tex;
  const body = doc[1];
  const inner = body.replace(/^\\begin\{document\}/, "").replace(/\\end\{document\}$/, "");
  // Find positions of top-level \section{...} occurrences
  const re = /\\section\{[^}]*\}/g;
  const positions: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(inner)) !== null) positions.push(m.index);
  if (positions.length < 2) return tex;
  const preamble = inner.slice(0, positions[0]);
  const blocks: string[] = [];
  for (let i = 0; i < positions.length; i++) {
    const start = positions[i];
    const end = i + 1 < positions.length ? positions[i + 1] : inner.length;
    blocks.push(inner.slice(start, end));
  }
  blocks.reverse();
  const newInner = `\\begin{document}${preamble}${blocks.join("")}\\end{document}`;
  return tex.replace(body, newInner);
}
