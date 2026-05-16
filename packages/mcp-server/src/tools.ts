/**
 * The 6 MCP tools exposed by known-tree.
 *
 * Each tool function takes a `Session` and a typed args object, returns a
 * JSON-serialisable response, and never throws for user errors (it
 * returns `{ ok: false, errors: [...] }` instead). This keeps the
 * orchestrator loop predictable.
 */
import { writeFile } from "node:fs/promises";
import { z } from "zod";
import {
  UnitDraftSchema,
  verifyAll,
  writeUnit,
  type UnitDraft,
  type VerifyError,
  type UnitOnDisk,
} from "@known-tree/core";
import type { Session } from "./session.js";

// ---------- get_ast ------------------------------------------------------

export const GetAstArgs = z.object({
  section_id: z.string().optional(),
  /** limit number of chunks returned; default returns all */
  limit: z.number().int().positive().max(200).optional(),
});

export interface GetAstResult {
  ok: true;
  total: number;
  chunks: Array<{
    id: string;
    hint: string;
    parentId: string | null;
    depth: number;
    title: string;
    text: string;
    equationsTex: string;
    cites: string[];
    span: { start: number; end: number };
  }>;
}

export function get_ast(
  session: Session,
  args: z.infer<typeof GetAstArgs>
): GetAstResult {
  let chunks = session.chunks;
  if (args.section_id) {
    chunks = chunks.filter(
      (c) => c.id === args.section_id || c.parentId === args.section_id
    );
  }
  const total = chunks.length;
  if (args.limit) chunks = chunks.slice(0, args.limit);
  return {
    ok: true,
    total,
    chunks: chunks.map((c) => ({
      id: c.id,
      hint: c.hint,
      parentId: c.parentId,
      depth: c.depth,
      title: c.title,
      text: c.text,
      equationsTex: c.equationsTex,
      cites: c.cites,
      span: c.span,
    })),
  };
}

// ---------- list_units ---------------------------------------------------

export const ListUnitsArgs = z.object({});

export interface ListUnitsResult {
  ok: true;
  units: Array<{
    id: string;
    type: string;
    parent: string | null;
    folder: string;
  }>;
}

export async function list_units(session: Session): Promise<ListUnitsResult> {
  const units = await session.refreshUnits();
  return {
    ok: true,
    units: units.map((u) => ({
      id: u.id,
      type: u.type,
      parent: u.parent,
      folder: u.folder,
    })),
  };
}

// ---------- propose_unit -------------------------------------------------

/**
 * Validate a unit draft against schema + light cross-unit checks WITHOUT
 * writing anything to disk. Useful for AI to test before committing.
 */
export const ProposeUnitArgs = z.object({
  unit: z.unknown(),
});

export interface ProposeUnitResult {
  ok: boolean;
  errors: Array<{ message: string; path?: string }>;
}

export async function propose_unit(
  session: Session,
  args: z.infer<typeof ProposeUnitArgs>
): Promise<ProposeUnitResult> {
  const parsed = UnitDraftSchema.safeParse(args.unit);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => ({
        message: i.message,
        path: i.path.join("."),
      })),
    };
  }
  const draft = parsed.data;
  // Cross-unit: parent (if non-null) must already exist on disk
  const units = await session.refreshUnits();
  const byId = new Map(units.map((u) => [u.id, u]));
  const errors: Array<{ message: string; path?: string }> = [];
  if (draft.parent !== null && !byId.has(draft.parent)) {
    errors.push({
      message: `parent "${draft.parent}" not yet written; create parent first`,
      path: "parent",
    });
  }
  for (const r of draft.requires) {
    if (!byId.has(r) && r !== draft.parent) {
      errors.push({
        message: `requires "${r}" not yet written`,
        path: `requires`,
      });
    }
  }
  if (byId.has(draft.id)) {
    errors.push({
      message: `id "${draft.id}" already exists at ${byId.get(draft.id)!.folder}`,
      path: "id",
    });
  }
  return { ok: errors.length === 0, errors };
}

// ---------- write_unit ---------------------------------------------------

export const WriteUnitArgs = z.object({
  unit: z.unknown(),
  /** if true, skip running verify after write (advanced) */
  skip_verify: z.boolean().optional(),
});

export interface WriteUnitResult {
  ok: boolean;
  folder?: string;
  errors: VerifyError[] | Array<{ message: string; path?: string }>;
}

export async function write_unit(
  session: Session,
  args: z.infer<typeof WriteUnitArgs>
): Promise<WriteUnitResult> {
  const parsed = UnitDraftSchema.safeParse(args.unit);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => ({
        message: i.message,
        path: i.path.join("."),
      })),
    };
  }
  const draft = parsed.data as UnitDraft;
  await session.refreshUnits();
  const folder = await writeUnit(draft, {
    rootDir: session.cfg.unitsDir,
    idToParent: session.idToParent,
  });
  if (args.skip_verify) return { ok: true, folder, errors: [] };

  const all = await session.refreshUnits();
  const report = verifyAll(all);
  if (report.ok) return { ok: true, folder, errors: [] };
  return { ok: false, folder, errors: report.errors };
}

// ---------- verify_all ---------------------------------------------------

export const VerifyAllArgs = z.object({});

export interface VerifyAllResult {
  ok: boolean;
  errors: VerifyError[];
  order?: string[];
  unit_count: number;
}

export async function verify_all_tool(
  session: Session
): Promise<VerifyAllResult> {
  const units = await session.refreshUnits();
  const report = verifyAll(units);
  const out: VerifyAllResult = {
    ok: report.ok,
    errors: report.errors,
    unit_count: units.length,
  };
  if (report.order) out.order = report.order;
  return out;
}

// ---------- finish -------------------------------------------------------

export const FinishArgs = z.object({});

export interface FinishResult {
  ok: boolean;
  errors: VerifyError[];
  tree_path?: string;
  unit_count: number;
}

export async function finish(session: Session): Promise<FinishResult> {
  const units = await session.refreshUnits();
  const report = verifyAll(units);
  if (!report.ok) {
    return { ok: false, errors: report.errors, unit_count: units.length };
  }
  const tree = buildTree(units);
  const path = session.treeJsonPath();
  await writeFile(path, JSON.stringify(tree, null, 2) + "\n", "utf8");
  return {
    ok: true,
    errors: [],
    tree_path: path,
    unit_count: units.length,
  };
}

interface TreeNode {
  id: string;
  type: string;
  parent: string | null;
  children: TreeNode[];
  requires: string[];
}

export function buildTree(units: UnitOnDisk[]): {
  root: TreeNode;
  index: Record<string, Omit<TreeNode, "children">>;
} {
  const nodes = new Map<string, TreeNode>();
  const index: Record<string, Omit<TreeNode, "children">> = {};
  for (const u of units) {
    nodes.set(u.id, {
      id: u.id,
      type: u.type,
      parent: u.parent,
      children: [],
      requires: u.requires,
    });
    index[u.id] = {
      id: u.id,
      type: u.type,
      parent: u.parent,
      requires: u.requires,
    };
  }
  let root: TreeNode | null = null;
  for (const u of units) {
    const n = nodes.get(u.id)!;
    if (u.parent === null) {
      root = n;
    } else {
      const p = nodes.get(u.parent);
      if (p) p.children.push(n);
    }
  }
  if (!root) {
    throw new Error("buildTree: no root (R7 should have caught this)");
  }
  // deterministic order: by id
  const sort = (n: TreeNode) => {
    n.children.sort((a, b) => a.id.localeCompare(b.id));
    for (const c of n.children) sort(c);
  };
  sort(root);
  return { root, index };
}
