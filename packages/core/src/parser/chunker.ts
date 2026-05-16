/**
 * Chunk an AST into ordered candidate units for the LLM extractor.
 *
 * Each chunk is the smallest piece of the paper that *might* become one
 * Atomic Knowledge Unit (AKU). The LLM still decides whether to emit a
 * unit and what its semantic shape is; the chunker only enforces:
 *
 *   - sections become parent candidates (one chunk per section, headed by
 *     its title + introductory paragraphs)
 *   - each theorem-like environment becomes its own chunk
 *   - equations are attached to the nearest surrounding chunk (not split
 *     into their own unit by default; the extractor may promote them)
 *
 * Output is deterministic given an input AST, which is required for the
 * property test "shuffle section order -> identical tree" (we don't
 * shuffle here; that test reorders top-level sections and verifies the
 * id/parent/type set is unchanged after extraction).
 */
import type { AstNode, DocumentNode, EnvironmentNode, SectionNode } from "./ast.js";

export interface Chunk {
  /** stable id derived from section slug + sub-index */
  id: string;
  /** chunk kind hint; LLM may override */
  hint: "document_root" | "section" | "environment";
  /** suggested parent chunk id (null = root) */
  parentId: string | null;
  /** depth from root, 0 for root */
  depth: number;
  /** human-readable title or first line */
  title: string;
  /** raw concatenated text */
  text: string;
  /** raw concatenated TeX for equations inside this chunk */
  equationsTex: string;
  /** byte span in source */
  span: { start: number; end: number };
  /** citation keys collected from this chunk */
  cites: string[];
}

export function chunkDocument(doc: DocumentNode): Chunk[] {
  const chunks: Chunk[] = [];
  const rootId = "root";
  /** ordinal counter for "<parent>__<kind>" suffix; reset per parent */
  const envOrdinals = new Map<string, number>();

  const rootText =
    [doc.title ? `Title: ${doc.title}` : null, doc.abstract ? `Abstract: ${doc.abstract}` : null]
      .filter(Boolean)
      .join("\n\n") || "(paper root)";

  chunks.push({
    id: rootId,
    hint: "document_root",
    parentId: null,
    depth: 0,
    title: doc.title ?? "paper",
    text: rootText,
    equationsTex: "",
    span: doc.span,
    cites: [],
  });

  for (const child of doc.children) {
    walk(child, rootId, 1, chunks, envOrdinals);
  }
  return chunks;
}

function walk(
  node: AstNode,
  parentId: string,
  depth: number,
  out: Chunk[],
  envOrdinals: Map<string, number>
): void {
  if (node.type === "section") {
    const sec = node as SectionNode;
    const { intro, blocks } = splitSection(sec);
    const cites = collectCites(intro.concat(blocks));
    const equations = collectEquations(intro);
    out.push({
      id: sec.id,
      hint: "section",
      parentId,
      depth,
      title: sec.title,
      text: textOf(intro) || sec.title,
      equationsTex: equations,
      span: sec.span,
      cites,
    });
    for (const b of blocks) walk(b, sec.id, depth + 1, out, envOrdinals);
    return;
  }
  if (node.type === "environment") {
    const env = node as EnvironmentNode;
    // Stable id: <parent>__<kind>_<n>, where n increments per (parent, kind).
    // This is invariant under reordering of OTHER parents' children, which
    // is what the property test "shuffle sections preserves tree" needs.
    const ordKey = `${parentId}::${env.kind}`;
    const n = (envOrdinals.get(ordKey) ?? 0) + 1;
    envOrdinals.set(ordKey, n);
    const id = `${parentId}__${env.kind}_${n}`;
    const safeId = id.toLowerCase().replace(/[^a-z0-9_]+/g, "_");
    out.push({
      id: safeId,
      hint: "environment",
      parentId,
      depth,
      title: `${env.kind}_${n}`,
      text: env.text,
      equationsTex: "",
      span: env.span,
      cites: collectCites([env]),
    });
    return;
  }
  // paragraphs and equations at this level are not separate chunks; they
  // are folded into their parent section's text. We rely on splitSection
  // to capture intro content.
}

function splitSection(sec: SectionNode): {
  intro: AstNode[];
  blocks: AstNode[];
} {
  const intro: AstNode[] = [];
  const blocks: AstNode[] = [];
  for (const c of sec.children) {
    if (c.type === "section" || c.type === "environment") {
      blocks.push(c);
    } else {
      intro.push(c);
    }
  }
  return { intro, blocks };
}

function textOf(nodes: AstNode[]): string {
  return nodes
    .map((n) => {
      if (n.type === "paragraph") return n.text;
      if (n.type === "equation") return `$$${n.tex}$$`;
      return "";
    })
    .filter(Boolean)
    .join("\n\n");
}

function collectEquations(nodes: AstNode[]): string {
  return nodes
    .filter((n) => n.type === "equation")
    .map((n) => (n as { tex: string }).tex)
    .join("\n\n");
}

function collectCites(nodes: AstNode[]): string[] {
  const keys: string[] = [];
  const visit = (n: AstNode): void => {
    if (n.type === "citation") {
      for (const k of n.keys) keys.push(k);
    }
    const c = (n as { children?: AstNode[] }).children;
    if (Array.isArray(c)) for (const child of c) visit(child);
  };
  for (const n of nodes) visit(n);
  return Array.from(new Set(keys));
}
