#!/usr/bin/env node
import { parseArgv } from "./args.js";
import {
  cmdCompile,
  cmdHelp,
  cmdMcp,
  cmdParse,
  cmdVerify,
  cmdView,
  defaultIo,
} from "./commands.js";

async function main(): Promise<void> {
  const io = defaultIo();
  const args = parseArgv(process.argv.slice(2));
  let code = 0;
  switch (args.subcommand) {
    case "parse": {
      const input = args.positional[0];
      if (!input) {
        io.stderr("kt parse requires a path argument\n");
        process.exit(2);
      }
      code = await cmdParse(input, args.flags["o"] ?? args.flags["out"], io);
      break;
    }
    case "compile": {
      const input = args.positional[0];
      if (!input) {
        io.stderr("kt compile requires a paper.tex path\n");
        process.exit(2);
      }
      const out = args.flags["out"] ?? "./units";
      const clean = args.flags["clean"] === "true";
      const model = args.flags["model"] ?? "rule-based";
      const r = await cmdCompile(
        { paperPath: input, unitsDir: out, clean, model },
        io
      );
      code = r.code;
      break;
    }
    case "verify": {
      const dir = args.positional[0];
      if (!dir) {
        io.stderr("kt verify requires a units directory\n");
        process.exit(2);
      }
      code = await cmdVerify(dir, io);
      break;
    }
    case "view": {
      const dir = args.positional[0];
      if (!dir) {
        io.stderr("kt view requires a units directory\n");
        process.exit(2);
      }
      const port = args.flags["port"] ? Number(args.flags["port"]) : undefined;
      const host = args.flags["host"];
      const open = args.flags["open"] === "true";
      code = await cmdView({ unitsDir: dir, port, host, open }, io);
      break;
    }
    case "mcp": {
      const paper =
        args.flags["paper"] ??
        process.env["KT_PAPER"] ??
        args.positional[0];
      if (!paper) {
        io.stderr("kt mcp requires --paper or KT_PAPER env var\n");
        process.exit(2);
      }
      const units =
        args.flags["units"] ?? process.env["KT_UNITS"] ?? "./units";
      const cache =
        args.flags["cache"] ?? process.env["KT_CACHE"] ?? "./.cache";
      const model =
        args.flags["model"] ?? process.env["KT_MODEL"] ?? "unspecified";
      code = await cmdMcp(paper, units, cache, model, io);
      break;
    }
    case "help":
    case "--help":
    case "-h":
      code = cmdHelp(io);
      break;
    default:
      io.stderr(`unknown subcommand: ${args.subcommand}\n`);
      cmdHelp(io);
      code = 2;
  }
  process.exit(code);
}

main().catch((e) => {
  process.stderr.write(`kt: ${(e as Error).message}\n`);
  process.exit(1);
});
