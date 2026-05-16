#!/usr/bin/env node
import { configFromEnv, createServer } from "./server.js";
import { runStdio } from "./stdio.js";

async function main() {
  const cfg = configFromEnv();
  const { server } = await createServer(cfg);
  await runStdio(server);
}

main().catch((e) => {
  process.stderr.write(`known-tree-mcp: ${(e as Error).message}\n`);
  process.exit(1);
});
