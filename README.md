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
        "KT_MODEL": "claude-opus-4-7"
      }
    }
  }
}' > .cursor/mcp.json

# 2. start the viewer in another terminal
kt view build/attention/units --open

# 3. in Cursor: open/fetch the contract (repo file docs/AI_CONTRACT.md or
#    GitHub raw link below), then paste a sample prompt under "Sample prompts".
```

See [`docs/CURSOR_MCP.md`](docs/CURSOR_MCP.md) for the full setup and
[`docs/AI_CONTRACT.md`](docs/AI_CONTRACT.md) for the protocol Claude
follows (same text on GitHub:
https://github.com/buimanhtoan-it/known-tree/blob/main/docs/AI_CONTRACT.md).

### Sample prompts (use the MCP effectively)

These prompts are tuned for a **research-grade tree**: deep, exhaustive, and useful for understanding the paper's mechanism — not a one-line summary. They push the model toward many small units, faithful equations, and explicit symbol dependencies (so the verifier's R3 graph is real).

If the workspace is not this repo (e.g. you only installed `kt` globally), the model cannot read `./docs/AI_CONTRACT.md` locally — point it at the canonical raw URL embedded below, or paste [`docs/AI_CONTRACT.md`](docs/AI_CONTRACT.md) into the chat yourself.

The model must only use the six MCP tools from known-tree: `get_ast`, `list_units`, `propose_unit`, `write_unit`, `verify_all`, and `finish`.

**English — research-grade extraction (recommended)**

```text
You are connected to the "known-tree" MCP server. Env vars set by the server: KT_PAPER (input .tex), KT_UNITS (output dir), KT_CACHE.

Goal: build a research-grade atomic knowledge tree of the paper at KT_PAPER. The tree must be detailed enough for a graduate student to (a) reconstruct every equation, (b) trace every symbol back to its definition, and (c) reproduce the method and experiments. Shallow summaries are a failure.

[0] Bind the contract
- Fetch https://raw.githubusercontent.com/buimanhtoan-it/known-tree/main/docs/AI_CONTRACT.md and obey it exactly: UnitDraft schema, R1..R7, atomicity, anti-patterns. If you cannot fetch the URL, ask the user to paste docs/AI_CONTRACT.md and stop.

[1] Survey before writing
- Call get_ast() once with no args. Read every chunk. Build an outline of: title and authors; every section/subsection; every numbered equation; every Definition / Lemma / Theorem / Corollary / Proof / Assumption / Remark; every algorithm or pseudocode block; every dataset, training setup, ablation, and table/figure that carries a claim.
- Nothing in the AST should be unaccounted for. If a chunk is too coarse, re-call get_ast({ section_id }) to refine.

[2] Plan the decomposition (atomic units)
Use the schema's type vocabulary deliberately:
- definition: one named concept / notation / operator per unit.
- assumption: a stated condition (data, model, regularity, optimization regime).
- theorem / lemma: a single formal claim. Its proof must be a separate child unit of type proof.
- method: an algorithm or architectural block. Decompose hierarchically (e.g. transformer → encoder → self_attention → scaled_dot_product → softmax_normalization).
- experiment: one setup = dataset + protocol + metric.
- result: a single empirical outcome (one ablation, one table row, one curve).
- observation: a non-formal but useful claim (intuition, design rationale, limitation, qualitative finding).
Prefer many small units over a few big ones. A unit that only groups children with no claim of its own is an anti-pattern — drop it and re-parent.

[3] Fill each unit with research-grade content
- body_markdown (<= 300 words): (a) state the claim in your own words, (b) introduce every symbol the unit owns, (c) explain WHY this unit is needed by its parent/requires, (d) record assumptions or boundary conditions, (e) when a derivation is non-obvious, sketch it in 1–3 lines. Never paraphrase the original prose verbatim — add insight or symbolic reformulation.
- equations_tex: at most ONE main equation, the one the unit is "about". Never split a single equation across units; never stuff several equations into one unit. Put auxiliary equations into child units of type definition or lemma.
- defines_symbols: every NEW symbol introduced by this unit, including indexed forms (e.g. ["q_i","k_i","v_i","d_k"]). R3 only lets descendants/dependents use symbols defined here or in an ancestor — be precise or dependents will fail verification.
- requires: every other written unit whose definitions or claims are actually used. Definitions a unit depends on must already exist (R1). Keep parent + requires acyclic (R2).
- cites: external bib keys ({ key, external: true }) and internal cross-references to other unit ids ({ key, external: false }) so R6 stays clean.
- explains_parent (<= 240 chars): one sentence answering "why does the parent need this child?".
- Math in body_markdown: use LaTeX delimiters \( … \), \[ … \], or $$ … $$ — the viewer renders these with KaTeX. A single $ … $ becomes monospace code, not math.

[4] Write loop (per chunk and per atomic claim)
- draft = build the unit per [3]
- res = propose_unit(draft) → if not ok, fix using the error messages and call propose_unit again. NEVER call write_unit until propose_unit returns ok.
- write_unit(draft). The server runs an incremental verify; treat any rule failure as a blocker before the next write.
- Use list_units() whenever you need to confirm what is already on disk before deciding requires/cites.

[5] Coverage gate before finish
Re-walk the AST and confirm every one of the following has a unit:
- every numbered equation
- every Definition / Lemma / Theorem / Corollary / Proof / Assumption / Remark
- every algorithm / pseudocode / training procedure
- every dataset, every metric, every experimental setup
- every ablation row, every reported result, every notable observation
A real paper typically produces a tree 4–7 levels deep with 20+ leaves. If a section has fewer than one unit per substantive paragraph, you under-decomposed — split and rewrite.

[6] Verify and finish
- Call verify_all(). For every R1..R7 violation, fix the offending unit with write_unit (same id overwrites) and re-run verify_all.
- Only when verify_all returns ok=true, call finish(); this emits tree.json under KT_UNITS.

Hard constraints (do not break):
- Use only the 6 MCP tools — no shell, no file system writes outside write_unit.
- ids are snake_case ASCII.
- explains_parent <= 240 chars; body_markdown <= 300 words; one main equation per unit.
- Parent/child types must respect ALLOWED_CHILD_TYPES in the schema.
- Exactly one root (parent: null).
```

**Tiếng Việt — phiên bản nghiên cứu sâu**

```text
Bạn đang kết nối tới MCP server "known-tree". Server đã set sẵn các biến môi trường: KT_PAPER (file .tex đầu vào), KT_UNITS (thư mục output), KT_CACHE.

Mục tiêu: xây cây tri thức nguyên tử mức nghiên cứu cho bài tại KT_PAPER. Cây phải đủ chi tiết để một học viên cao học có thể (a) tái tạo mọi công thức, (b) truy nguyên mọi ký hiệu về nơi định nghĩa, và (c) tái lập phương pháp + thí nghiệm. Tóm tắt nông là KHÔNG đạt.

[0] Đọc contract
- Tải https://raw.githubusercontent.com/buimanhtoan-it/known-tree/main/docs/AI_CONTRACT.md và tuân thủ tuyệt đối: UnitDraft schema, R1..R7, tính nguyên tử, anti-patterns. Nếu không tải được, dừng lại và yêu cầu user dán docs/AI_CONTRACT.md vào chat.

[1] Khảo sát trước khi viết
- Gọi get_ast() một lần không tham số. Đọc mọi chunk. Lập outline: tiêu đề + tác giả; mọi section/subsection; mọi công thức được đánh số; mọi block Definition / Lemma / Theorem / Corollary / Proof / Assumption / Remark; mọi algorithm / pseudocode; mọi dataset, training setup, ablation, bảng/hình có claim.
- Không được bỏ sót chunk nào. Khi chunk còn thô, gọi lại get_ast({ section_id }) để chia nhỏ.

[2] Lập kế hoạch decompose (đơn vị nguyên tử)
Dùng từ vựng type của schema có chủ đích:
- definition: một khái niệm / ký hiệu / toán tử có tên — mỗi unit một thứ.
- assumption: một điều kiện được giả định (dữ liệu, mô hình, tính trơn, chế độ tối ưu hoá…).
- theorem / lemma: một mệnh đề hình thức. Chứng minh phải là unit con type proof.
- method: một thuật toán hoặc khối kiến trúc. Decompose theo cấp (vd. transformer → encoder → self_attention → scaled_dot_product → softmax_normalization).
- experiment: một setup = dataset + protocol + metric.
- result: một kết quả thực nghiệm (một dòng bảng, một curve, một ablation).
- observation: claim phi-hình thức nhưng hữu ích (trực giác, lý do thiết kế, giới hạn, quan sát định tính).
Chọn NHIỀU unit NHỎ thay vì ít unit lớn. Unit chỉ để gom con mà không có claim riêng là anti-pattern — bỏ và gắn con vào ông.

[3] Lấp nội dung từng unit ở mức nghiên cứu
- body_markdown (<= 300 từ): (a) phát biểu claim bằng ngôn ngữ của bạn, (b) giới thiệu mọi ký hiệu unit này sở hữu, (c) giải thích VÌ SAO parent/requires cần đến unit, (d) ghi rõ giả định / điều kiện biên, (e) khi suy diễn không hiển nhiên, phác 1–3 dòng. Tuyệt đối không sao chép nguyên văn paper — phải thêm insight hoặc reformulate bằng ký hiệu.
- equations_tex: tối đa MỘT công thức chính của unit. Không xé một công thức ra nhiều unit; không nhồi nhiều công thức vào một unit. Công thức phụ → tách thành unit con dạng definition/lemma.
- defines_symbols: liệt kê mọi ký hiệu MỚI unit này tạo ra, bao gồm dạng có chỉ số (ví dụ ["q_i","k_i","v_i","d_k"]). R3 chỉ cho phép unit con/dependents dùng ký hiệu đã định nghĩa ở đây hoặc ở tổ tiên — sai sẽ làm verify fail.
- requires: mọi unit khác mà unit này thực sự dùng định nghĩa hoặc claim. Mọi id trong requires phải đã được write_unit (R1). parent ∪ requires phải acyclic (R2).
- cites: { key, external: true } cho bib ngoài, { key, external: false } cho liên kết tới unit khác trong cùng cây (giữ R6 sạch).
- explains_parent (<= 240 ký tự): một câu trả lời "tại sao parent cần đứa con này?".
- Công thức trong body_markdown: dùng \( … \), \[ … \] hoặc $$ … $$ (viewer dựng KaTeX). $ … $ một lần sẽ ra monospace code, KHÔNG phải math.

[4] Vòng lặp viết unit (từng chunk, từng claim nguyên tử)
- draft = soạn unit theo [3]
- res = propose_unit(draft) → nếu không ok, sửa theo error message rồi propose_unit lại. KHÔNG gọi write_unit khi propose_unit còn lỗi.
- write_unit(draft). Server chạy verify tăng tiến; lỗi rule là blocker trước khi viết unit kế.
- Gọi list_units() khi cần đối chiếu trạng thái đĩa trước khi quyết định requires/cites.

[5] Coverage gate trước khi finish
Duyệt lại AST và bảo đảm các thứ sau đều có unit:
- mọi công thức đánh số
- mọi Definition / Lemma / Theorem / Corollary / Proof / Assumption / Remark
- mọi algorithm / pseudocode / training procedure
- mọi dataset, mọi metric, mọi setup thí nghiệm
- mọi dòng ablation, mọi kết quả báo cáo, mọi observation đáng giữ
Bài báo thực thường tạo cây sâu 4–7 mức, >= 20 lá. Section nào ít hơn 1 unit / đoạn quan trọng là decompose chưa đủ — chia tiếp và viết lại.

[6] Verify và finish
- verify_all(). Mỗi lỗi R1..R7 phải được sửa bằng write_unit (cùng id để ghi đè) rồi chạy lại verify_all.
- Chỉ gọi finish() khi verify_all trả về ok=true; finish() xuất tree.json vào KT_UNITS.

Ràng buộc bắt buộc:
- Chỉ dùng 6 tool MCP — không shell, không ghi file ngoài write_unit.
- id snake_case ASCII.
- explains_parent <= 240 ký tự; body_markdown <= 300 từ; 1 công thức chính / unit.
- Quan hệ parent/child phải hợp lệ theo bảng ALLOWED_CHILD_TYPES trong schema.
- Đúng 1 root (parent: null).
```

**Math in `body_markdown` (viewer):** the HTTP viewer typesets LaTeX with KaTeX. Use inline `\(...\)` or display `\[...\]` (or `$$...$$` blocks). Single `$…$` is **not** math — the tiny markdown preprocessor renders it as monospace `code`. Both prompts above already enforce this.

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
- ~~KaTeX-based math rendering in the viewer~~ (basic KaTeX for `\(` `\[` / `$$` in unit bodies)
- Live `kt watch` mode (recompile on .tex edits)

## License

MIT. See [LICENSE](LICENSE).
