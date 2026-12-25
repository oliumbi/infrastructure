#!/usr/bin/env node
/**
 * Render the Quadlet unit templates into a directory with sample values so CI
 * can run podman-system-generator offline. This is validation only; production
 * rendering is done by ansible from the vault + environment manifest.
 *
 * Usage: node scripts/render-units.mjs <output-dir> [environment]
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [outDir, environment = "production"] = process.argv.slice(2);
if (!outDir) {
  console.error("usage: node scripts/render-units.mjs <output-dir> [environment]");
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(path.join(root, "environments", `${environment}.json`), "utf8"));
const values = {
  ...Object.fromEntries(Object.entries(manifest.images).map(([key, value]) => [`images.${key}`, value])),
  monitoring_bind: "127.0.0.1",
  vault_postgres_migrator_user: "apps_migrator",
  vault_postgres_db: "apps",
};
const pattern = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;

function render(text, file) {
  return text.replace(pattern, (match, key) => {
    if (!(key in values)) throw new Error(`${file}: unresolved placeholder ${match}`);
    return values[key];
  });
}

mkdirSync(outDir, { recursive: true });
const unitsDir = path.join(root, "units");
for (const name of readdirSync(unitsDir).filter((file) => /\.(container|network|volume)$/.test(file))) {
  const source = readFileSync(path.join(unitsDir, name), "utf8");
  writeFileSync(path.join(outDir, name), render(source, name));
  console.log(`rendered ${name}`);
}
