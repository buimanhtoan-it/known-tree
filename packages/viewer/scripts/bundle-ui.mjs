/**
 * Build step: copy ui/* into dist/ui/ so the published package contains
 * the static assets next to the compiled server code.
 *
 * We deliberately do NOT inline the UI into TypeScript source: the .ts
 * imports become awkward and editors lose syntax highlighting. Reading
 * from disk at runtime is fine because dist/ui ships in the npm tarball.
 */
import { cpSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const src = resolve(root, "ui");
const dst = resolve(root, "dist/ui");

mkdirSync(dst, { recursive: true });
cpSync(src, dst, { recursive: true });
console.log(`copied ui -> ${dst}`);
