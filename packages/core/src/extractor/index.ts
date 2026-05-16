/**
 * Extractor interface.
 *
 * An extractor consumes the chunked AST and emits a list of UnitDraft
 * objects (one per chunk it chooses to materialize). The v0.1 LLM
 * extractor will live in @known-tree/mcp-server (it is the orchestrator's
 * responsibility). For tests and the golden fixture we ship a
 * deterministic `RuleBasedExtractor` so the pipeline is runnable without
 * an LLM.
 */
import type { UnitDraft } from "../schema.js";
import type { Chunk } from "../parser/chunker.js";

export interface Extractor {
  extract(chunks: Chunk[], source: string): UnitDraft[];
}

export { RuleBasedExtractor } from "./rule-based.js";
