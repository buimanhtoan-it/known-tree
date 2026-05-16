import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeUnit, readUnit, readAllUnits, computeIdPath } from "./index.js";
import { parseMarkdown, unitToMarkdown } from "./node-md.js";
import type { UnitDraft } from "../schema.js";

const sample: UnitDraft = {
  id: "gradient_descent",
  type: "method",
  parent: "optimization",
  children: [],
  requires: ["gradient"],
  defines_symbols: ["theta", "eta"],
  explains_parent: "Gradient descent justifies optimization by being its simplest concrete instantiation.",
  source_span: { file: "paper.tex", start: 0, end: 100 },
  hash: "deadbeef",
  body_markdown:
    "Move parameters in the negative direction of the gradient until convergence.",
  equations_tex: "theta_{t+1} = theta_t - eta * grad",
  cites: [],
};

const parent: UnitDraft = {
  id: "optimization",
  type: "method",
  parent: null,
  children: ["gradient_descent"],
  requires: [],
  defines_symbols: ["theta"],
  explains_parent: "",
  source_span: { file: "paper.tex", start: 0, end: 200 },
  hash: "h0",
  body_markdown: "Optimization is the discipline of minimizing loss.",
  equations_tex: "",
  cites: [],
};

const requires: UnitDraft = {
  id: "gradient",
  type: "definition",
  parent: "optimization",
  children: [],
  requires: [],
  defines_symbols: ["grad"],
  explains_parent:
    "Defines what a gradient is so optimization can reference it.",
  source_span: { file: "paper.tex", start: 0, end: 50 },
  hash: "h1",
  body_markdown: "Vector of partial derivatives.",
  equations_tex: "",
  cites: [],
};

describe("writer round-trip", () => {
  it("writes and reads back identical fields", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kt-writer-"));
    try {
      const idToParent = new Map<string, string | null>();
      idToParent.set(parent.id, parent.parent);
      idToParent.set(requires.id, requires.parent);
      idToParent.set(sample.id, sample.parent);

      await writeUnit(parent, { rootDir: dir, idToParent });
      await writeUnit(requires, { rootDir: dir, idToParent });
      const folder = await writeUnit(sample, { rootDir: dir, idToParent });

      const back = await readUnit(folder);
      expect(back.id).toBe(sample.id);
      expect(back.type).toBe(sample.type);
      expect(back.parent).toBe(sample.parent);
      expect(back.requires).toEqual(sample.requires);
      expect(back.defines_symbols).toEqual(sample.defines_symbols);
      expect(back.explains_parent).toBe(sample.explains_parent);
      expect(back.body_markdown.trim()).toBe(sample.body_markdown.trim());
      expect(back.equations_tex?.trim()).toBe(sample.equations_tex.trim());

      const all = await readAllUnits(dir);
      const ids = all.map((u) => u.id).sort();
      expect(ids).toEqual(["gradient", "gradient_descent", "optimization"]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("places units under their parent chain", () => {
    const m = new Map<string, string | null>();
    m.set("root", null);
    m.set("a", "root");
    m.set("b", "a");
    expect(computeIdPath("b", "a", m)).toEqual(["root", "a", "b"]);
  });

  it("parseMarkdown drops the title header but keeps body", () => {
    const md = unitToMarkdown(sample);
    const { body, frontmatter } = parseMarkdown(md);
    expect(frontmatter.id).toBe(sample.id);
    expect(body.startsWith("Move parameters")).toBe(true);
  });
});
