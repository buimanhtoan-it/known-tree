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

Use the **research-grade** prompt below — short prompts produce shallow trees. The full English + Vietnamese versions live in the project README under "Sample prompts" (also reproduced below).

**English — research-grade extraction**

```text
You are connected to the "known-tree" MCP server. Env vars set by the server: KT_PAPER (input .tex), KT_UNITS (output dir), KT_CACHE.

Goal: build a research-grade atomic knowledge tree of the paper at KT_PAPER. The tree must be detailed enough for a graduate student to (a) reconstruct every equation, (b) trace every symbol back to its definition, and (c) reproduce the method and experiments. Shallow summaries are a failure.

[0] Bind the contract
- Fetch https://raw.githubusercontent.com/buimanhtoan-it/known-tree/main/docs/AI_CONTRACT.md and obey it exactly: UnitDraft schema, R1..R7, atomicity, anti-patterns. If you cannot fetch the URL, ask the user to paste docs/AI_CONTRACT.md and stop.

[1] Survey before writing
- Call get_ast() once with no args. Read every chunk. Outline: title and authors; every section/subsection; every numbered equation; every Definition / Lemma / Theorem / Corollary / Proof / Assumption / Remark; every algorithm or pseudocode block; every dataset, training setup, ablation, table/figure that carries a claim.
- Nothing in the AST should be unaccounted for. If a chunk is too coarse, re-call get_ast({ section_id }) to refine.

[2] Plan the decomposition (atomic units)
- definition: one named concept / notation / operator per unit.
- assumption: a stated condition (data, model, regularity, optimization regime).
- theorem / lemma: a single formal claim; its proof is a separate child unit of type proof.
- method: an algorithm or architectural block; decompose hierarchically (e.g. transformer → encoder → self_attention → scaled_dot_product → softmax_normalization).
- experiment: one setup = dataset + protocol + metric.
- result: one empirical outcome (one ablation, one table row, one curve).
- observation: a non-formal but useful claim (intuition, design rationale, limitation).
Prefer many small units; never write a unit that only groups children with no claim of its own.

[3] Fill each unit at research grade
- body_markdown (<= 300 words): (a) state the claim in your words, (b) introduce every symbol the unit owns, (c) explain WHY parent/requires need this unit, (d) record assumptions / boundary conditions, (e) sketch non-obvious derivations in 1–3 lines. Never paraphrase verbatim.
- equations_tex: at most ONE main equation; never split an equation across units; never stuff several into one.
- defines_symbols: every NEW symbol introduced (including indexed forms). R3 requires dependents' symbols to come from here or an ancestor.
- requires: every other unit whose definitions/claims are actually used (R1, R2 acyclic).
- cites: { key, external: true } for bib keys; { key, external: false } for internal unit ids (R6).
- explains_parent (<= 240 chars): one sentence answering "why does the parent need this child?".
- Math in body_markdown: use \( … \), \[ … \] or $$ … $$ (KaTeX). A single $ … $ becomes monospace code.

[4] Write loop
- propose_unit(draft); if not ok, repair using error messages and propose again; never write_unit until propose_unit is ok.
- write_unit(draft) — server runs incremental verify; any rule failure blocks the next write.
- list_units() whenever you need to confirm on-disk state before deciding requires/cites.

[5] Coverage gate before finish
Re-walk the AST: every numbered equation, every Def/Lemma/Theorem/Proof/Assumption/Remark, every algorithm, every dataset/metric/setup, every ablation row, every notable observation must have a unit. Typical real paper: tree 4–7 levels deep with 20+ leaves.

[6] Verify and finish
- verify_all(); fix every R1..R7 violation via write_unit (same id overwrites); re-run verify_all.
- Only when ok=true, call finish(); it emits tree.json under KT_UNITS.

Hard constraints: only the 6 MCP tools; snake_case ids; explains_parent <= 240 chars; body_markdown <= 300 words; one main equation per unit; ALLOWED_CHILD_TYPES respected; exactly one root.
```

**Tiếng Việt — phiên bản nghiên cứu sâu**

```text
Bạn kết nối tới MCP "known-tree". Server đã set KT_PAPER, KT_UNITS, KT_CACHE.

Mục tiêu: dựng cây tri thức nguyên tử mức nghiên cứu cho bài tại KT_PAPER, đủ chi tiết để học viên cao học (a) tái tạo mọi công thức, (b) truy nguyên mọi ký hiệu về nơi định nghĩa, (c) tái lập phương pháp + thí nghiệm. Tóm tắt nông là không đạt.

[0] Tải https://raw.githubusercontent.com/buimanhtoan-it/known-tree/main/docs/AI_CONTRACT.md và tuân thủ tuyệt đối (UnitDraft, R1..R7, anti-patterns). Không tải được thì yêu cầu user dán file và dừng.

[1] get_ast() không tham số, đọc toàn bộ. Lập outline: section/subsection, mọi công thức đánh số, mọi Definition/Lemma/Theorem/Corollary/Proof/Assumption/Remark, mọi algorithm/pseudocode, mọi dataset / setup / ablation / bảng / hình có claim. Chunk thô thì get_ast({ section_id }).

[2] Decompose có chủ đích theo type:
- definition: một khái niệm / ký hiệu / toán tử / 1 unit.
- assumption: điều kiện được giả định.
- theorem|lemma: một mệnh đề; proof là unit con riêng.
- method: thuật toán hoặc khối kiến trúc, chia thành nhiều cấp.
- experiment: dataset + protocol + metric.
- result: 1 kết quả thực nghiệm.
- observation: claim phi-hình thức nhưng hữu ích.
Nhiều unit nhỏ > ít unit lớn. Không tạo unit chỉ để gom con.

[3] Mỗi unit:
- body_markdown <= 300 từ: phát biểu claim bằng ngôn ngữ riêng, giới thiệu mọi ký hiệu sở hữu, giải thích vì sao parent/requires cần unit, ghi giả định/điều kiện biên, phác 1–3 dòng suy diễn nếu không hiển nhiên. Không sao chép nguyên văn.
- equations_tex: tối đa 1 công thức chính; không xé công thức; không nhồi nhiều công thức.
- defines_symbols: liệt kê mọi ký hiệu mới (kể cả có chỉ số). R3 đòi descendants/dependents chỉ dùng ký hiệu định nghĩa ở đây hoặc tổ tiên.
- requires: mọi unit khác đang được dùng (id phải tồn tại — R1; acyclic — R2).
- cites: {key, external:true} cho bib ngoài; {key, external:false} cho id unit nội bộ (R6).
- explains_parent <= 240 ký tự, 1 câu lý do parent cần đứa con.
- Công thức trong body_markdown: \( … \), \[ … \], $$ … $$. $...$ một lần là monospace code, không phải math.

[4] Vòng viết: propose_unit → sửa theo error → propose_unit lại → write_unit. Server verify tăng tiến; lỗi là blocker. list_units() khi cần đối chiếu đĩa.

[5] Trước finish: duyệt lại AST, mọi công thức đánh số / Definition / Lemma / Theorem / Proof / Assumption / Remark / algorithm / dataset / metric / setup / ablation / kết quả / observation đáng giữ đều phải có unit. Cây thực tế 4–7 mức, >= 20 lá.

[6] verify_all() → sửa mọi R1..R7 bằng write_unit (cùng id ghi đè) → verify_all lại. Chỉ finish() khi ok=true.

Ràng buộc: chỉ 6 tool MCP; id snake_case; explains_parent <= 240 ký tự; body_markdown <= 300 từ; 1 công thức chính / unit; tôn trọng ALLOWED_CHILD_TYPES; đúng 1 root.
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
