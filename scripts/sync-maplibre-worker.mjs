import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const source = path.join(
  process.cwd(),
  "node_modules",
  "maplibre-gl",
  "dist",
  "maplibre-gl-worker.mjs"
);
const targetDir = path.join(process.cwd(), "public");
const target = path.join(targetDir, "maplibre-gl-worker.js");

if (!existsSync(source)) {
  console.error(`No se encontró el worker de MapLibre en ${source}`);
  process.exit(1);
}

mkdirSync(targetDir, { recursive: true });
copyFileSync(source, target);
console.log(`Worker de MapLibre sincronizado en ${target}`);
