/**
 * Normalized LaTeX AST.
 *
 * This is intentionally narrower than LaTeXML's AST: we only model the
 * structural elements known-tree needs to chunk a paper into atomic
 * knowledge units. A future LaTeXML adapter must produce nodes that
 * conform to this shape.
 */
export type AstNode =
  | DocumentNode
  | SectionNode
  | ParagraphNode
  | EnvironmentNode
  | EquationNode
  | CitationNode
  | RefNode;

export interface BaseNode {
  type: string;
  /** byte offsets in the source .tex file */
  span: { start: number; end: number };
}

export interface DocumentNode extends BaseNode {
  type: "document";
  title?: string;
  abstract?: string;
  children: AstNode[];
}

export interface SectionNode extends BaseNode {
  type: "section";
  /** 1 = section, 2 = subsection, 3 = subsubsection */
  level: 1 | 2 | 3;
  title: string;
  /** slugified identifier derived from title */
  id: string;
  children: AstNode[];
}

export interface ParagraphNode extends BaseNode {
  type: "paragraph";
  text: string;
}

/**
 * Theorem-like or proof-like LaTeX environment (theorem, lemma, definition,
 * proof, corollary, etc.) plus generic blocks we will classify later.
 */
export interface EnvironmentNode extends BaseNode {
  type: "environment";
  /** environment name as written (lowercased) */
  name: string;
  /** semantic kind we map name to, or "other" */
  kind:
    | "definition"
    | "theorem"
    | "lemma"
    | "proof"
    | "corollary"
    | "assumption"
    | "remark"
    | "example"
    | "other";
  /** raw inner text, paragraphs joined */
  text: string;
  children: AstNode[];
}

export interface EquationNode extends BaseNode {
  type: "equation";
  /** raw TeX body, without delimiters */
  tex: string;
  label?: string;
  /** equation, align, gather, etc. */
  env: string;
}

export interface CitationNode extends BaseNode {
  type: "citation";
  keys: string[];
}

export interface RefNode extends BaseNode {
  type: "ref";
  key: string;
}
