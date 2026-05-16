import { describe, expect, it } from "vitest";
import { UnitDraftSchema, wordCount } from "./schema.js";

const valid = {
  id: "gradient_descent",
  type: "method" as const,
  parent: "optimization",
  children: [],
  requires: ["gradient"],
  defines_symbols: ["theta", "eta"],
  explains_parent:
    "Gradient descent is a primitive optimization algorithm; it justifies why optimization needs differentiability.",
  source_span: { file: "paper.tex", start: 0, end: 100 },
  hash: "deadbeef",
  body_markdown: "Move parameters in the direction of the negative gradient.",
  equations_tex: "",
  cites: [],
};

describe("UnitDraftSchema", () => {
  it("accepts a well-formed unit", () => {
    expect(() => UnitDraftSchema.parse(valid)).not.toThrow();
  });

  it("rejects ids with uppercase or starting digit", () => {
    expect(() =>
      UnitDraftSchema.parse({ ...valid, id: "Gradient" })
    ).toThrow();
    expect(() =>
      UnitDraftSchema.parse({ ...valid, id: "2gradient" })
    ).toThrow();
  });

  it("rejects id == parent", () => {
    expect(() =>
      UnitDraftSchema.parse({ ...valid, parent: valid.id })
    ).toThrow(/parent/);
  });

  it("rejects requires containing self", () => {
    expect(() =>
      UnitDraftSchema.parse({ ...valid, requires: [valid.id] })
    ).toThrow(/requires/);
  });

  it("rejects body_markdown over 300 words", () => {
    const big = Array(310).fill("word").join(" ");
    expect(() =>
      UnitDraftSchema.parse({ ...valid, body_markdown: big })
    ).toThrow(/300 words/);
  });

  it("rejects explains_parent over 240 chars", () => {
    const big = "x".repeat(241);
    expect(() =>
      UnitDraftSchema.parse({ ...valid, explains_parent: big })
    ).toThrow();
  });
});

describe("wordCount", () => {
  it("counts plain words", () => {
    expect(wordCount("one two three")).toBe(3);
  });
  it("ignores math and code blocks", () => {
    expect(wordCount("hello $x = y$ world")).toBe(2);
    expect(wordCount("alpha ```ts\nlet a=1;\n``` beta")).toBe(2);
  });
});
