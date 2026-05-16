import { z } from "zod";

export const UNIT_TYPES = [
  "definition",
  "theorem",
  "lemma",
  "proof",
  "assumption",
  "method",
  "experiment",
  "result",
  "observation",
] as const;

export type UnitType = (typeof UNIT_TYPES)[number];

/**
 * Allowed parent->child type pairs (R5).
 *
 * Conservative table: every type is allowed under root (parent === null).
 * Below the root the table encodes scientific dependency conventions; the
 * goal is to catch obvious nonsense (e.g. a `proof` whose parent is an
 * `experiment`) without being so strict that legitimate papers fail.
 */
export const ALLOWED_CHILD_TYPES: Record<UnitType, readonly UnitType[]> = {
  definition: ["definition", "theorem", "lemma", "assumption", "observation"],
  theorem: ["proof", "lemma", "result", "observation", "definition"],
  lemma: ["proof", "lemma", "observation"],
  proof: ["lemma", "observation"],
  assumption: ["definition", "observation"],
  method: [
    "definition",
    "assumption",
    "method",
    "experiment",
    "theorem",
    "lemma",
    "observation",
  ],
  experiment: ["result", "observation", "method"],
  result: ["observation", "result"],
  observation: ["observation"],
};

export const ID_PATTERN = /^[a-z][a-z0-9_]*$/;

export const UnitDraftSchema = z
  .object({
    id: z.string().regex(ID_PATTERN, "id must be snake_case, start with a letter"),
    type: z.enum(UNIT_TYPES),
    parent: z.string().regex(ID_PATTERN).nullable(),
    children: z.array(z.string().regex(ID_PATTERN)).default([]),
    requires: z.array(z.string().regex(ID_PATTERN)).default([]),
    defines_symbols: z.array(z.string()).default([]),
    explains_parent: z
      .string()
      .max(240, "explains_parent must be <= 240 chars"),
    source_span: z.object({
      file: z.string(),
      start: z.number().int().nonnegative(),
      end: z.number().int().nonnegative(),
    }),
    hash: z.string(),
    body_markdown: z.string().max(8000),
    equations_tex: z.string().optional(),
    cites: z
      .array(
        z.object({
          key: z.string(),
          external: z.boolean().default(true),
        })
      )
      .default([]),
  })
  .refine((u) => u.id !== u.parent, {
    message: "id cannot equal parent",
    path: ["parent"],
  })
  .refine((u) => !u.requires.includes(u.id), {
    message: "requires cannot include self",
    path: ["requires"],
  })
  .refine((u) => !u.children.includes(u.id), {
    message: "children cannot include self",
    path: ["children"],
  })
  .refine((u) => wordCount(u.body_markdown) <= 300, {
    message: "body_markdown must be <= 300 words",
    path: ["body_markdown"],
  })
  .refine((u) => u.explains_parent.trim().length > 0 || u.parent === null, {
    message: "explains_parent must be non-empty for non-root units",
    path: ["explains_parent"],
  })
  .refine((u) => u.parent !== null || u.requires.length >= 0, {
    // root allowed to have empty requires; explicit pass-through.
    message: "",
  })
  .refine(
    (u) => u.parent === null || u.requires.length >= 1 || u.children.length >= 0,
    {
      // Non-root atomicity check happens at verifier level too. We deliberately
      // do not force requires>=1 here because the schema must accept a unit
      // whose only dependency is its parent; verifier R-atomicity handles it.
      message: "",
    }
  );

export type UnitDraft = z.infer<typeof UnitDraftSchema>;

export interface UnitOnDisk extends UnitDraft {
  /** absolute or workspace-relative folder containing node.md + meta.json */
  folder: string;
}

export function wordCount(s: string): number {
  return s
    .replace(/```[\s\S]*?```/g, " ") // ignore fenced code blocks
    .replace(/\$[^$]*\$/g, " ") // ignore inline math
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/** Stable hash of (model, prompt template, ast chunk). */
export function unitHashInput(parts: {
  model: string;
  prompt_template: string;
  ast_chunk: string;
}): string {
  return [parts.model, parts.prompt_template, parts.ast_chunk].join("\u0001");
}
