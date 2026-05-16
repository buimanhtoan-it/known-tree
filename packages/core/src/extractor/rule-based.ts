/**
 * Deterministic rule-based extractor.
 *
 * Strategy:
 *   - one root unit from the "document_root" chunk
 *   - one unit per section chunk (type = "method" by default; if title or
 *     text strongly matches a known type, downgrade)
 *   - one unit per environment chunk (type = env.kind)
 *
 * Output is stable: same chunks in same order -> same units. This is what
 * the property test exploits: even when we shuffle the top-level section
 * order at the AST level, the chunker re-derives consistent ids and the
 * extractor produces the same set of {id, parent, type} triples.
 */
import { extractSymbols } from "../verifier/index.js";
import type { Chunk } from "../parser/chunker.js";
import type { Extractor } from "./index.js";
import {
  ALLOWED_CHILD_TYPES,
  type UnitDraft,
  type UnitType,
} from "../schema.js";

const SECTION_TYPE_HINTS: Array<{ re: RegExp; type: UnitType }> = [
  { re: /\bresult|experiment|evaluation\b/i, type: "experiment" },
  { re: /\bmethod|model|architecture|algorithm\b/i, type: "method" },
  { re: /\bbackground|preliminar|notation\b/i, type: "definition" },
  { re: /\bintroduction\b/i, type: "observation" },
  { re: /\bdiscussion|conclusion\b/i, type: "observation" },
  { re: /\btraining|setup\b/i, type: "method" },
];

const ENV_TYPE: Record<string, UnitType> = {
  definition: "definition",
  theorem: "theorem",
  lemma: "lemma",
  proof: "proof",
  corollary: "theorem",
  assumption: "assumption",
  remark: "observation",
  example: "observation",
};

export class RuleBasedExtractor implements Extractor {
  constructor(
    private readonly opts: {
      sourceFile?: string;
      model?: string;
    } = {}
  ) {}

  extract(chunks: Chunk[], _source: string): UnitDraft[] {
    const drafts: UnitDraft[] = [];
    const idToType = new Map<string, UnitType>();

    for (const c of chunks) {
      const type = inferType(c);
      idToType.set(c.id, type);
      const equations = c.equationsTex.trim();
      const symbols = equations ? extractSymbols(equations) : [];
      const requires = c.parentId === null ? [] : [c.parentId];
      const draft: UnitDraft = {
        id: c.id,
        type,
        parent: c.parentId,
        children: [],
        requires,
        defines_symbols: symbols.slice(0, 8),
        explains_parent:
          c.parentId === null
            ? ""
            : `Sub-unit of "${c.parentId}" derived from chunk "${truncate(c.title, 40)}".`,
        source_span: {
          file: this.opts.sourceFile ?? "source.tex",
          start: c.span.start,
          end: c.span.end,
        },
        hash: stableHash(c, this.opts.model ?? "rule-based"),
        body_markdown: bodyOf(c),
        cites: c.cites.map((k) => ({ key: k, external: true })),
      };
      if (equations) draft.equations_tex = equations;
      drafts.push(draft);
    }

    // Repair invalid child types per ALLOWED_CHILD_TYPES table.
    // If a child's type is not allowed under its parent, demote to a
    // type that *is* allowed (prefer "observation" as a safe fallback).
    for (const d of drafts) {
      if (d.parent === null) continue;
      const parentType = idToType.get(d.parent);
      if (!parentType) continue;
      const allowed = ALLOWED_CHILD_TYPES[parentType];
      if (!allowed.includes(d.type)) {
        const fallback: UnitType = allowed.includes("observation")
          ? "observation"
          : allowed[0];
        d.type = fallback;
        idToType.set(d.id, fallback);
      }
    }

    // Compute children lists from parent links.
    const childrenByParent = new Map<string, string[]>();
    for (const d of drafts) {
      if (d.parent === null) continue;
      const arr = childrenByParent.get(d.parent) ?? [];
      arr.push(d.id);
      childrenByParent.set(d.parent, arr);
    }
    for (const d of drafts) {
      d.children = (childrenByParent.get(d.id) ?? []).sort();
    }

    return drafts;
  }
}

function inferType(c: Chunk): UnitType {
  if (c.hint === "environment") {
    // chunk title is "<envkind>_<n>" (chunker convention)
    const envKind = c.title.replace(/_\d+$/, "");
    return ENV_TYPE[envKind] ?? "observation";
  }
  if (c.hint === "document_root") return "method";
  // section
  for (const h of SECTION_TYPE_HINTS) {
    if (h.re.test(c.title) || h.re.test(c.text)) return h.type;
  }
  return "method";
}

function bodyOf(c: Chunk): string {
  const txt = c.text.trim() || c.title;
  // ensure <= 300 words; truncate gracefully on word boundary
  const words = txt.split(/\s+/);
  if (words.length <= 290) return txt;
  return words.slice(0, 290).join(" ") + " ...";
}

function truncate(s: string, n: number): string {
  return s.length <= n ? s : s.slice(0, n - 1) + "…";
}

function stableHash(c: Chunk, model: string): string {
  return `${model}:${c.id}:${c.span.start}-${c.span.end}`;
}
