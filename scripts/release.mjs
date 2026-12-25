#!/usr/bin/env node
/**
 * Environment release manifest validation.
 *
 * An environment manifest pins the exact platform, web and edge image
 * references for one environment. Immutable vMAJOR.MINOR.PATCH tags are the
 * rollback contract; mutable tags (latest, branches, date tags) are rejected.
 *
 * Usage:
 *   node scripts/release.mjs check [manifest ...]
 *   node scripts/release.mjs plan --environment production
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const EXPECTED = {
  platform: { repo: "platform", group: "platform" },
  studio: { repo: "web-studio", group: "web" },
  jublawoma: { repo: "web-jublawoma", group: "web" },
  unclet: { repo: "web-unclet", group: "web" },
  zelglihof: { repo: "web-zelglihof", group: "web" },
  oliumbi: { repo: "web-oliumbi", group: "web" },
  caddy: { repo: "infrastructure-caddy", group: "infrastructure" },
};
const GROUPS = ["platform", "web", "infrastructure"];
const SEMVER = /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
const REGISTRY = "ghcr.io/oliumbi";

export function validateManifest(manifest, source = "manifest") {
  const problems = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return [`${source}: not a JSON object`];
  }
  if (manifest.schemaVersion !== 1) problems.push(`${source}: schemaVersion must be 1`);
  if (typeof manifest.environment !== "string" || !/^[a-z][a-z0-9-]*$/.test(manifest.environment)) {
    problems.push(`${source}: environment must be a lowercase name`);
  }
  if (!manifest.release || typeof manifest.release !== "object") {
    problems.push(`${source}: missing release object`);
  } else {
    for (const group of GROUPS) {
      if (!SEMVER.test(manifest.release[group] ?? "")) {
        problems.push(`${source}: release.${group} must be vMAJOR.MINOR.PATCH`);
      }
    }
    for (const key of Object.keys(manifest.release)) {
      if (!GROUPS.includes(key)) problems.push(`${source}: unknown release field ${key}`);
    }
  }
  if (!manifest.images || typeof manifest.images !== "object") {
    problems.push(`${source}: missing images object`);
  } else {
    for (const [key, wanted] of Object.entries(EXPECTED)) {
      const ref = manifest.images[key];
      if (typeof ref !== "string") {
        problems.push(`${source}: images.${key} is missing`);
        continue;
      }
      const match = ref.match(new RegExp(`^${REGISTRY.replaceAll(".", "\\.")}/${wanted.repo}:(v\\d+\\.\\d+\\.\\d+)$`));
      if (!match) {
        problems.push(`${source}: images.${key} must be ${REGISTRY}/${wanted.repo}:vMAJOR.MINOR.PATCH (got ${ref})`);
        continue;
      }
      const tag = match[1];
      const releaseVersion = manifest.release?.[wanted.group];
      if (releaseVersion && tag !== releaseVersion) {
        problems.push(`${source}: images.${key} tag ${tag} does not match release.${wanted.group} ${releaseVersion}`);
      }
    }
    for (const key of Object.keys(manifest.images)) {
      if (!(key in EXPECTED)) problems.push(`${source}: unknown image key ${key}`);
    }
  }
  return problems;
}

export function loadManifest(file) {
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  return { manifest, problems: validateManifest(manifest, path.relative(root, file)) };
}

export function checkManifests(args = process.argv.slice(2)) {
  const files =
    args.length > 0
      ? args
      : readdirSync(path.join(root, "environments"))
          .filter((name) => name.endsWith(".json"))
          .sort()
          .map((name) => path.join(root, "environments", name));
  const problems = [];
  for (const file of files) {
    try {
      const result = loadManifest(file);
      problems.push(...result.problems);
      if (result.problems.length === 0) {
        console.log(
          `ok   ${path.relative(root, file)} pins ${result.manifest.release.platform}/${result.manifest.release.web}/${result.manifest.release.infrastructure}`,
        );
      }
    } catch (error) {
      problems.push(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (problems.length) {
    for (const problem of problems) console.error(`FAIL ${problem}`);
    console.error(`\nRelease manifest check failed: ${problems.length} problem(s).`);
    process.exit(1);
  }
}

export function plan(environment) {
  const file = path.join(root, "environments", `${environment}.json`);
  const { manifest, problems } = loadManifest(file);
  if (problems.length) throw new Error(problems.join("; "));
  return [
    `Release ${manifest.environment}: platform=${manifest.release.platform} web=${manifest.release.web} infrastructure=${manifest.release.infrastructure}`,
    `Deploy:   ansible-playbook -i ansible/inventory.yml ansible/playbooks/deploy.yml -e environment=${manifest.environment}`,
    `Rehearse: ansible-playbook -i ansible/inventory-test.yml ansible/playbooks/site.yml -e environment=test`,
    `Rollback: ansible-playbook ansible/playbooks/rollback.yml`,
  ].join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "check") {
    checkManifests(rest);
  } else if (command === "plan") {
    const index = rest.indexOf("--environment");
    const environment = index >= 0 ? rest[index + 1] : "production";
    if (!environment) {
      console.error("usage: node scripts/release.mjs plan --environment <name>");
      process.exit(2);
    }
    console.log(plan(environment));
  } else {
    console.error("usage: node scripts/release.mjs check [manifest ...] | plan --environment <name>");
    process.exit(2);
  }
}
