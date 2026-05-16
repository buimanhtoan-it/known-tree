# known-tree architecture (v0.1)

## Layers

```
+----------------------+   +----------------------+   +-----------------+
| @known-tree/cli      |   | LLM orchestrator     |   | Browser         |
|  kt compile/view/... |   |  (Claude in Cursor)  |   |  tree/graph     |
+----------+-----------+   +----------+-----------+   +--------+--------+
           |                          | MCP (stdio JSON-RPC)    | HTTP
           v                          v                         v
+----------------------+   +-----------------------+   +-----------------+
| spawns               |   | @known-tree/mcp-server|   | @known-tree/    |
| sub-commands         |   |  Session, 6 tools,    |   |   viewer        |
|                      |   |  JSON-RPC, cache      |   |  HTTP + UI      |
+----------+-----------+   +----------+------------+   +--------+--------+
           |                          |                         |
           +---------------+----------+-----------+-------------+
                           v          v           v
                  +------------------------------------------------+
                  | @known-tree/core                               |
                  |  schema | parser | chunker | extractor        |
                  |  writer | verifier | hash | cache              |
                  +------------------------------------------------+
```

## Data flow

```
paper.tex
   |
   v
parseLatex(src)            -> DocumentNode (typed AST)
   |
   v
chunkDocument(doc)         -> Chunk[] (one per section + theorem env)
   |
   v
Extractor (LLM or rule-based)
   |
   v
UnitDraft[]                -> writeUnit -> units/<chain>/{node.md, meta.json, equations.tex}
   |
   v
readAllUnits + verifyAll   -> R1..R7
   |
   v
buildTree                  -> tree.json
```

## Why a deterministic rule-based extractor in v0.1?

We need the pipeline to run in CI without an API key and to give us a
measurable baseline. The rule-based extractor:

- runs in <1s on the golden paper
- produces 14 atomic units that pass all 7 verification rules
- gives the LLM extractor a target to beat

The MCP loop with Claude is the v0.1 "production" path; the rule-based
extractor is the regression safety net. Both share `writeUnit` and
`verifyAll`, so a unit written by Claude is indistinguishable from a unit
written by the baseline.

## Verifier rule responsibilities

| Rule | What it catches                                            |
| ---- | ---------------------------------------------------------- |
| R1   | dangling references / missing parents                      |
| R2   | logical cycles in parent + requires graph                  |
| R3   | symbols referenced but never defined in self or ancestor   |
| R4   | folder name mismatch with id (catches manual edits)        |
| R5   | type taxonomy violations (e.g. proof under experiment)     |
| R6   | broken internal citations                                  |
| R7   | zero or multiple roots                                     |

Each rule has its own pass with isolated unit tests.

## Viewer architecture

The HTTP viewer is part of this package, not a separate VSCode
extension. That keeps install to a single `npm install`.

- `@known-tree/viewer` boots a `node:http` server (no Express,
  no Fastify, no CDN deps).
- The single-page UI lives under `packages/viewer/ui/` (HTML + CSS +
  vanilla JS) and is copied to `dist/ui/` at build time so it ships
  inside the published tarball.
- API endpoints (`/api/units`, `/api/tree`, `/api/graph`,
  `/api/verify`, `/api/units/:id`) re-read disk on every request, so a
  running MCP orchestrator's writes appear within one polling cycle
  (5 s) without restart.

## Out of scope (v0.2+)

- LaTeXML adapter (replace built-in parser for macro-heavy papers)
- LLM-as-judge semantic validation
- Cross-paper unit merging / dedup
- MSCT (Minimum Semantic Compression Tree) optimizer
- KaTeX/MathJax math rendering in the viewer
