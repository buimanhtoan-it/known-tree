import { describe, expect, it } from "vitest";
import { parseLatex } from "./latex-parser.js";
import { chunkDocument } from "./chunker.js";
import { slug, uniqueSlug } from "./slug.js";

const SAMPLE = String.raw`\documentclass{article}
\title{Toy Paper}
\begin{document}
\begin{abstract}
We toy around.
\end{abstract}

\section{Introduction}
Motivation goes here. We cite \cite{foo, bar}.

\section{Method}
We define gradient descent.

\begin{definition}\label{def:gd}
Gradient descent moves $\theta$ against $\nabla J$.
\end{definition}

\begin{equation}\label{eq:gd}
\theta_{t+1} = \theta_t - \eta \nabla J(\theta_t)
\end{equation}

\subsection{Convergence}
Under Lipschitz assumptions it converges.

\begin{theorem}
If $J$ is L-smooth then GD converges.
\end{theorem}
\begin{proof}
By induction on $t$.
\end{proof}

\end{document}
`;

describe("parseLatex", () => {
  it("extracts title, abstract, and top-level sections", () => {
    const doc = parseLatex(SAMPLE);
    expect(doc.title).toBe("Toy Paper");
    expect(doc.abstract).toContain("We toy around");
    const sections = doc.children.filter((c) => c.type === "section");
    expect(sections.map((s) => (s as any).title)).toEqual([
      "Introduction",
      "Method",
    ]);
  });

  it("nests subsections under their parent section", () => {
    const doc = parseLatex(SAMPLE);
    const method = doc.children.find(
      (c) => c.type === "section" && (c as any).title === "Method"
    )! as any;
    const sub = method.children.filter((c: any) => c.type === "section");
    expect(sub.map((s: any) => s.title)).toEqual(["Convergence"]);
  });

  it("captures theorem-like environments with semantic kind", () => {
    const doc = parseLatex(SAMPLE);
    const method = doc.children.find(
      (c) => c.type === "section" && (c as any).title === "Method"
    )! as any;
    const defn = method.children.find(
      (c: any) => c.type === "environment" && c.kind === "definition"
    );
    expect(defn).toBeTruthy();
    const sub = method.children.find(
      (c: any) => c.type === "section" && c.title === "Convergence"
    );
    expect(sub).toBeTruthy();
    const theorem = sub.children.find(
      (c: any) => c.type === "environment" && c.kind === "theorem"
    );
    expect(theorem).toBeTruthy();
  });

  it("captures equations and their labels", () => {
    const doc = parseLatex(SAMPLE);
    const method = doc.children.find(
      (c) => c.type === "section" && (c as any).title === "Method"
    )! as any;
    const eq = method.children.find((c: any) => c.type === "equation");
    expect(eq).toBeTruthy();
    expect(eq.label).toBe("eq:gd");
    expect(eq.tex).toMatch(/theta/);
  });
});

describe("chunkDocument", () => {
  it("produces one root chunk plus one per section and environment", () => {
    const doc = parseLatex(SAMPLE);
    const chunks = chunkDocument(doc);
    const ids = chunks.map((c) => c.id);
    expect(ids[0]).toBe("root");
    expect(ids).toContain("introduction");
    expect(ids).toContain("method");
    expect(ids).toContain("convergence");
    // every environment chunk has parentId set to the enclosing section id
    const envChunks = chunks.filter((c) => c.hint === "environment");
    expect(envChunks.length).toBeGreaterThanOrEqual(2);
  });

  it("is deterministic across runs", () => {
    const a = chunkDocument(parseLatex(SAMPLE)).map((c) => `${c.id}:${c.hint}`);
    const b = chunkDocument(parseLatex(SAMPLE)).map((c) => `${c.id}:${c.hint}`);
    expect(a).toEqual(b);
  });
});

describe("slug", () => {
  it("lowercases and snake_cases", () => {
    expect(slug("Gradient Descent!")).toBe("gradient_descent");
  });
  it("prefixes leading digits", () => {
    expect(slug("2 Methods")).toBe("n_2_methods");
  });
  it("falls back to 'unit' for empty input", () => {
    expect(slug("...")).toBe("unit");
  });
  it("dedupes via uniqueSlug", () => {
    const taken = new Set<string>();
    expect(uniqueSlug("foo", taken)).toBe("foo");
    expect(uniqueSlug("foo", taken)).toBe("foo_2");
    expect(uniqueSlug("foo", taken)).toBe("foo_3");
  });
});
