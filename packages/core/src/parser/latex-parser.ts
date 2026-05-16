/**
 * Minimal LaTeX parser sufficient for known-tree v0.1.
 *
 * Scope (by design):
 *  - \documentclass{...}, \begin{document}/\end{document}
 *  - \title, \author, \begin{abstract}
 *  - \section, \subsection, \subsubsection
 *  - theorem-like environments (theorem, lemma, definition, proof,
 *    corollary, assumption, remark, example)
 *  - display math: \begin{equation}, \[ ... \], align, gather
 *  - \cite{a,b}, \ref{x}, \label{x}
 *  - paragraphs (blank-line separated text)
 *
 * Out of scope: \newcommand expansion (handled by LaTeXML adapter later),
 * tables, figures, raw TikZ, BibTeX resolution.
 *
 * The parser produces an `AstNode` tree that downstream chunker/extractor
 * consume. Errors are tolerated: unknown commands are passed through as
 * literal text inside the enclosing paragraph.
 */
import type {
  AstNode,
  DocumentNode,
  EnvironmentNode,
  EquationNode,
  SectionNode,
  ParagraphNode,
  CitationNode,
  RefNode,
} from "./ast.js";
import { slug, uniqueSlug } from "./slug.js";

const THEOREM_ENVS: Record<string, EnvironmentNode["kind"]> = {
  theorem: "theorem",
  thm: "theorem",
  lemma: "lemma",
  lem: "lemma",
  definition: "definition",
  defn: "definition",
  def: "definition",
  proof: "proof",
  corollary: "corollary",
  cor: "corollary",
  assumption: "assumption",
  remark: "remark",
  example: "example",
};

const EQUATION_ENVS = new Set([
  "equation",
  "equation*",
  "align",
  "align*",
  "gather",
  "gather*",
  "multline",
  "multline*",
]);

interface Ctx {
  src: string;
  i: number;
  takenSlugs: Set<string>;
}

export function parseLatex(src: string): DocumentNode {
  const ctx: Ctx = { src, i: 0, takenSlugs: new Set() };

  const docMatch = src.match(/\\begin\{document\}([\s\S]*?)\\end\{document\}/);
  const body = docMatch ? docMatch[1] : src;
  const bodyStart = docMatch ? src.indexOf(docMatch[1]) : 0;

  const title = matchOne(src, /\\title\{([^}]*)\}/);
  const abstract = matchOne(
    src,
    /\\begin\{abstract\}([\s\S]*?)\\end\{abstract\}/
  );

  ctx.src = body;
  ctx.i = 0;
  const children = parseBlocks(ctx, bodyStart);

  return {
    type: "document",
    span: { start: 0, end: src.length },
    title: title ?? undefined,
    abstract: abstract?.trim() ?? undefined,
    children,
  };
}

function matchOne(s: string, re: RegExp): string | null {
  const m = s.match(re);
  return m ? m[1] : null;
}

/** Parse a sequence of top-level blocks until end of src. */
function parseBlocks(ctx: Ctx, baseOffset: number): AstNode[] {
  const out: AstNode[] = [];
  while (ctx.i < ctx.src.length) {
    skipWhitespaceAndComments(ctx);
    if (ctx.i >= ctx.src.length) break;

    const start = ctx.i;
    const ch = ctx.src.slice(ctx.i, ctx.i + 1);

    if (ch === "\\") {
      // section/subsection/subsubsection
      const secMatch = ctx.src
        .slice(ctx.i)
        .match(/^\\(section|subsection|subsubsection)\*?\s*\{([^}]*)\}/);
      if (secMatch) {
        ctx.i += secMatch[0].length;
        const level =
          secMatch[1] === "section" ? 1 : secMatch[1] === "subsection" ? 2 : 3;
        const title = secMatch[2].trim();
        const id = uniqueSlug(slug(title), ctx.takenSlugs);
        // Collect children until the next same-or-higher-level section
        const children = parseSectionChildren(ctx, level, baseOffset);
        const end = ctx.i;
        out.push({
          type: "section",
          level: level as 1 | 2 | 3,
          title,
          id,
          span: { start: start + baseOffset, end: end + baseOffset },
          children,
        });
        continue;
      }

      // \begin{env}
      const beginMatch = ctx.src.slice(ctx.i).match(/^\\begin\{([^}]+)\}/);
      if (beginMatch) {
        const env = beginMatch[1];
        const node = parseEnv(ctx, env, baseOffset);
        if (node) out.push(node);
        continue;
      }

      // display math \[ ... \]
      if (ctx.src.startsWith("\\[", ctx.i)) {
        const endIdx = ctx.src.indexOf("\\]", ctx.i + 2);
        if (endIdx !== -1) {
          const tex = ctx.src.slice(ctx.i + 2, endIdx).trim();
          ctx.i = endIdx + 2;
          out.push({
            type: "equation",
            env: "equation",
            tex,
            span: { start: start + baseOffset, end: ctx.i + baseOffset },
          });
          continue;
        }
      }
    }

    // paragraph: everything up to blank line or next \section/\begin/\[
    const para = parseParagraph(ctx, baseOffset);
    if (para.text.trim().length > 0) out.push(para);
  }
  return out;
}

function parseSectionChildren(
  ctx: Ctx,
  level: number,
  baseOffset: number
): AstNode[] {
  const out: AstNode[] = [];
  while (ctx.i < ctx.src.length) {
    skipWhitespaceAndComments(ctx);
    if (ctx.i >= ctx.src.length) break;

    const peek = ctx.src.slice(ctx.i);
    const sec = peek.match(/^\\(section|subsection|subsubsection)\*?\s*\{/);
    if (sec) {
      const nextLevel =
        sec[1] === "section" ? 1 : sec[1] === "subsection" ? 2 : 3;
      if (nextLevel <= level) break; // sibling or ancestor; stop
    }

    const start = ctx.i;
    if (sec) {
      const m = ctx.src
        .slice(ctx.i)
        .match(/^\\(section|subsection|subsubsection)\*?\s*\{([^}]*)\}/)!;
      ctx.i += m[0].length;
      const nextLevel =
        m[1] === "section" ? 1 : m[1] === "subsection" ? 2 : 3;
      const title = m[2].trim();
      const id = uniqueSlug(slug(title), ctx.takenSlugs);
      const children = parseSectionChildren(ctx, nextLevel, baseOffset);
      const end = ctx.i;
      out.push({
        type: "section",
        level: nextLevel as 1 | 2 | 3,
        title,
        id,
        span: { start: start + baseOffset, end: end + baseOffset },
        children,
      });
      continue;
    }

    const beginMatch = ctx.src.slice(ctx.i).match(/^\\begin\{([^}]+)\}/);
    if (beginMatch) {
      const node = parseEnv(ctx, beginMatch[1], baseOffset);
      if (node) out.push(node);
      continue;
    }

    if (ctx.src.startsWith("\\[", ctx.i)) {
      const endIdx = ctx.src.indexOf("\\]", ctx.i + 2);
      if (endIdx !== -1) {
        const tex = ctx.src.slice(ctx.i + 2, endIdx).trim();
        ctx.i = endIdx + 2;
        out.push({
          type: "equation",
          env: "equation",
          tex,
          span: { start: start + baseOffset, end: ctx.i + baseOffset },
        });
        continue;
      }
    }

    const para = parseParagraph(ctx, baseOffset);
    if (para.text.trim().length > 0) out.push(para);
  }
  return out;
}

function parseEnv(
  ctx: Ctx,
  name: string,
  baseOffset: number
): AstNode | null {
  const start = ctx.i;
  const open = `\\begin{${name}}`;
  const close = `\\end{${name}}`;
  ctx.i += open.length;
  const endIdx = ctx.src.indexOf(close, ctx.i);
  if (endIdx === -1) {
    // unterminated; consume rest as text paragraph
    const text = ctx.src.slice(ctx.i).trim();
    ctx.i = ctx.src.length;
    return {
      type: "paragraph",
      text,
      span: { start: start + baseOffset, end: ctx.i + baseOffset },
    };
  }
  const inner = ctx.src.slice(ctx.i, endIdx);
  ctx.i = endIdx + close.length;
  const end = ctx.i;

  if (EQUATION_ENVS.has(name)) {
    const label = matchOne(inner, /\\label\{([^}]+)\}/) ?? undefined;
    const tex = inner.replace(/\\label\{[^}]+\}/g, "").trim();
    const node: EquationNode = {
      type: "equation",
      env: name,
      tex,
      span: { start: start + baseOffset, end: end + baseOffset },
    };
    if (label) node.label = label;
    return node;
  }

  const kind = THEOREM_ENVS[name.toLowerCase()] ?? "other";
  const text = stripCommands(inner).trim();
  const children = parseInlineNodes(inner, start + baseOffset);
  return {
    type: "environment",
    name: name.toLowerCase(),
    kind,
    text,
    children,
    span: { start: start + baseOffset, end: end + baseOffset },
  };
}

function parseParagraph(ctx: Ctx, baseOffset: number): ParagraphNode {
  const start = ctx.i;
  let end = ctx.src.length;
  // Find next blank line or block boundary
  const tail = ctx.src.slice(ctx.i);
  const stopMatch = tail.match(
    /\n\s*\n|\\section\b|\\subsection\b|\\subsubsection\b|\\begin\{|\\\[/
  );
  if (stopMatch && stopMatch.index !== undefined) {
    end = ctx.i + stopMatch.index;
  }
  const raw = ctx.src.slice(ctx.i, end);
  ctx.i = end;
  return {
    type: "paragraph",
    text: stripCommands(raw).trim(),
    span: { start: start + baseOffset, end: end + baseOffset },
  };
}

/** Extract `\cite{}` and `\ref{}` from an environment body. */
function parseInlineNodes(text: string, baseOffset: number): AstNode[] {
  const out: AstNode[] = [];
  const reCite = /\\cite\{([^}]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = reCite.exec(text)) !== null) {
    const keys = m[1].split(",").map((k) => k.trim()).filter(Boolean);
    const node: CitationNode = {
      type: "citation",
      keys,
      span: { start: baseOffset + m.index, end: baseOffset + m.index + m[0].length },
    };
    out.push(node);
  }
  const reRef = /\\ref\{([^}]+)\}/g;
  while ((m = reRef.exec(text)) !== null) {
    const node: RefNode = {
      type: "ref",
      key: m[1],
      span: { start: baseOffset + m.index, end: baseOffset + m.index + m[0].length },
    };
    out.push(node);
  }
  return out;
}

/** Strip a few common commands so paragraph text reads cleanly. */
function stripCommands(s: string): string {
  return s
    .replace(/%[^\n]*\n/g, " ")
    .replace(/\\label\{[^}]+\}/g, "")
    .replace(/\\cite\{[^}]+\}/g, "")
    .replace(/\\ref\{[^}]+\}/g, "")
    .replace(/\\textbf\{([^}]*)\}/g, "$1")
    .replace(/\\emph\{([^}]*)\}/g, "$1")
    .replace(/\\textit\{([^}]*)\}/g, "$1")
    .replace(/\s+/g, " ");
}

function skipWhitespaceAndComments(ctx: Ctx): void {
  while (ctx.i < ctx.src.length) {
    const c = ctx.src[ctx.i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      ctx.i++;
      continue;
    }
    if (c === "%") {
      while (ctx.i < ctx.src.length && ctx.src[ctx.i] !== "\n") ctx.i++;
      continue;
    }
    break;
  }
}
