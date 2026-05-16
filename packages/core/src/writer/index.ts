/**
 * Writer: persists UnitDraft objects to disk in the canonical layout.
 *
 * The writer is intentionally dumb: it does NOT verify cross-unit
 * relationships (that's the verifier's job). It only:
 *   - serializes node.md with frontmatter
 *   - writes meta.json
 *   - writes equations.tex if present
 *   - creates parent folders as needed
 */
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { UnitDraft, UnitOnDisk } from "../schema.js";
import { UnitDraftSchema } from "../schema.js";
import {
  equationsTexPath,
  metaJsonPath,
  nodeMdPath,
  unitFolder,
} from "./paths.js";
import { parseMarkdown, unitToMarkdown } from "./node-md.js";

/**
 * Compute folder path from the unit's parent chain.
 *
 * We resolve ancestor ids by walking up the in-memory map (idToParent).
 * If `idToParent` is incomplete we fall back to a flat path so the writer
 * still works during incremental construction.
 */
export function computeIdPath(
  id: string,
  parent: string | null,
  idToParent: Map<string, string | null>
): string[] {
  const chain: string[] = [id];
  let cur = parent;
  const seen = new Set<string>([id]);
  while (cur !== null) {
    if (seen.has(cur)) break; // cycle guard
    seen.add(cur);
    chain.unshift(cur);
    cur = idToParent.get(cur) ?? null;
  }
  return chain;
}

export interface WriteOptions {
  rootDir: string;
  /** map id -> parent (for path computation). Should include this unit. */
  idToParent: Map<string, string | null>;
}

export async function writeUnit(
  unit: UnitDraft,
  opts: WriteOptions
): Promise<string> {
  const parsed = UnitDraftSchema.parse(unit);
  opts.idToParent.set(parsed.id, parsed.parent);
  const chain = computeIdPath(parsed.id, parsed.parent, opts.idToParent);
  const folder = unitFolder(opts.rootDir, chain);
  await mkdir(folder, { recursive: true });
  await writeFile(nodeMdPath(folder), unitToMarkdown(parsed), "utf8");
  const metaOut = stripBody(parsed);
  await writeFile(
    metaJsonPath(folder),
    JSON.stringify(metaOut, null, 2) + "\n",
    "utf8"
  );
  if (parsed.equations_tex && parsed.equations_tex.trim().length > 0) {
    await writeFile(equationsTexPath(folder), parsed.equations_tex, "utf8");
  }
  return folder;
}

function stripBody(u: UnitDraft): Record<string, unknown> {
  const { body_markdown, equations_tex, ...rest } = u;
  void body_markdown;
  void equations_tex;
  return rest;
}

export async function readUnit(folder: string): Promise<UnitOnDisk> {
  const metaRaw = await readFile(metaJsonPath(folder), "utf8");
  const meta = JSON.parse(metaRaw) as Record<string, unknown>;
  const md = await readFile(nodeMdPath(folder), "utf8");
  const { body } = parseMarkdown(md);
  let equations_tex: string | undefined;
  try {
    equations_tex = await readFile(equationsTexPath(folder), "utf8");
  } catch {
    equations_tex = undefined;
  }
  const draft = UnitDraftSchema.parse({
    ...meta,
    body_markdown: body,
    equations_tex,
  });
  return { ...draft, folder };
}

/** Recursively discover every unit folder under root. */
export async function readAllUnits(rootDir: string): Promise<UnitOnDisk[]> {
  const out: UnitOnDisk[] = [];
  await walk(rootDir, async (folder) => {
    try {
      const meta = await stat(join(folder, "meta.json"));
      if (meta.isFile()) {
        out.push(await readUnit(folder));
      }
    } catch {
      /* not a unit folder */
    }
  });
  return out;
}

async function walk(
  dir: string,
  visit: (folder: string) => Promise<void>
): Promise<void> {
  let entries: string[] = [];
  try {
    entries = await readdir(dir);
  } catch {
    return;
  }
  await visit(dir);
  for (const e of entries) {
    const p = join(dir, e);
    try {
      const s = await stat(p);
      if (s.isDirectory()) await walk(p, visit);
    } catch {
      /* skip */
    }
  }
}

export { parseMarkdown, unitToMarkdown };
export { unitFolder, nodeMdPath, metaJsonPath, equationsTexPath };
