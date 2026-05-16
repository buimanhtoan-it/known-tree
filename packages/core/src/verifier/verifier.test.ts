import { describe, expect, it } from "vitest";
import {
  checkR1,
  checkR2,
  checkR3,
  checkR4,
  checkR5,
  checkR6,
  checkR7,
  extractSymbols,
  verifyAll,
} from "./index.js";
import type { UnitOnDisk } from "../schema.js";

function unit(partial: Partial<UnitOnDisk> & { id: string }): UnitOnDisk {
  return {
    id: partial.id,
    type: partial.type ?? "method",
    parent: partial.parent ?? null,
    children: partial.children ?? [],
    requires: partial.requires ?? [],
    defines_symbols: partial.defines_symbols ?? [],
    explains_parent: partial.explains_parent ?? "",
    source_span: partial.source_span ?? {
      file: "x.tex",
      start: 0,
      end: 1,
    },
    hash: partial.hash ?? "h",
    body_markdown: partial.body_markdown ?? "body",
    equations_tex: partial.equations_tex ?? "",
    cites: partial.cites ?? [],
    folder: partial.folder ?? `/units/${partial.id}`,
  };
}

function byId(units: UnitOnDisk[]): Map<string, UnitOnDisk> {
  return new Map(units.map((u) => [u.id, u]));
}

describe("R1 require_resolves", () => {
  it("passes when all requires resolve", () => {
    const m = byId([unit({ id: "a" }), unit({ id: "b", requires: ["a"] })]);
    expect(checkR1(m)).toEqual([]);
  });
  it("fails on dangling requires", () => {
    const m = byId([unit({ id: "b", requires: ["missing"] })]);
    expect(checkR1(m)).toHaveLength(1);
  });
  it("fails on missing parent", () => {
    const m = byId([unit({ id: "b", parent: "ghost" })]);
    expect(checkR1(m).some((e) => e.message.includes("parent"))).toBe(true);
  });
});

describe("R2 no_cycle", () => {
  it("passes for a tree", () => {
    const root = unit({ id: "root", folder: "/r/root" });
    const a = unit({
      id: "a",
      parent: "root",
      explains_parent: "x",
      folder: "/r/root/a",
    });
    const b = unit({
      id: "b",
      parent: "a",
      explains_parent: "x",
      requires: ["a"],
      folder: "/r/root/a/b",
    });
    const res = checkR2(byId([root, a, b]));
    expect(res.errors).toEqual([]);
    expect(res.order).toEqual(["root", "a", "b"]);
  });
  it("detects a cycle through requires", () => {
    const a = unit({ id: "a", requires: ["b"] });
    const b = unit({ id: "b", requires: ["a"] });
    const res = checkR2(byId([a, b]));
    expect(res.errors).toHaveLength(1);
    expect(res.errors[0].rule).toBe("R2_no_cycle");
  });
});

describe("R3 symbols_defined", () => {
  it("passes when symbols are in ancestor defines", () => {
    const root = unit({
      id: "root",
      defines_symbols: ["theta", "eta"],
      folder: "/r/root",
    });
    const child = unit({
      id: "gd",
      parent: "root",
      explains_parent: "x",
      equations_tex: "theta = theta - eta",
      folder: "/r/root/gd",
    });
    expect(checkR3(byId([root, child]))).toEqual([]);
  });
  it("fails on undefined symbol", () => {
    const u = unit({
      id: "gd",
      equations_tex: "foo = bar",
    });
    const errs = checkR3(byId([u]));
    expect(errs.length).toBeGreaterThan(0);
  });
  it("ignores latex keywords", () => {
    expect(extractSymbols("\\frac{a}{b} + \\sum_{i=1}^n x_i")).toContain("a");
    expect(extractSymbols("\\frac{a}{b}")).not.toContain("frac");
  });
});

describe("R4 folder_layout", () => {
  it("passes when folder name matches id and parent folder matches parent", () => {
    const root = unit({ id: "root", folder: "/r/root" });
    const child = unit({
      id: "child",
      parent: "root",
      explains_parent: "x",
      folder: "/r/root/child",
    });
    expect(checkR4(byId([root, child]))).toEqual([]);
  });
  it("fails when folder name mismatches id", () => {
    const child = unit({ id: "child", folder: "/r/root/oops" });
    expect(checkR4(byId([child])).length).toBe(1);
  });
});

describe("R5 explains_parent_and_type", () => {
  it("passes when type is allowed under parent", () => {
    const m = byId([
      unit({ id: "root", type: "method", folder: "/r/root" }),
      unit({
        id: "exp",
        type: "experiment",
        parent: "root",
        explains_parent: "y",
        folder: "/r/root/exp",
      }),
    ]);
    expect(checkR5(m)).toEqual([]);
  });
  it("fails when type not allowed under parent", () => {
    const m = byId([
      unit({ id: "exp", type: "experiment", folder: "/r/exp" }),
      unit({
        id: "p",
        type: "proof",
        parent: "exp",
        explains_parent: "x",
        folder: "/r/exp/p",
      }),
    ]);
    expect(checkR5(m).some((e) => /not allowed/.test(e.message))).toBe(true);
  });
  it("fails when explains_parent is empty for non-root", () => {
    const m = byId([
      unit({ id: "r", type: "method", folder: "/r/r" }),
      unit({
        id: "c",
        type: "method",
        parent: "r",
        explains_parent: "",
        folder: "/r/r/c",
      }),
    ]);
    expect(checkR5(m).some((e) => /non-empty/.test(e.message))).toBe(true);
  });
});

describe("R6 cite_resolved", () => {
  it("passes when internal cite resolves", () => {
    const a = unit({ id: "a" });
    const b = unit({
      id: "b",
      cites: [{ key: "a", external: false }],
    });
    expect(checkR6(byId([a, b]))).toEqual([]);
  });
  it("fails when internal cite missing", () => {
    const b = unit({ id: "b", cites: [{ key: "ghost", external: false }] });
    expect(checkR6(byId([b])).length).toBe(1);
  });
  it("ignores external cites", () => {
    const b = unit({ id: "b", cites: [{ key: "smith2020", external: true }] });
    expect(checkR6(byId([b]))).toEqual([]);
  });
});

describe("R7 single_root", () => {
  it("passes with exactly one root", () => {
    expect(checkR7(byId([unit({ id: "r" })]))).toEqual([]);
  });
  it("fails with zero roots", () => {
    expect(checkR7(byId([unit({ id: "r", parent: "x" })])).length).toBe(1);
  });
  it("fails with two roots", () => {
    expect(
      checkR7(byId([unit({ id: "r1" }), unit({ id: "r2" })])).length
    ).toBe(1);
  });
});

describe("verifyAll integration", () => {
  it("returns ok on a clean tiny tree", () => {
    const root = unit({
      id: "root",
      type: "method",
      defines_symbols: ["x"],
      folder: "/r/root",
    });
    const child = unit({
      id: "child",
      type: "method",
      parent: "root",
      explains_parent: "x",
      requires: ["root"],
      folder: "/r/root/child",
    });
    const r = verifyAll([root, child]);
    expect(r.ok).toBe(true);
    expect(r.order).toEqual(["root", "child"]);
  });

  it("aggregates errors", () => {
    const a = unit({ id: "a", requires: ["ghost"] });
    const r = verifyAll([a]);
    expect(r.ok).toBe(false);
    expect(r.errors.some((e) => e.rule === "R1_require_resolves")).toBe(true);
  });
});
