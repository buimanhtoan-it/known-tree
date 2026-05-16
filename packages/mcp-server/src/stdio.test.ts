import { describe, expect, it } from "vitest";
import { PassThrough } from "node:stream";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "./server.js";
import { runStdio } from "./stdio.js";

const PAPER = String.raw`\documentclass{article}
\begin{document}
\section{One}
text
\end{document}
`;

describe("stdio JSON-RPC transport", () => {
  it("responds line-by-line", async () => {
    const root = await mkdtemp(join(tmpdir(), "kt-stdio-"));
    try {
      const paper = join(root, "p.tex");
      await writeFile(paper, PAPER, "utf8");
      const { server } = await createServer({
        paperPath: paper,
        unitsDir: join(root, "units"),
        cacheDir: join(root, "cache"),
        model: "test",
      });

      const stdin = new PassThrough();
      const stdout = new PassThrough();
      const lines: string[] = [];
      stdout.setEncoding("utf8");
      stdout.on("data", (chunk: string) => {
        for (const l of chunk.split("\n")) if (l.trim()) lines.push(l);
      });

      const done = runStdio(server, stdin, stdout);

      stdin.write(
        JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }) + "\n"
      );
      stdin.write(
        JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) + "\n"
      );
      // give the event loop a turn
      await new Promise((r) => setTimeout(r, 50));
      stdin.end();
      await done;

      expect(lines).toHaveLength(2);
      const init = JSON.parse(lines[0]);
      const list = JSON.parse(lines[1]);
      expect(init.result.serverInfo.name).toBe("known-tree");
      expect(list.result.tools.length).toBe(6);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
