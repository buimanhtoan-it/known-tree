# known-tree

[![npm: @known-tree/cli](https://img.shields.io/npm/v/@known-tree/cli.svg?label=%40known-tree%2Fcli)](https://www.npmjs.com/package/@known-tree/cli)
[![npm: @known-tree/core](https://img.shields.io/npm/v/@known-tree/core.svg?label=%40known-tree%2Fcore)](https://www.npmjs.com/package/@known-tree/core)
[![npm: @known-tree/mcp-server](https://img.shields.io/npm/v/@known-tree/mcp-server.svg?label=mcp-server)](https://www.npmjs.com/package/@known-tree/mcp-server)
[![npm: @known-tree/viewer](https://img.shields.io/npm/v/@known-tree/viewer.svg?label=viewer)](https://www.npmjs.com/package/@known-tree/viewer)

Source: [github.com/buimanhtoan-it/known-tree](https://github.com/buimanhtoan-it/known-tree)

LaTeX → atomic knowledge tree compiler. A CLI, an MCP server, and a built-in
HTTP viewer in a single package. No VSCode extension required.

Each scientific paper becomes a folder of atomic Markdown units with a
machine-verifiable structure. An LLM (Claude in Cursor / Claude Code, etc.)
drives the extraction loop deterministically via the MCP tools. The viewer
gives you a tree, a layered DAG, and a live verification report — all
without leaving your browser.

```
paper.tex
  -> AST (parser + chunker)
  -> Claude orchestrator (via 6 MCP tools)         <-- optional, deterministic loop
     OR RuleBasedExtractor (no LLM, deterministic) <-- baseline used in CI
  -> units/<id>/{node.md, meta.json, equations.tex}
  -> mechanical verifier (R1..R7)
  -> tree.json
  -> http://127.0.0.1:4173  (tree / graph / verify views)
```

## Install from npm (published packages)

CLI (recommended for end users):

```bash
npm install -g @known-tree/cli
kt help
```

Other packages (library / MCP / viewer used as dependencies or standalone):

| Package | Registry |
| ------- | -------- |
| `@known-tree/cli` | [npmjs.com/package/@known-tree/cli](https://www.npmjs.com/package/@known-tree/cli) |
| `@known-tree/core` | [npmjs.com/package/@known-tree/core](https://www.npmjs.com/package/@known-tree/core) |
| `@known-tree/mcp-server` | [npmjs.com/package/@known-tree/mcp-server](https://www.npmjs.com/package/@known-tree/mcp-server) |
| `@known-tree/viewer` | [npmjs.com/package/@known-tree/viewer](https://www.npmjs.com/package/@known-tree/viewer) |

`repository`, `homepage`, and `bugs` in each `package.json` already point at this GitHub repo so npm shows **Repository** / **Homepage** links back to GitHub automatically.

## Install from source (clone)

One repo, one install, four packages.

```bash
git clone https://github.com/buimanhtoan-it/known-tree.git
cd known-tree
npm install        # also runs `npm run build` via the prepare script
```

After install you can either invoke the CLI directly:

```bash
node packages/cli/dist/bin.js help
```

…or link it globally to get `kt`:

```bash
npm link           # exposes `kt` on your PATH
kt help
```

Requires Node.js >= 20.

## Quick start (no LLM)

```bash
npm run demo        # compiles fixtures/golden/attention/paper.tex -> build/attention/units
npm run verify:demo # mechanical verifier, exit 0 on success
npm run view:demo   # opens the HTTP viewer in your browser
```

The viewer starts at <http://127.0.0.1:4173/> by default and shows:

- **Tree** — collapsible left pane; click a node to render its
  `node.md` (with `requires` / `defines_symbols` / `cites` metadata).
- **Graph** — layered DAG with parent edges (solid) and `requires`
  edges (dashed). Click a node to jump to its detail.
- **Verify** — live report; rule violations are listed with the unit
  id and message. The page polls every 5 s so writes from an MCP
  orchestrator show up automatically.

## Quick start (with Claude as orchestrator)

```bash
# 1. point the MCP server at the paper and the output dir
echo '{
  "mcpServers": {
    "known-tree": {
      "command": "node",
      "args": ["./packages/mcp-server/dist/bin.js"],
      "env": {
        "KT_PAPER": "fixtures/golden/attention/paper.tex",
        "KT_UNITS": "build/attention/units",
        "KT_CACHE": "build/attention/.cache",
        "KT_MODEL": "claude-3.5-sonnet"
      }
    }
  }
}' > .cursor/mcp.json

# 2. start the viewer in another terminal
kt view build/attention/units --open

# 3. in Cursor, paste docs/AI_CONTRACT.md and tell Claude:
#    "Build the knowledge tree for $KT_PAPER. Follow the contract.
#     Stop only when finish() returns ok=true."
```

See [`docs/CURSOR_MCP.md`](docs/CURSOR_MCP.md) for the full setup and
[`docs/AI_CONTRACT.md`](docs/AI_CONTRACT.md) for the protocol Claude
follows.

## CLI

```text
kt parse   <paper.tex> [-o <out.json>]
kt compile <paper.tex> [--out <dir>] [--clean]
kt verify  <units-dir>
kt view    <units-dir> [--port 4173] [--host 127.0.0.1] [--open]
kt mcp     [--paper p] [--units u] [--cache c] [--model m]
kt help
```

## Packages

| Package | Purpose |
| --- | --- |
| `@known-tree/core` | Schemas (zod), parser, chunker, writer, cache, verifier, deterministic baseline extractor |
| `@known-tree/mcp-server` | JSON-RPC stdio MCP server exposing 6 tools to an LLM orchestrator |
| `@known-tree/viewer` | Self-contained HTTP server + single-page UI (tree / graph / verify) |
| `@known-tree/cli` | The `kt` binary, ties the other three together |

## Verifier rules

| Rule | Catches |
| --- | --- |
| R1 | dangling `requires` or `parent` references |
| R2 | cycles in `parent ∪ requires` |
| R3 | symbols used in `equations.tex` not defined in self or ancestor |
| R4 | folder slug ≠ id, parent folder ≠ parent id |
| R5 | empty `explains_parent` or disallowed parent→child type |
| R6 | broken internal citations |
| R7 | not exactly one root |

## Atomic Knowledge Unit (operational definition)

- exactly one `type ∈ {definition, theorem, lemma, proof, assumption, method, experiment, result, observation}`
- at most one main equation
- `body_markdown` ≤ 300 words
- ≥ 1 `requires` or is the root
- `explains_parent` is one sentence, ≤ 240 chars

## Tests

```bash
npm test
```

65 tests across 4 packages: schema/parser/chunker/verifier/writer/cache,
MCP tool contracts + JSON-RPC framing, CLI args + golden compile +
property + round-trip + MCP orchestrator loop, viewer API + HTTP
endpoints + path-traversal safety.

## Acceptance (v0.1)

- `npm test` — 65 green
- `npm run demo` — compiles golden paper in < 5 s (target: < 5 min)
- `npm run verify:demo` — exit 0 (R1..R7 clean)
- Theorem-like recall on golden paper: 4/4 = 100% (target ≥ 80%)
- Cache hit ratio on a repeat run: 100%
- Viewer renders tree + graph + verify report under 1 s on first load

## Roadmap (v0.2+)

- LaTeXML adapter (custom-macro-heavy papers)
- LLM-as-judge semantic validation
- Cross-paper unit merging / dedup
- MSCT (Minimum Semantic Compression Tree) optimizer
- KaTeX-based math rendering in the viewer
- Live `kt watch` mode (recompile on .tex edits)

## License

MIT. See [LICENSE](LICENSE).
