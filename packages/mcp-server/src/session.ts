/**
 * In-memory session shared by all MCP tools.
 *
 * Holds:
 *   - source paper path + parsed AST + chunks
 *   - output units root directory
 *   - cache instance
 *   - id->parent map maintained as units are written
 *
 * A session is created once per server process; the orchestrator (Claude)
 * receives chunked context via `get_ast` and writes units via `write_unit`.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  JsonCache,
  chunkDocument,
  parseLatex,
  readAllUnits,
  type Chunk,
  type DocumentNode,
} from "@known-tree/core";

export interface SessionConfig {
  /** path to source paper.tex */
  paperPath: string;
  /** directory to write units/ folders into */
  unitsDir: string;
  /** directory for cache JSON */
  cacheDir: string;
  /** model identifier (used as cache key component) */
  model: string;
}

export class Session {
  readonly cache: JsonCache;
  private _doc: DocumentNode | null = null;
  private _chunks: Chunk[] = [];
  private _idToParent = new Map<string, string | null>();

  constructor(readonly cfg: SessionConfig) {
    this.cache = new JsonCache(cfg.cacheDir);
  }

  async loadPaper(): Promise<void> {
    const src = await readFile(this.cfg.paperPath, "utf8");
    this._doc = parseLatex(src);
    this._chunks = chunkDocument(this._doc);
  }

  get document(): DocumentNode {
    if (!this._doc) throw new Error("session.loadPaper() not called");
    return this._doc;
  }

  get chunks(): Chunk[] {
    return this._chunks;
  }

  get idToParent(): Map<string, string | null> {
    return this._idToParent;
  }

  /** Read on-disk units (also refreshes idToParent map). */
  async refreshUnits() {
    const units = await readAllUnits(this.cfg.unitsDir);
    this._idToParent.clear();
    for (const u of units) this._idToParent.set(u.id, u.parent);
    return units;
  }

  treeJsonPath(): string {
    return join(this.cfg.unitsDir, "tree.json");
  }
}
