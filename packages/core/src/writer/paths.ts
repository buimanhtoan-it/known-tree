/**
 * Disk layout helpers.
 *
 * Convention (R4 in verifier):
 *   <root>/<id_of_root_unit>/
 *      node.md
 *      meta.json
 *      [equations.tex]
 *      <id_of_child>/
 *         node.md
 *         ...
 *
 * The path of a unit is the chain of ids from root down to the unit.
 * The root unit's id is always present as the top-level folder name.
 */
import { join, normalize } from "node:path";

export function unitFolder(rootDir: string, idPath: string[]): string {
  return normalize(join(rootDir, ...idPath));
}

export function nodeMdPath(folder: string): string {
  return join(folder, "node.md");
}

export function metaJsonPath(folder: string): string {
  return join(folder, "meta.json");
}

export function equationsTexPath(folder: string): string {
  return join(folder, "equations.tex");
}
