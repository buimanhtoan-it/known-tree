/**
 * Content-addressed cache for LLM extractor responses.
 *
 * Key = sha256(model + prompt_template + ast_chunk)
 * Stored at `<cacheDir>/<key>.json`.
 *
 * The cache lets us re-run the pipeline deterministically: if we have a
 * cached output for the exact inputs, we never hit the model again. This
 * underpins the "cache test" acceptance criterion.
 */
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "./hash.js";
import { unitHashInput } from "./schema.js";

export interface CacheKeyInput {
  model: string;
  prompt_template: string;
  ast_chunk: string;
}

export class JsonCache {
  constructor(private readonly dir: string) {}

  key(input: CacheKeyInput): string {
    return sha256(unitHashInput(input));
  }

  async get<T>(input: CacheKeyInput): Promise<T | null> {
    const k = this.key(input);
    const path = join(this.dir, `${k}.json`);
    try {
      const buf = await readFile(path, "utf8");
      return JSON.parse(buf) as T;
    } catch {
      return null;
    }
  }

  async set<T>(input: CacheKeyInput, value: T): Promise<string> {
    const k = this.key(input);
    await mkdir(this.dir, { recursive: true });
    const path = join(this.dir, `${k}.json`);
    await writeFile(path, JSON.stringify(value, null, 2), "utf8");
    return k;
  }

  async has(input: CacheKeyInput): Promise<boolean> {
    const k = this.key(input);
    try {
      const s = await stat(join(this.dir, `${k}.json`));
      return s.isFile();
    } catch {
      return false;
    }
  }
}
