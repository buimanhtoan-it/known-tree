/**
 * Mechanical verifier (no LLM).
 *
 * Implements rules R1-R7 from the plan, plus a few minor checks the schema
 * cannot express on its own. Every rule has its own pass so they can be
 * tested in isolation.
 */
import type { UnitOnDisk } from "../schema.js";
import { ALLOWED_CHILD_TYPES, ID_PATTERN } from "../schema.js";
import { basename, dirname } from "node:path";

export type VerifyRule =
  | "R1_require_resolves"
  | "R2_no_cycle"
  | "R3_symbols_defined"
  | "R4_folder_layout"
  | "R5_explains_parent_and_type"
  | "R6_cite_resolved"
  | "R7_single_root";

export interface VerifyError {
  rule: VerifyRule;
  unitId?: string;
  message: string;
  detail?: Record<string, unknown>;
}

export interface VerifyReport {
  ok: boolean;
  errors: VerifyError[];
  /** ids of units in topological order (only present if no cycle) */
  order?: string[];
}

export function verifyAll(units: UnitOnDisk[]): VerifyReport {
  const errors: VerifyError[] = [];
  const byId = new Map<string, UnitOnDisk>();
  for (const u of units) {
    if (byId.has(u.id)) {
      errors.push({
        rule: "R4_folder_layout",
        unitId: u.id,
        message: `duplicate id: ${u.id}`,
      });
    }
    byId.set(u.id, u);
  }

  errors.push(...checkR1(byId));
  const cycleRes = checkR2(byId);
  errors.push(...cycleRes.errors);
  errors.push(...checkR3(byId));
  errors.push(...checkR4(byId));
  errors.push(...checkR5(byId));
  errors.push(...checkR6(byId));
  errors.push(...checkR7(byId));

  const report: VerifyReport = { ok: errors.length === 0, errors };
  if (cycleRes.order) report.order = cycleRes.order;
  return report;
}

// ---------- R1 -----------------------------------------------------------

export function checkR1(byId: Map<string, UnitOnDisk>): VerifyError[] {
  const errs: VerifyError[] = [];
  for (const u of byId.values()) {
    for (const r of u.requires) {
      if (!byId.has(r)) {
        errs.push({
          rule: "R1_require_resolves",
          unitId: u.id,
          message: `requires unknown id "${r}"`,
          detail: { missing: r },
        });
      }
    }
    if (u.parent !== null && !byId.has(u.parent)) {
      errs.push({
        rule: "R1_require_resolves",
        unitId: u.id,
        message: `parent "${u.parent}" does not exist`,
        detail: { missing: u.parent },
      });
    }
  }
  return errs;
}

// ---------- R2 -----------------------------------------------------------

export function checkR2(byId: Map<string, UnitOnDisk>): {
  errors: VerifyError[];
  order?: string[];
} {
  // Kahn's algorithm over graph: edge from `dep -> u` if u.requires contains dep
  // and from `parent -> u`. Cycle = topological sort fails.
  const indeg = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const id of byId.keys()) {
    indeg.set(id, 0);
    adj.set(id, []);
  }
  for (const u of byId.values()) {
    const deps = new Set<string>(u.requires);
    if (u.parent) deps.add(u.parent);
    for (const d of deps) {
      if (!byId.has(d)) continue;
      adj.get(d)!.push(u.id);
      indeg.set(u.id, (indeg.get(u.id) ?? 0) + 1);
    }
  }
  const queue: string[] = [];
  for (const [id, deg] of indeg) if (deg === 0) queue.push(id);
  queue.sort();
  const order: string[] = [];
  while (queue.length > 0) {
    const n = queue.shift()!;
    order.push(n);
    for (const m of adj.get(n) ?? []) {
      const d = (indeg.get(m) ?? 0) - 1;
      indeg.set(m, d);
      if (d === 0) {
        // keep deterministic ordering
        let i = 0;
        while (i < queue.length && queue[i] < m) i++;
        queue.splice(i, 0, m);
      }
    }
  }
  if (order.length !== byId.size) {
    const cyclic = Array.from(byId.keys()).filter(
      (id) => (indeg.get(id) ?? 0) > 0
    );
    return {
      errors: [
        {
          rule: "R2_no_cycle",
          message: `cycle detected involving ${cyclic.length} units`,
          detail: { cyclic },
        },
      ],
    };
  }
  return { errors: [], order };
}

// ---------- R3 -----------------------------------------------------------

const SYMBOL_RE = /\\?[A-Za-z]+(?:_\{?[A-Za-z0-9]+\}?)?|[A-Za-z](?![A-Za-z])/g;

const LATEX_KEYWORDS = new Set([
  "begin", "end", "frac", "sqrt", "left", "right", "sum", "prod", "int",
  "infty", "cdot", "cdots", "ldots", "to", "rightarrow", "leftarrow",
  "log", "exp", "sin", "cos", "tan", "min", "max", "argmin", "argmax",
  "sup", "inf", "lim", "det", "tr", "mathbb", "mathbf", "mathcal", "mathrm",
  "operatorname", "text", "label", "tag", "nonumber", "quad", "qquad",
  "alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta",
  "iota", "kappa", "lambda", "mu", "nu", "xi", "pi", "rho", "sigma", "tau",
  "upsilon", "phi", "chi", "psi", "omega",
  "Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Theta", "Lambda", "Pi",
  "Sigma", "Phi", "Psi", "Omega",
  "partial", "nabla", "leq", "geq", "neq", "approx", "equiv", "sim",
  "in", "notin", "subset", "supset", "cup", "cap", "forall", "exists",
]);

export function checkR3(byId: Map<string, UnitOnDisk>): VerifyError[] {
  const errs: VerifyError[] = [];
  for (const u of byId.values()) {
    if (!u.equations_tex || u.equations_tex.trim().length === 0) continue;
    const ancestors = ancestorDefines(u, byId);
    const used = extractSymbols(u.equations_tex);
    for (const sym of used) {
      const local = new Set(u.defines_symbols);
      if (local.has(sym)) continue;
      if (ancestors.has(sym)) continue;
      errs.push({
        rule: "R3_symbols_defined",
        unitId: u.id,
        message: `symbol "${sym}" used in equations.tex but never defined in self or ancestors`,
        detail: { symbol: sym },
      });
    }
  }
  return errs;
}

function ancestorDefines(
  u: UnitOnDisk,
  byId: Map<string, UnitOnDisk>
): Set<string> {
  const out = new Set<string>();
  const seen = new Set<string>([u.id]);
  let cur = u.parent;
  while (cur !== null) {
    if (seen.has(cur)) break;
    seen.add(cur);
    const p = byId.get(cur);
    if (!p) break;
    for (const s of p.defines_symbols) out.add(s);
    cur = p.parent;
  }
  // requires also contribute (a unit may rely on a sibling definition)
  for (const r of u.requires) {
    const d = byId.get(r);
    if (d) for (const s of d.defines_symbols) out.add(s);
  }
  return out;
}

export function extractSymbols(tex: string): string[] {
  // Strip braces/operators we don't track and collect alphabetic tokens.
  // Skip LaTeX keywords. Anything else is treated as a symbol.
  const out = new Set<string>();
  const sanitized = tex
    .replace(/%[^\n]*\n/g, " ")
    .replace(/\\(begin|end)\{[^}]+\}/g, " ");
  let m: RegExpExecArray | null;
  while ((m = SYMBOL_RE.exec(sanitized)) !== null) {
    let t = m[0];
    if (t.startsWith("\\")) t = t.slice(1);
    if (LATEX_KEYWORDS.has(t)) continue;
    if (/^\d+$/.test(t)) continue;
    out.add(t);
  }
  return Array.from(out);
}

// ---------- R4 -----------------------------------------------------------

export function checkR4(byId: Map<string, UnitOnDisk>): VerifyError[] {
  const errs: VerifyError[] = [];
  for (const u of byId.values()) {
    if (!ID_PATTERN.test(u.id)) {
      errs.push({
        rule: "R4_folder_layout",
        unitId: u.id,
        message: `id "${u.id}" does not match ${ID_PATTERN}`,
      });
    }
    if (!u.folder) continue;
    const folderName = basename(u.folder);
    if (folderName !== u.id) {
      errs.push({
        rule: "R4_folder_layout",
        unitId: u.id,
        message: `folder "${folderName}" does not match id "${u.id}"`,
      });
    }
    if (u.parent !== null) {
      const parentFolder = basename(dirname(u.folder));
      if (parentFolder !== u.parent) {
        errs.push({
          rule: "R4_folder_layout",
          unitId: u.id,
          message: `parent folder "${parentFolder}" does not match meta.parent "${u.parent}"`,
        });
      }
    }
  }
  return errs;
}

// ---------- R5 -----------------------------------------------------------

export function checkR5(byId: Map<string, UnitOnDisk>): VerifyError[] {
  const errs: VerifyError[] = [];
  for (const u of byId.values()) {
    if (u.parent === null) continue; // root exempt
    if (!u.explains_parent || u.explains_parent.trim().length === 0) {
      errs.push({
        rule: "R5_explains_parent_and_type",
        unitId: u.id,
        message: "explains_parent must be non-empty for non-root units",
      });
      continue;
    }
    const parent = byId.get(u.parent);
    if (!parent) continue; // R1 will catch
    const allowed = ALLOWED_CHILD_TYPES[parent.type];
    if (!allowed.includes(u.type)) {
      errs.push({
        rule: "R5_explains_parent_and_type",
        unitId: u.id,
        message: `type "${u.type}" is not allowed under parent type "${parent.type}"`,
        detail: { allowed },
      });
    }
  }
  return errs;
}

// ---------- R6 -----------------------------------------------------------

export function checkR6(byId: Map<string, UnitOnDisk>): VerifyError[] {
  const errs: VerifyError[] = [];
  const ids = new Set(byId.keys());
  for (const u of byId.values()) {
    for (const c of u.cites) {
      if (c.external) continue;
      if (!ids.has(c.key)) {
        errs.push({
          rule: "R6_cite_resolved",
          unitId: u.id,
          message: `internal citation "${c.key}" does not resolve to any unit`,
          detail: { key: c.key },
        });
      }
    }
  }
  return errs;
}

// ---------- R7 -----------------------------------------------------------

export function checkR7(byId: Map<string, UnitOnDisk>): VerifyError[] {
  const roots: string[] = [];
  for (const u of byId.values()) if (u.parent === null) roots.push(u.id);
  if (roots.length === 1) return [];
  if (roots.length === 0) {
    return [
      {
        rule: "R7_single_root",
        message: "no root unit found (need exactly one with parent: null)",
      },
    ];
  }
  return [
    {
      rule: "R7_single_root",
      message: `expected exactly 1 root, found ${roots.length}`,
      detail: { roots },
    },
  ];
}
