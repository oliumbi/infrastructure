#!/usr/bin/env node
/**
 * Workspace baseline check for OliUmbi sibling checkouts.
 *
 * Verifies that required repos/files exist, that the checked-in platform
 * OpenAPI spec and its web client copy match, and (when Docker is available)
 * that the local compose configuration renders.
 *
 * Usage: node scripts/workspace-check.mjs
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runOpenApiCompat } from "./openapi-compat.mjs";
import { checkOperations } from "./ops-check.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspace = path.resolve(root, "..");
const failures = [];
const warnings = [];

function ok(message) {
  console.log(`ok   ${message}`);
}
function fail(message) {
  failures.push(message);
  console.error(`FAIL ${message}`);
}
function warn(message) {
  warnings.push(message);
  console.warn(`warn ${message}`);
}

const requiredRepos = ["platform", "web"];
const optionalRepos = ["standards", "design", "study", "cv", "apps"];
for (const repo of requiredRepos) {
  if (existsSync(path.join(workspace, repo))) ok(`sibling repo ../${repo}`);
  else fail(`missing sibling repo ../${repo} (clone OliUmbi/${repo} next to infrastructure)`);
}
for (const repo of optionalRepos) {
  if (!existsSync(path.join(workspace, repo))) warn(`optional sibling repo ../${repo} not present`);
}

for (const rel of ["compose.local.yaml", ".env.local.example"]) {
  if (existsSync(path.join(root, rel))) ok(`file ${rel}`);
  else fail(`missing ${rel} in infrastructure`);
}
if (existsSync(root) && !existsSync(path.join(root, ".env.local"))) {
  warn("missing .env.local (copy .env.local.example; compose uses example for this check)");
}

const platformSpecPath = path.join(workspace, "platform", "openapi", "openapi-v1.json");
const webSpecPath = path.join(workspace, "web", "packages", "platform-client", "openapi-v1.json");
if (existsSync(platformSpecPath) && existsSync(webSpecPath)) {
  try {
    const platformSpec = JSON.parse(readFileSync(platformSpecPath, "utf8"));
    const webSpec = JSON.parse(readFileSync(webSpecPath, "utf8"));
    if (isDeepStrictEqual(platformSpec, webSpec)) {
      ok("OpenAPI contract mirror matches platform/openapi/openapi-v1.json");
    } else {
      fail(
        "OpenAPI contract mirror drift: copy platform/openapi/openapi-v1.json to web/packages/platform-client/openapi-v1.json and run `pnpm --filter @oliumbi/platform-client generate` in web",
      );
    }
  } catch (error) {
    fail(`could not parse OpenAPI contract: ${error instanceof Error ? error.message : String(error)}`);
  }
} else {
  fail(`missing OpenAPI contract file(s): ${path.relative(workspace, platformSpecPath)} / ${path.relative(workspace, webSpecPath)}`);
}

if (existsSync(platformSpecPath)) {
  try {
    const compat = runOpenApiCompat({
      repo: path.join(workspace, "platform"),
      current: platformSpecPath,
    });
    if (compat.changes.length === 0) {
      ok(`OpenAPI structurally compatible with ${compat.baseSource}`);
    } else {
      for (const change of compat.changes) {
        fail(`OpenAPI breaking change at ${change.location}: ${change.message} (vs ${compat.baseSource})`);
      }
    }
  } catch (error) {
    fail(`OpenAPI structural compatibility check failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const designLockRepos = ["web", "study", "cv"];
const designPackage = path.join(workspace, "design", "package.json");
if (existsSync(designPackage)) {
  const designVersion = JSON.parse(readFileSync(designPackage, "utf8")).version;
  for (const repo of designLockRepos) {
    const repoRoot = path.join(workspace, repo);
    if (!existsSync(repoRoot)) continue;
    const lockPath = path.join(repoRoot, "design.lock.json");
    if (!existsSync(lockPath)) {
      fail(`${repo} missing design.lock.json pinning design.oliumbi v${designVersion}`);
      continue;
    }
    try {
      const lock = JSON.parse(readFileSync(lockPath, "utf8"));
      if (lock.design !== "design.oliumbi") fail(`${repo}/design.lock.json must name design.oliumbi`);
      else if (lock.version !== designVersion) fail(`${repo}/design.lock.json pins v${lock.version} but sibling design is v${designVersion}`);
      else if (lock.ref !== `v${designVersion}`) fail(`${repo}/design.lock.json ref must be v${designVersion}`);
      else ok(`${repo} design.lock.json pins design.oliumbi v${designVersion}`);
    } catch (error) {
      fail(`${repo}/design.lock.json could not be parsed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

if (existsSync(path.join(workspace, "web", "packages", "platform-client", "src", "schema.d.ts"))) {
  ok("web generated OpenAPI types are present");
} else {
  fail("web/packages/platform-client/src/schema.d.ts is missing");
}

const docsRepos = ["platform", "web", "standards", "design", "study", "cv"];
for (const repo of docsRepos) {
  const repoRoot = path.join(workspace, repo);
  if (!existsSync(repoRoot)) continue;
  const requiredDocs = ["README.md", "AGENTS.md", "documentation/README.md"];
  for (const rel of requiredDocs) {
    if (!existsSync(path.join(repoRoot, rel))) fail(`${repo} missing ${rel}`);
  }
  if (existsSync(path.join(repoRoot, "docs"))) fail(`${repo} still has docs/; standard layout is documentation/`);
  ok(`${repo} documentation basics present`);
}
for (const repo of ["platform", "web", "standards", "infrastructure", "design"]) {
  const repoRoot = path.join(workspace, repo);
  if (!existsSync(repoRoot)) continue;
  if (!existsSync(path.join(repoRoot, "LICENSE"))) fail(`${repo} missing MIT LICENSE`);
}
if (existsSync(path.join(root, "LICENSE"))) ok("infrastructure LICENSE present");
for (const repo of ["study", "cv"]) {
  if (!existsSync(path.join(workspace, repo))) continue;
  if (existsSync(path.join(workspace, repo, "LICENSE"))) warn(`${repo} has LICENSE but is currently private/all-rights by policy`);
}

const dashboardPath = path.join(
  root,
  "monitoring",
  "grafana",
  "provisioning",
  "dashboards",
  "oliumbi-overview.json",
);
if (!existsSync(dashboardPath)) {
  fail("missing consolidated Grafana dashboard monitoring/grafana/provisioning/dashboards/oliumbi-overview.json");
} else {
  try {
    const dashboard = JSON.parse(readFileSync(dashboardPath, "utf8"));
    const ids = new Set();
    const problems = [];
    if (dashboard.uid !== "oliumbi-overview") problems.push("uid must be oliumbi-overview");
    if (dashboard.editable !== false) problems.push("editable must be false");
    for (const panel of dashboard.panels ?? []) {
      if (ids.has(panel.id)) problems.push(`duplicate panel id ${panel.id}`);
      ids.add(panel.id);
      const grid = panel.gridPos ?? {};
      if (
        !Number.isInteger(grid.x) ||
        !Number.isInteger(grid.y) ||
        !Number.isInteger(grid.w) ||
        !Number.isInteger(grid.h) ||
        grid.x < 0 ||
        grid.y < 0 ||
        grid.w < 1 ||
        grid.h < 1 ||
        grid.x + grid.w > 24
      ) {
        problems.push(`invalid gridPos on ${panel.title ?? panel.id}`);
      }
      if (panel.type !== "row") {
        if (!Array.isArray(panel.targets) || panel.targets.length === 0) {
          problems.push(`missing targets on ${panel.title ?? panel.id}`);
        } else if (panel.targets.some((target) => typeof target.expr !== "string" || target.expr.trim() === "")) {
          problems.push(`empty query on ${panel.title ?? panel.id}`);
        }
      }
    }
    const expressions = (dashboard.panels ?? [])
      .flatMap((panel) => panel.targets ?? [])
      .map((target) => target.expr ?? "")
      .join("\n");
    for (const metric of [
      "platform_retention_last_success_timestamp_seconds",
      "platform_retention_failures_total",
      "messaging_messages",
      "probe_success",
    ]) {
      if (!expressions.includes(metric)) problems.push(`missing metric ${metric}`);
    }
    if (problems.length) fail(`Grafana dashboard invalid: ${problems.join("; ")}`);
    else ok(`consolidated Grafana dashboard valid (${dashboard.panels.length} panels)`);
  } catch (error) {
    fail(`could not parse Grafana dashboard: ${error instanceof Error ? error.message : String(error)}`);
  }
}

const operations = checkOperations();
for (const message of operations.ok) ok(message);
for (const message of operations.failures) fail(message);

if (process.argv.includes("--skip-docker")) {
  warn("skipped docker compose config (--skip-docker)");
} else {
  const docker = spawnSync("docker", ["compose", "version"], { encoding: "utf8" });
  if (docker.error || docker.status !== 0) {
    warn("docker compose not available; skipped compose config check");
  } else {
    const config = spawnSync(
      "docker",
      ["compose", "-f", path.join(root, "compose.local.yaml"), "--env-file", path.join(root, ".env.local.example"), "config"],
      { cwd: root, encoding: "utf8" },
    );
    if (config.status === 0) {
      ok("docker compose config renders (.env.local.example)");
    } else {
      fail(`docker compose config failed: ${(config.stderr || config.stdout || "").trim().split("\n").slice(0, 3).join(" | ")}`);
    }
  }
}

if (warnings.length) console.log(`\nWorkspace check finished with ${warnings.length} warning(s), ${failures.length} failure(s).`);
else if (failures.length === 0) console.log("\nWorkspace check passed.");
if (failures.length) process.exit(1);
