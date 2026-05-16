import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  RuleBasedExtractor,
  chunkDocument,
  parseLatex,
  writeUnit,
} from "@known-tree/core";
import { startViewer } from "./server.js";

const PAPER = resolve(
  __dirname,
  "../../../fixtures/golden/attention/paper.tex"
);
const UI_DIR = resolve(__dirname, "../ui");

async function compileGolden(unitsDir: string): Promise<void> {
  const src = await readFile(PAPER, "utf8");
  const drafts = new RuleBasedExtractor().extract(
    chunkDocument(parseLatex(src)),
    src
  );
  const idToParent = new Map<string, string | null>();
  for (const d of drafts) idToParent.set(d.id, d.parent);
  for (const d of drafts) {
    await writeUnit(d, { rootDir: unitsDir, idToParent });
  }
}

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(url);
  expect(r.ok).toBe(true);
  return r.json();
}

describe("viewer HTTP server", () => {
  it("serves UI + API endpoints", async () => {
    const tmp = await mkdtemp(join(tmpdir(), "kt-viewer-srv-"));
    const out = join(tmp, "units");
    await compileGolden(out);

    const v = await startViewer({
      unitsDir: out,
      host: "127.0.0.1",
      port: 0, // ephemeral
      uiDir: UI_DIR,
    });
    try {
      const indexRes = await fetch(`${v.url}/`);
      expect(indexRes.status).toBe(200);
      expect(indexRes.headers.get("content-type")).toMatch(/text\/html/);
      const indexBody = await indexRes.text();
      expect(indexBody).toContain("<title>known-tree viewer</title>");

      const css = await fetch(`${v.url}/static/style.css`);
      expect(css.status).toBe(200);
      expect(css.headers.get("content-type")).toMatch(/text\/css/);

      const info = (await getJson(`${v.url}/api/info`)) as any;
      expect(info.unitsDir).toBe(out);

      const units = (await getJson(`${v.url}/api/units`)) as any[];
      expect(units.length).toBeGreaterThan(8);

      const tree = (await getJson(`${v.url}/api/tree`)) as any;
      expect(tree.root.id).toBe("root");

      const graph = (await getJson(`${v.url}/api/graph`)) as any;
      expect(graph.nodes.length).toBe(units.length);

      const verify = (await getJson(`${v.url}/api/verify`)) as any;
      expect(verify.ok).toBe(true);

      const one = (await getJson(`${v.url}/api/units/root`)) as any;
      expect(one.id).toBe("root");

      const missing = await fetch(`${v.url}/api/units/doesnotexist`);
      expect(missing.status).toBe(404);
    } finally {
      await v.close();
      await rm(tmp, { recursive: true, force: true });
    }
  });

  it("rejects path traversal in /static/", async () => {
    const tmp = await mkdtemp(join(tmpdir(), "kt-viewer-srv-"));
    const out = join(tmp, "units");
    await compileGolden(out);
    const v = await startViewer({
      unitsDir: out,
      host: "127.0.0.1",
      port: 0,
      uiDir: UI_DIR,
    });
    try {
      const r = await fetch(`${v.url}/static/..%2F..%2Fpackage.json`);
      expect([400, 404]).toContain(r.status);
    } finally {
      await v.close();
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
