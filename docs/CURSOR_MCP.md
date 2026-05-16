# Run known-tree as an MCP server in Cursor / Claude Code

The MCP server lets Claude inside Cursor (or Claude Code) drive the
extraction loop directly, without API keys. The HTTP viewer (built into
the same repo) shows progress live while Claude writes units.

No VSCode extension is required.

## 1. Build once

```bash
npm install        # auto-builds via the `prepare` script
```

## 2. Cursor / Claude Code MCP config

Edit `~/.cursor/mcp.json` (or `.cursor/mcp.json` in this workspace — an
example is already committed) and add:

```json
{
  "mcpServers": {
    "known-tree": {
      "command": "node",
      "args": [
        "D:/PROGRAMING-EXTENSIONS/known-tree/packages/mcp-server/dist/bin.js"
      ],
      "env": {
        "KT_PAPER": "D:/PROGRAMING-EXTENSIONS/known-tree/fixtures/golden/attention/paper.tex",
        "KT_UNITS": "D:/PROGRAMING-EXTENSIONS/known-tree/build/attention/units",
        "KT_CACHE": "D:/PROGRAMING-EXTENSIONS/known-tree/build/attention/.cache",
        "KT_MODEL": "claude-opus-4-7"
      }
    }
  }
}
```

Use forward slashes on Windows. Adjust paths for macOS / Linux.

## 3. Start the viewer (separate terminal)

```bash
kt view <KT_UNITS> --open      # opens browser
# e.g.
kt view build/attention/units --open --port 4173
```

The viewer polls every 5 s, so as Claude writes units the tree, the
graph, and the verify report update without a manual refresh.

## 4. Use it

In a Cursor chat with the `known-tree` MCP server attached, give Claude the
contract (paste [docs/AI_CONTRACT.md](AI_CONTRACT.md), or point it at the
canonical copy:
https://raw.githubusercontent.com/buimanhtoan-it/known-tree/main/docs/AI_CONTRACT.md)
and tell it:

> Build the knowledge tree for the paper at $KT_PAPER. Follow the contract.
> Use only the 6 MCP tools. Stop only when `finish` returns ok=true.

Claude will:

1. `get_ast()` to gather chunked context
2. for each chunk: `propose_unit(draft)` → repair → `write_unit(draft)`
3. `verify_all()` and fix any rule violations
4. `finish()` → emits `tree.json` to `$KT_UNITS/tree.json`

The viewer's verify pane turns green when the loop is done.

### Sample prompts (copy-paste)

**English**

```text
Fetch and follow https://raw.githubusercontent.com/buimanhtoan-it/known-tree/main/docs/AI_CONTRACT.md (same contract as docs/AI_CONTRACT.md in the repo): schemas, R1..R7, unit loop.
Env KT_PAPER / KT_UNITS / KT_CACHE is already set by the MCP server.
Build the full unit tree for KT_PAPER using only: get_ast, list_units,
propose_unit, write_unit, verify_all, finish. Run verify_all until ok, then finish
only when the verifier passes. If a unit fails propose_unit, repair the draft and retry.
```

**Tiếng Việt**

```text
Đọc contract tại https://raw.githubusercontent.com/buimanhtoan-it/known-tree/main/docs/AI_CONTRACT.md và làm đúng vòng lặp trong đó. Đầu ra ghi vào KT_UNITS.
Chỉ gọi 6 tool: get_ast, list_units, propose_unit, write_unit, verify_all, finish.
Sửa unit khi verify_all báo lỗi; chỉ finish khi verify_all ok=true.
```

### Math in unit bodies (viewer)

In `body_markdown`, inline formulas should use LaTeX `\\( ... \\)` or display
`\\[ ... \\]` (or `$$ ... $$` blocks). Single `$...$` is not typeset as math in
the viewer—it is shown as monospace code by the markdown preprocessor.

## 5. CLI alternative (no LLM, deterministic baseline)

If you just want a deterministic baseline tree (no API key, no agent),
the bundled `RuleBasedExtractor` runs offline:

```bash
kt compile fixtures/golden/attention/paper.tex --out build/attention/units --clean
kt verify  build/attention/units
kt view    build/attention/units --open
```

This is what CI runs and is the baseline the LLM-driven path must
match or beat.

## 6. Switch to a different paper

Update `KT_PAPER` / `KT_UNITS` / `KT_CACHE` in the env block, restart
the MCP server (Cursor reconnects automatically), restart the viewer
pointed at the new `KT_UNITS`, and rerun.
