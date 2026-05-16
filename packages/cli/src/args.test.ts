import { describe, expect, it } from "vitest";
import { parseArgv } from "./args.js";

describe("parseArgv", () => {
  it("returns help for empty", () => {
    expect(parseArgv([])).toEqual({
      subcommand: "help",
      positional: [],
      flags: {},
    });
  });
  it("parses positional and long flag", () => {
    expect(parseArgv(["parse", "x.tex", "--out", "y.json"])).toEqual({
      subcommand: "parse",
      positional: ["x.tex"],
      flags: { out: "y.json" },
    });
  });
  it("parses short flag", () => {
    expect(parseArgv(["parse", "x.tex", "-o", "y.json"]).flags).toEqual({
      o: "y.json",
    });
  });
  it("handles boolean flag", () => {
    expect(parseArgv(["compile", "x.tex", "--clean"]).flags).toEqual({
      clean: "true",
    });
  });
});
