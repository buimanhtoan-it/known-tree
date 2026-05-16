/**
 * Round-trip Markdown <-> meta.json fields.
 *
 * Format of node.md:
 *
 * ```md
 * ---
 * id: <id>
 * type: <type>
 * parent: <parent or null>
 * explains_parent: |
 *   ...
 * requires: [a, b]
 * defines_symbols: ["x", "\\theta"]
 * ---
 *
 * # <Human title derived from id>
 *
 * <body_markdown>
 * ```
 *
 * The frontmatter mirrors a subset of meta.json so that node.md is human
 * editable and `meta.json` can be regenerated from it (round-trip test
 * `node.md <-> meta.json`).
 */
import type { UnitDraft } from "../schema.js";

const FM_FIELDS = [
  "id",
  "type",
  "parent",
  "explains_parent",
  "requires",
  "defines_symbols",
] as const;

export function unitToMarkdown(u: UnitDraft): string {
  const fm: string[] = ["---"];
  for (const k of FM_FIELDS) {
    const v = (u as Record<string, unknown>)[k];
    if (k === "explains_parent" && typeof v === "string") {
      fm.push(`${k}: ${jsonScalar(v)}`);
    } else if (Array.isArray(v)) {
      fm.push(`${k}: ${JSON.stringify(v)}`);
    } else if (v === null) {
      fm.push(`${k}: null`);
    } else {
      fm.push(`${k}: ${jsonScalar(String(v))}`);
    }
  }
  fm.push("---", "");
  const title = humanTitle(u.id);
  return `${fm.join("\n")}\n# ${title}\n\n${u.body_markdown.trimEnd()}\n`;
}

export interface ParsedMd {
  frontmatter: Partial<UnitDraft>;
  body: string;
}

export function parseMarkdown(src: string): ParsedMd {
  const m = src.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { frontmatter: {}, body: src };
  const fm = parseFrontmatter(m[1]);
  let body = m[2];
  // Drop the first `# Title\n\n` produced by unitToMarkdown if present.
  body = body.replace(/^\s*#[^\n]*\n+/, "");
  return { frontmatter: fm, body: body.trimEnd() };
}

function parseFrontmatter(s: string): Partial<UnitDraft> {
  const out: Record<string, unknown> = {};
  for (const line of s.split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const raw = line.slice(idx + 1).trim();
    if (raw === "null") {
      out[key] = null;
      continue;
    }
    if (raw.startsWith("[")) {
      try {
        out[key] = JSON.parse(raw);
      } catch {
        out[key] = [];
      }
      continue;
    }
    if (raw.startsWith('"')) {
      try {
        out[key] = JSON.parse(raw);
      } catch {
        out[key] = raw;
      }
      continue;
    }
    out[key] = raw;
  }
  return out as Partial<UnitDraft>;
}

function jsonScalar(s: string): string {
  // Always quote strings to keep parser simple (no YAML multiline subtlety).
  return JSON.stringify(s);
}

function humanTitle(id: string): string {
  return id
    .split("_")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}
