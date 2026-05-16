# Changelog

All notable changes to known-tree are documented here. Format loosely
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the
project uses semantic versioning.

## [0.1.1] - 2026-05-16

### Changed

- **Viewer**: KaTeX (jsDelivr) + auto-render so `body_markdown` can use LaTeX
  `\(...\)`, `\[...\]`, and `$$...$$` with proper math typesetting; legacy `.math`
  blocks from `$$` are rendered when possible.

### Docs

- README and `docs/CURSOR_MCP.md`: copy-paste MCP prompts (EN/Vi), GitHub raw URL
  for [`docs/AI_CONTRACT.md`](docs/AI_CONTRACT.md) when the workspace has no repo
  clone (e.g. global `kt` only).
- **Research-grade prompts**: the EN/Vi sample prompts now explicitly drive deep
  decomposition (per-type unit roles, symbol propagation for R3, requires/cites
  hygiene, coverage gate over every equation / def / theorem / proof / algorithm
  / dataset / ablation, KaTeX-friendly math delimiters). Short prompts were
  producing shallow trees; the new ones target a 4–7 level tree with >= 20 leaves
  for a typical paper.

## [0.1.0] - 2026-05-16

First release-candidate. Single-install, no VSCode extension required.

### Added

- `@known-tree/core`: zod-based schemas, LaTeX parser + chunker, writer,
  cache, and the mechanical verifier (R1..R7). Ships a deterministic
  `RuleBasedExtractor` so the full pipeline runs in CI without an LLM.
- `@known-tree/mcp-server`: stdio JSON-RPC server (MCP-compatible)
  exposing 6 tools: `get_ast`, `list_units`, `propose_unit`,
  `write_unit`, `verify_all`, `finish`. Drop-in for Cursor / Claude
  Code.
- `@known-tree/viewer`: self-contained HTTP viewer with three views
  (tree, layered graph, verify report). Zero external CDN deps; uses a
  tiny built-in markdown renderer. Polls every 5 s so an LLM writing
  units via MCP shows up live.
- `@known-tree/cli`: `kt` binary with subcommands `parse`, `compile`,
  `verify`, `view`, `mcp`, `help`.
- Golden fixture: `fixtures/golden/attention/paper.tex` (Attention is
  All You Need, excerpt). End-to-end test compiles the paper to 14
  atomic units in <5 s and passes all 7 verification rules.
- 65 tests across 4 packages (schema, parser, chunker, verifier,
  writer, cache, MCP tools, JSON-RPC stdio framing, CLI args, golden
  integration, property test [shuffle sections -> identical tree],
  round-trip [node.md <-> meta.json], MCP orchestrator loop, HTTP
  viewer endpoints, viewer security).
- Docs: AI orchestrator contract (`docs/AI_CONTRACT.md`), Cursor MCP
  setup (`docs/CURSOR_MCP.md`), architecture overview
  (`docs/ARCHITECTURE.md`).

### Acceptance (v0.1)

- Compile golden paper < 5 minutes (actual: < 5 seconds).
- Verifier passes (R1..R7), 0 cycle, 0 dangling reference.
- Theorem-like recall >= 80% on the golden paper (actual: 4/4 = 100%).
- Property test: shuffling top-level sections preserves
  `(id, parent, type)` multiset.
- Cache hit ratio = 100% on a second run with identical inputs.
- HTTP viewer serves UI + API endpoints under 1 s on first request.

### Known limitations

See `docs/ARCHITECTURE.md` "Out of scope" and README "Roadmap".
Highlights: no LaTeXML adapter (custom macros need expansion outside
this version), no LLM-as-judge semantic validation, no cross-paper
merging, no equation rendering in the viewer (math shown as monospace).
