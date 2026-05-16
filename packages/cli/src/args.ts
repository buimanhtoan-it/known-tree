/**
 * Tiny zero-dep arg parser sufficient for `kt`.
 * Supports:
 *   kt <subcommand> [positional...] [--flag value] [-f value]
 */
export interface ParsedArgs {
  subcommand: string;
  positional: string[];
  flags: Record<string, string>;
}

export function parseArgv(argv: string[]): ParsedArgs {
  const out: ParsedArgs = { subcommand: "help", positional: [], flags: {} };
  if (argv.length === 0) return out;
  out.subcommand = argv[0];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("-")) {
        out.flags[key] = next;
        i++;
      } else {
        out.flags[key] = "true";
      }
    } else if (a.startsWith("-") && a.length === 2) {
      const key = a.slice(1);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("-")) {
        out.flags[key] = next;
        i++;
      } else {
        out.flags[key] = "true";
      }
    } else {
      out.positional.push(a);
    }
  }
  return out;
}
