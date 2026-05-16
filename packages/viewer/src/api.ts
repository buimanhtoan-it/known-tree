/**
 * JSON API for the viewer.
 *
 * The viewer is a single-page app; the server only needs four endpoints:
 *
 *   GET /api/units             -> [{id, type, parent, folder}]
 *   GET /api/units/:id         -> full UnitOnDisk
 *   GET /api/tree              -> { root: TreeNode, index: {...} }
 *   GET /api/verify            -> VerifyReport
 *   GET /api/graph             -> { nodes: [...], edges: [...] } for graph view
 *
 * All endpoints read from disk on every request so the viewer reflects
 * the current state of `units/` even while an LLM orchestrator is
 * writing into it.
 */
import { readAllUnits, verifyAll, type UnitOnDisk } from "@known-tree/core";

export interface ApiTreeNode {
  id: string;
  type: string;
  parent: string | null;
  requires: string[];
  children: ApiTreeNode[];
}

export interface ApiGraphNode {
  id: string;
  type: string;
  parent: string | null;
  depth: number;
}

export interface ApiGraphEdge {
  from: string;
  to: string;
  kind: "parent" | "requires";
}

export interface ApiGraph {
  nodes: ApiGraphNode[];
  edges: ApiGraphEdge[];
  /** layered layout: id -> { layer, position } */
  layout: Record<string, { layer: number; position: number }>;
}

export class UnitsApi {
  constructor(private readonly unitsDir: string) {}

  async listUnits() {
    const units = await readAllUnits(this.unitsDir);
    return units.map((u) => ({
      id: u.id,
      type: u.type,
      parent: u.parent,
      folder: u.folder,
      explains_parent: u.explains_parent,
    }));
  }

  async getUnit(id: string): Promise<UnitOnDisk | null> {
    const units = await readAllUnits(this.unitsDir);
    return units.find((u) => u.id === id) ?? null;
  }

  async getTree() {
    const units = await readAllUnits(this.unitsDir);
    return buildApiTree(units);
  }

  async getVerify() {
    const units = await readAllUnits(this.unitsDir);
    return verifyAll(units);
  }

  async getGraph(): Promise<ApiGraph> {
    const units = await readAllUnits(this.unitsDir);
    return buildGraph(units);
  }
}

export function buildApiTree(units: UnitOnDisk[]): {
  root: ApiTreeNode | null;
  index: Record<string, Omit<ApiTreeNode, "children">>;
} {
  const nodes = new Map<string, ApiTreeNode>();
  const index: Record<string, Omit<ApiTreeNode, "children">> = {};
  for (const u of units) {
    nodes.set(u.id, {
      id: u.id,
      type: u.type,
      parent: u.parent,
      requires: u.requires,
      children: [],
    });
    index[u.id] = {
      id: u.id,
      type: u.type,
      parent: u.parent,
      requires: u.requires,
    };
  }
  let root: ApiTreeNode | null = null;
  for (const u of units) {
    const n = nodes.get(u.id)!;
    if (u.parent === null) {
      root = n;
    } else {
      const p = nodes.get(u.parent);
      if (p) p.children.push(n);
    }
  }
  const sort = (n: ApiTreeNode) => {
    n.children.sort((a, b) => a.id.localeCompare(b.id));
    for (const c of n.children) sort(c);
  };
  if (root) sort(root);
  return { root, index };
}

export function buildGraph(units: UnitOnDisk[]): ApiGraph {
  // Depth from root via parent chain.
  const byId = new Map(units.map((u) => [u.id, u]));
  const depth = new Map<string, number>();
  const visit = (id: string): number => {
    const cached = depth.get(id);
    if (cached !== undefined) return cached;
    const u = byId.get(id);
    if (!u || u.parent === null) {
      depth.set(id, 0);
      return 0;
    }
    const d = visit(u.parent) + 1;
    depth.set(id, d);
    return d;
  };
  for (const u of units) visit(u.id);

  const nodes: ApiGraphNode[] = units.map((u) => ({
    id: u.id,
    type: u.type,
    parent: u.parent,
    depth: depth.get(u.id) ?? 0,
  }));
  nodes.sort((a, b) => a.depth - b.depth || a.id.localeCompare(b.id));

  const edges: ApiGraphEdge[] = [];
  for (const u of units) {
    if (u.parent) edges.push({ from: u.parent, to: u.id, kind: "parent" });
    for (const r of u.requires) {
      if (r !== u.parent && byId.has(r)) {
        edges.push({ from: r, to: u.id, kind: "requires" });
      }
    }
  }

  // Layered layout: x by position within layer, y by depth
  const layout: Record<string, { layer: number; position: number }> = {};
  const layers = new Map<number, string[]>();
  for (const n of nodes) {
    const arr = layers.get(n.depth) ?? [];
    arr.push(n.id);
    layers.set(n.depth, arr);
  }
  for (const [layer, ids] of layers) {
    ids.sort();
    for (let i = 0; i < ids.length; i++) {
      layout[ids[i]] = { layer, position: i };
    }
  }
  return { nodes, edges, layout };
}
