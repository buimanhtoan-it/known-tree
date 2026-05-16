/**
 * `kt` subcommands.
 *
 * The CLI is a thin shell around `@known-tree/core` and `@known-tree/mcp-server`.
 * Each subcommand returns an exit code so tests can assert against it.
 */
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import {
  RuleBasedExtractor,
  chunkDocument,
  parseLatex,
  readAllUnits,
  verifyAll,
  writeUnit,
} from "@known-tree/core";
import { createServer, buildTree, runStdio } from "@known-tree/mcp-server";
import { startViewer } from "@known-tree/viewer";

export interface CliIo {
  stdout: (s: string) => void;
  stderr: (s: string) => void;
}

export function defaultIo(): CliIo {
  return {
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s),
  };
}

export async function cmdParse(
  inputPath: string,
  outputPath: string | undefined,
  io: CliIo
): Promise<number> {
  const src = await readFile(inputPath, "utf8");
  const doc = parseLatex(src);
  const chunks = chunkDocument(doc);
  const result = {
    title: doc.title ?? null,
    abstract: doc.abstract ?? null,
    chunk_count: chunks.length,
    chunks,
  };
  const json = JSON.stringify(result, null, 2);
  if (outputPath) {
    await mkdir(dirname(resolve(outputPath)), { recursive: true });
    await writeFile(outputPath, json + "\n", "utf8");
    io.stdout(`parsed ${chunks.length} chunks -> ${outputPath}\n`);
  } else {
    io.stdout(json + "\n");
  }
  return 0;
}

export async function cmdVerify(unitsDir: string, io: CliIo): Promise<number> {
  const units = await readAllUnits(unitsDir);
  if (units.length === 0) {
    io.stderr(`no units found under ${unitsDir}\n`);
    return 2;
  }
  const report = verifyAll(units);
  if (report.ok) {
    io.stdout(
      `OK: ${units.length} units, topological order length ${
        report.order?.length ?? 0
      }\n`
    );
    return 0;
  }
  io.stderr(`FAIL: ${report.errors.length} errors\n`);
  for (const e of report.errors) {
    io.stderr(
      `  [${e.rule}] ${e.unitId ?? "-"}: ${e.message}\n`
    );
  }
  return 1;
}

export async function cmdMcp(
  paperPath: string,
  unitsDir: string,
  cacheDir: string,
  model: string,
  _io: CliIo
): Promise<number> {
  const { server } = await createServer({
    paperPath,
    unitsDir,
    cacheDir,
    model,
  });
  await runStdio(server);
  return 0;
}

export interface CompileOptions {
  paperPath: string;
  unitsDir: string;
  /** if true, wipe unitsDir before writing */
  clean?: boolean;
  model?: string;
}

/**
 * End-to-end pipeline using the deterministic RuleBasedExtractor.
 *
 * This is what the golden test exercises: it does NOT require an LLM and
 * thus runs in CI. Once the LLM orchestrator (via MCP) is in place, it
 * should be able to match or exceed the rule-based baseline measured by
 * the same acceptance metric.
 */
export async function cmdCompile(
  opts: CompileOptions,
  io: CliIo
): Promise<{ code: number; treePath: string }> {
  if (opts.clean) {
    await rm(opts.unitsDir, { recursive: true, force: true });
  }
  await mkdir(opts.unitsDir, { recursive: true });
  const src = await readFile(opts.paperPath, "utf8");
  const doc = parseLatex(src);
  const chunks = chunkDocument(doc);
  const extractor = new RuleBasedExtractor({
    sourceFile: opts.paperPath,
    model: opts.model ?? "rule-based",
  });
  const drafts = extractor.extract(chunks, src);

  // Write in topological order (parent before child); since chunks are
  // already produced in DFS order this is naturally satisfied.
  const idToParent = new Map<string, string | null>();
  for (const d of drafts) idToParent.set(d.id, d.parent);
  for (const d of drafts) {
    await writeUnit(d, { rootDir: opts.unitsDir, idToParent });
  }

  const units = await readAllUnits(opts.unitsDir);
  const report = verifyAll(units);
  if (!report.ok) {
    io.stderr(`compile: verification failed (${report.errors.length} errors)\n`);
    for (const e of report.errors.slice(0, 20)) {
      io.stderr(`  [${e.rule}] ${e.unitId ?? "-"}: ${e.message}\n`);
    }
    if (report.errors.length > 20) {
      io.stderr(`  ...and ${report.errors.length - 20} more\n`);
    }
    return { code: 1, treePath: "" };
  }

  const tree = buildTree(units);
  const treePath = join(opts.unitsDir, "tree.json");
  await writeFile(treePath, JSON.stringify(tree, null, 2) + "\n", "utf8");
  io.stdout(`compiled ${units.length} units -> ${opts.unitsDir}\n`);
  io.stdout(`tree written to ${treePath}\n`);
  return { code: 0, treePath };
}

export interface ViewOptions {
  unitsDir: string;
  port?: number;
  host?: string;
  open?: boolean;
}

/**
 * Start the built-in HTTP viewer.
 *
 * Returns a promise that resolves only when the server is closed (Ctrl+C
 * or programmatic close). Tests pass `keepAlive: false` indirectly by
 * calling the underlying `startViewer` directly.
 */
export async function cmdView(opts: ViewOptions, io: CliIo): Promise<number> {
  const v = await startViewer({
    unitsDir: opts.unitsDir,
    port: opts.port ?? 4173,
    host: opts.host ?? "127.0.0.1",
  });
  io.stdout(`known-tree viewer running at ${v.url}\n`);
  io.stdout(`serving units from ${opts.unitsDir}\n`);
  if (opts.open) {
    try {
      await openBrowser(v.url);
    } catch (e) {
      io.stderr(`could not open browser: ${(e as Error).message}\n`);
    }
  }
  io.stdout(`press Ctrl+C to stop\n`);
  // Keep the process alive until SIGINT / SIGTERM.
  await new Promise<void>((resolve) => {
    const stop = () => v.close().then(() => resolve());
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
  return 0;
}

async function openBrowser(url: string): Promise<void> {
  const { spawn } = await import("node:child_process");
  const platform = process.platform;
  let cmd: string;
  let args: string[];
  if (platform === "win32") {
    cmd = "cmd";
    args = ["/c", "start", "", url];
  } else if (platform === "darwin") {
    cmd = "open";
    args = [url];
  } else {
    cmd = "xdg-open";
    args = [url];
  }
  spawn(cmd, args, { detached: true, stdio: "ignore" }).unref();
}

export function cmdHelp(io: CliIo): number {
  io.stdout(HELP);
  return 0;
}

const HELP = `kt - known-tree CLI

USAGE:
  kt parse <paper.tex> [-o <out.json>]
      Parse a LaTeX paper and emit normalized AST chunks as JSON.

  kt compile <paper.tex> [--out <dir>] [--clean]
      Run the deterministic rule-based extractor end-to-end:
      parse -> chunk -> extract -> write -> verify -> tree.json.
      No LLM required; useful as a baseline and in CI.

  kt verify <units-dir>
      Run mechanical verifier (R1..R7) on a units/ directory.
      Exit code: 0 ok, 1 fail, 2 no units found.

  kt view <units-dir> [--port 4173] [--host 127.0.0.1] [--open]
      Start the built-in HTTP viewer (tree + graph + verify panes).
      Use --open to launch the default browser.

  kt mcp [--paper <p>] [--units <u>] [--cache <c>] [--model <m>]
      Start MCP server on stdio. Defaults fall back to env vars:
        KT_PAPER, KT_UNITS, KT_CACHE, KT_MODEL.

  kt help
      Show this message.
`;
