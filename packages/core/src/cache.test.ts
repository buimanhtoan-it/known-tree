import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JsonCache } from "./cache.js";

describe("JsonCache", () => {
  it("returns null then hits after set", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kt-cache-"));
    try {
      const c = new JsonCache(dir);
      const input = {
        model: "claude-x",
        prompt_template: "v1",
        ast_chunk: "chunk-a",
      };
      expect(await c.get(input)).toBeNull();
      await c.set(input, { hello: "world" });
      const got = await c.get<{ hello: string }>(input);
      expect(got?.hello).toBe("world");
      expect(await c.has(input)).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("produces stable keys for same input", async () => {
    const dir = await mkdtemp(join(tmpdir(), "kt-cache-"));
    try {
      const c = new JsonCache(dir);
      const k1 = c.key({ model: "m", prompt_template: "p", ast_chunk: "c" });
      const k2 = c.key({ model: "m", prompt_template: "p", ast_chunk: "c" });
      expect(k1).toBe(k2);
      expect(k1.length).toBe(64);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("produces different keys for different chunks", () => {
    const c = new JsonCache("/tmp");
    const k1 = c.key({ model: "m", prompt_template: "p", ast_chunk: "a" });
    const k2 = c.key({ model: "m", prompt_template: "p", ast_chunk: "b" });
    expect(k1).not.toBe(k2);
  });
});
