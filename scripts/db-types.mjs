#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";

const useLocal = process.argv.includes("--local");
const args = [
  "supabase",
  "gen",
  "types",
  "typescript",
  useLocal ? "--local" : "--linked",
  "--schema",
  "public",
];

const result = spawnSync("npx", args, {
  encoding: "utf8",
  shell: process.platform === "win32",
});

if (result.status !== 0) {
  console.error(
    "No se pudieron generar los tipos desde Supabase. Asegurate de tener un proyecto enlazado (`npx supabase link`) o Docker local (`npm run db:types -- --local`)."
  );
  if (result.stderr) {
    console.error(result.stderr.trim());
  }
  process.exit(result.status ?? 1);
}

const outPath = path.resolve(import.meta.dirname, "../src/types/database.ts");
writeFileSync(outPath, result.stdout, "utf8");
console.log(`Tipos actualizados en ${outPath}`);
