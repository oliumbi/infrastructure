#!/usr/bin/env node
/**
 * Workspace bootstrap help for OliUmbi sibling checkouts.
 *
 * Checks for sibling repos next to infrastructure, optionally clones missing
 * ones from GitHub with --clone, and copies .env.local.example to .env.local
 * when the local env file is absent. Zero dependencies.
 *
 * Usage: node scripts/bootstrap.mjs [--clone]
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspace = path.resolve(root, "..");
const clone = process.argv.includes("--clone");
const repos = [
  { name: "platform", required: true },
  { name: "web", required: true },
  { name: "standards", required: true },
  { name: "design", required: false },
  { name: "study", required: false },
  { name: "cv", required: false },
];

let missingRequired = 0;
for (const repo of repos) {
  const target = path.join(workspace, repo.name);
  if (existsSync(target)) {
    console.log(`ok   ../${repo.name}`);
    continue;
  }
  const url = `https://github.com/OliUmbi/${repo.name}.git`;
  if (!clone) {
    if (repo.required) missingRequired += 1;
    console.error(`MISSING ../${repo.name}  git clone ${url} ${repo.name}${repo.required ? "" : " (optional)"}`);
    continue;
  }
  const result = spawnSync("git", ["clone", url, target], { stdio: "inherit" });
  if (result.status !== 0) {
    console.error(`clone failed for ${url}`);
    process.exit(1);
  }
}

const envExample = path.join(root, ".env.local.example");
const envLocal = path.join(root, ".env.local");
if (!existsSync(envLocal) && existsSync(envExample)) {
  copyFileSync(envExample, envLocal);
  console.log("created .env.local from .env.local.example");
} else if (existsSync(envLocal)) {
  console.log("ok   .env.local");
}

console.log("\nNext: node scripts/workspace-check.mjs && docker compose -f compose.local.yaml --env-file .env.local up -d --build && node scripts/smoke.mjs && node scripts/browser-smoke.mjs");
if (missingRequired && !clone) {
  console.error("\nRequired siblings are missing; rerun with --clone or clone them beside infrastructure.");
  process.exit(1);
}
