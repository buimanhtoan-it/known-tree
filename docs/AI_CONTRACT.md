# AI Orchestrator Contract

This document is what an LLM orchestrator (Claude in Cursor / Claude Code,
etc.) reads at the start of a known-tree session. It is intentionally
short, deterministic, and free of prose.

## Goal

Given a LaTeX paper, build a **knowledge tree** of Atomic Knowledge Units
(AKU). Each unit is a folder under `units/` with `node.md`, `meta.json`,
optional `equations.tex`. The tree must pass `verify_all`.

## Tools

You may only call these 6 tools. Anything else is out of contract.

| Tool          | Purpose                                              |
| ------------- | ---------------------------------------------------- |
| `get_ast`     | Pull AST chunks (whole paper, or one section).       |
| `list_units`  | List units already on disk.                          |
| `propose_unit`| Dry-run validate a unit draft (no write).            |
| `write_unit`  | Persist a unit; runs incremental verify after write. |
| `verify_all`  | Re-run full verifier; lists rule violations.         |
| `finish`      | Final verify + write `tree.json`. Must end with this.|

## Loop

```
1. ast    = get_ast()
2. units  = list_units()           (initially empty)
3. for chunk in ast.chunks:
       draft = build_unit(chunk, units)
       res   = propose_unit(draft)
       while not res.ok:
           draft = repair(draft, res.errors)
           res   = propose_unit(draft)
       write_unit(draft)
4. final = verify_all()
   while not final.ok:
       repair_units(final.errors)
       final = verify_all()
5. finish()
```

## Unit shape (UnitDraft)

```jsonc
{
  "id": "snake_case_only",
  "type": "definition|theorem|lemma|proof|assumption|method|experiment|result|observation",
  "parent": "id of parent unit, or null for root",
  "children": [],            // computed; can be left empty, parent rewrites it
  "requires": ["id1", "id2"],
  "defines_symbols": ["theta", "eta"],
  "explains_parent": "<= 240 chars; why this unit justifies the parent",
  "source_span": { "file": "paper.tex", "start": 0, "end": 0 },
  "hash": "sha256(model + prompt + ast_chunk)",
  "body_markdown": "<= 300 words",
  "equations_tex": "optional single main equation",
  "cites": [{"key": "vaswani2017", "external": true}]
}
```

## Mandatory rules (verifier)

1. **R1**: every id in `requires` and the `parent` must exist.
2. **R2**: graph of `parent ∪ requires` must be acyclic.
3. **R3**: every symbol used in `equations.tex` must be defined in this
   unit's `defines_symbols` or in some ancestor's `defines_symbols`.
4. **R4**: folder slug == id; parent folder name == parent id.
5. **R5**: non-root `explains_parent` non-empty; `type` allowed under
   parent's `type` (see `ALLOWED_CHILD_TYPES` table in core/schema.ts).
6. **R6**: every internal citation (`external: false`) resolves to an id.
7. **R7**: exactly one root (`parent: null`).

## Atomicity

A unit is atomic iff:
- exactly one `type`
- at most one main equation
- at most 300 words `body_markdown`
- at least one `requires` OR it is the root
- `explains_parent` is one sentence (<= 240 chars)

## Anti-patterns

- Do not invent ids that do not appear in `requires` of a written child.
- Do not split an equation across multiple units.
- Do not write a unit whose only purpose is to group children; if it has
  no claim of its own, fold it into the parent.
- Do not paraphrase the original text; the body must add insight or
  reformulate symbolically.
