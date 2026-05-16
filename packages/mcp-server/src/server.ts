/**
 * Wires the 6 tools into the RPC server.
 *
 * Use createServer({...}) to get a configured RpcServer plus the Session
 * it operates on. Callers (bin.ts, tests) drive the server by feeding
 * JsonRpcRequest objects to server.handle().
 */
import { z } from "zod";
import { RpcServer } from "./rpc.js";
import { Session, type SessionConfig } from "./session.js";
import {
  GetAstArgs,
  ListUnitsArgs,
  ProposeUnitArgs,
  WriteUnitArgs,
  VerifyAllArgs,
  FinishArgs,
  get_ast,
  list_units,
  propose_unit,
  write_unit,
  verify_all_tool,
  finish,
} from "./tools.js";

export interface CreateServerOpts extends SessionConfig {}

export async function createServer(opts: CreateServerOpts): Promise<{
  server: RpcServer;
  session: Session;
}> {
  const session = new Session(opts);
  await session.loadPaper();

  const server = new RpcServer({
    name: "known-tree",
    version: "0.1.1",
  });

  server.register({
    name: "get_ast",
    description:
      "Return AST chunks for the loaded paper. Optionally filter to a section_id (returns that section plus its direct children). Use this to gather context before proposing units.",
    args: GetAstArgs,
    handle: async (a) => get_ast(session, a),
  });

  server.register({
    name: "list_units",
    description:
      "Read all units currently written on disk under units/. Use this to know what already exists before proposing or writing new ones.",
    args: ListUnitsArgs,
    handle: async () => list_units(session),
  });

  server.register({
    name: "propose_unit",
    description:
      "Dry-run validate a unit draft against schema + cross-unit existence checks. Does NOT write to disk. Use this to iterate on a draft cheaply.",
    args: ProposeUnitArgs,
    handle: async (a) => propose_unit(session, a),
  });

  server.register({
    name: "write_unit",
    description:
      "Persist a unit to disk (node.md + meta.json + optional equations.tex) and run incremental verify_all. Returns the folder path and any rule violations introduced by this write.",
    args: WriteUnitArgs,
    handle: async (a) => write_unit(session, a),
  });

  server.register({
    name: "verify_all",
    description:
      "Run mechanical verifier (R1..R7) against current units/. Returns ok=false with structured errors if any rule fails. Loop until ok=true before calling finish.",
    args: VerifyAllArgs,
    handle: async () => verify_all_tool(session),
  });

  server.register({
    name: "finish",
    description:
      "Final verification + emit tree.json summary. Only succeeds when verify_all returns ok=true.",
    args: FinishArgs,
    handle: async () => finish(session),
  });

  return { server, session };
}

/** Helper for tests: derive default config from env. */
export function configFromEnv(env: NodeJS.ProcessEnv = process.env): SessionConfig {
  const paper = env["KT_PAPER"];
  if (!paper) throw new Error("KT_PAPER env var is required");
  const units = env["KT_UNITS"] ?? "./units";
  const cache = env["KT_CACHE"] ?? "./.cache";
  const model = env["KT_MODEL"] ?? "unspecified";
  return { paperPath: paper, unitsDir: units, cacheDir: cache, model };
}

// Re-export z for callers
export { z };
