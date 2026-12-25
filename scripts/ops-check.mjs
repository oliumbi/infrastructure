#!/usr/bin/env node
/**
 * Offline validation of the production operations configuration extracted
 * into infrastructure (Ansible, Quadlet units, Caddy, monitoring, backups and
 * environment manifests). The deeper config parsers (quadlet generator,
 * ansible syntax, promtool, Caddy build) run in CI with Docker; this check
 * catches drift and missing files without Docker.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadManifest } from "./release.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(root, rel), "utf8");

export function checkOperations() {
  const failures = [];
  const ok = [];
  const fail = (message) => failures.push(message);
  const check = (condition, message) => {
    if (!condition) fail(message);
    return condition;
  };

  const required = [
    "ansible/ansible.cfg",
    "ansible/inventory.yml",
    "ansible/group_vars/all/all.yml",
    "ansible/group_vars/all/vault.yml.example",
    "ansible/playbooks/site.yml",
    "ansible/playbooks/deploy.yml",
    "ansible/playbooks/rollback.yml",
    "ansible/playbooks/backup.yml",
    "ansible/playbooks/housekeep.yml",
    "ansible/playbooks/status.yml",
    "ansible/playbooks/logs.yml",
    "ansible/playbooks/test-host.yml",
    "ansible/playbooks/test-smoke-admin.yml",
    "ansible/roles/app/tasks/main.yml",
    "ansible/roles/app/handlers/main.yml",
    "ansible/roles/server/tasks/main.yml",
    "ansible/roles/backup/tasks/main.yml",
    "ansible/roles/housekeep/tasks/main.yml",
    "ansible/roles/dyndns/tasks/main.yml",
    "ansible/files/backup.sh",
    "ansible/files/housekeep.sh",
    "ansible/files/dyndns.sh",
    "ansible/files/restore-globals.sh",
    "ansible/files/oliumbi-backup.service",
    "ansible/files/oliumbi-backup.timer",
    "ansible/files/oliumbi-housekeep.service",
    "ansible/files/oliumbi-housekeep.timer",
    "ansible/files/oliumbi-dyndns.service",
    "ansible/files/oliumbi-dyndns.timer",
    "caddy/Caddyfile",
    "caddy/Dockerfile",
    "monitoring/prometheus.yml",
    "monitoring/alerts.yml",
    "monitoring/alertmanager.yml",
    "monitoring/blackbox.yml",
    "monitoring/grafana/provisioning/dashboards/dashboards.yml",
    "monitoring/grafana/provisioning/dashboards/oliumbi-overview.json",
    "monitoring/grafana/provisioning/datasources/prometheus.yml",
    "postgres/runtime-role.sql",
  ];
  for (const rel of required) {
    if (!existsSync(path.join(root, rel))) fail(`missing production ops file ${rel}`);
  }
  if (existsSync(path.join(root, "ansible/group_vars/all/vault.yml"))) {
    fail("ansible/group_vars/all/vault.yml must never be committed");
  }

  for (const name of ["production", "test"]) {
    const file = path.join(root, "environments", `${name}.json`);
    if (!existsSync(file)) {
      fail(`missing environment manifest environments/${name}.json`);
      continue;
    }
    const { manifest, problems } = loadManifest(file);
    for (const problem of problems) fail(problem);
    if (manifest.environment !== name) fail(`environments/${name}.json environment must be ${name}`);
  }

  const unitsDir = path.join(root, "units");
  const unitFiles = existsSync(unitsDir)
    ? readdirSync(unitsDir).filter((file) => /\.(container|network|volume)$/.test(file))
    : [];
  const expectedUnits = [
    "oliumbi-postgres.container",
    "oliumbi-migrate.container",
    "oliumbi-platform.container",
    "oliumbi-studio.container",
    "oliumbi-jublawoma.container",
    "oliumbi-unclet.container",
    "oliumbi-zelglihof.container",
    "oliumbi-oliumbi.container",
    "oliumbi-caddy.container",
    "oliumbi-prometheus.container",
    "oliumbi-alertmanager.container",
    "oliumbi-node-exporter.container",
    "oliumbi-blackbox.container",
    "oliumbi-grafana.container",
    "oliumbi-postgres-exporter.container",
    "net-platform.network",
    "net-monitor.network",
    "vol-prometheus.volume",
    "vol-grafana.volume",
  ];
  for (const name of expectedUnits) {
    if (!unitFiles.includes(name)) fail(`missing expected quadlet unit units/${name}`);
  }
  const containerNames = new Map();
  const appRole = existsSync(path.join(root, "ansible/roles/app/tasks/main.yml"))
    ? read("ansible/roles/app/tasks/main.yml")
    : "";
  for (const file of unitFiles.filter((name) => name.endsWith(".container"))) {
    const text = read(`units/${file}`);
    const image = text.match(/^Image=(.+)$/m)?.[1]?.trim() ?? "";
    const container = text.match(/^ContainerName=(.+)$/m)?.[1]?.trim() ?? "";
    const envFile = text.match(/^EnvironmentFile=\/etc\/default\/(.+)$/m)?.[1]?.trim() ?? "";
    check(Boolean(image), `units/${file}: missing Image=`);
    check(Boolean(container), `units/${file}: missing ContainerName=`);
    check(text.includes("[Container]"), `units/${file}: missing [Container] section`);
    check(text.includes("Pull=missing"), `units/${file}: Pull=missing is required for pinned images`);
    if (image && !image.includes("{{ images.")) {
      check(/@sha256:[0-9a-f]{64}$/.test(image), `units/${file}: upstream image must be pinned by tag@sha256 digest`);
    }
    if (image.startsWith("{{ images.")) {
      const key = image.replace(/^\{\{\s*images\.([a-z]+)\s*\}\}$/, "$1");
      check(image === `{{ images.${key} }}`, `units/${file}: malformed image placeholder ${image}`);
      check(
        ["platform", "studio", "jublawoma", "unclet", "zelglihof", "oliumbi", "caddy"].includes(key),
        `units/${file}: unknown image placeholder ${image}`,
      );
    }
    if (container) {
      if (containerNames.has(container)) fail(`units/${file}: duplicate ContainerName ${container}`);
      containerNames.set(container, file);
    }
    if (envFile) {
      const template = `ansible/roles/app/templates/env-${envFile.replace(/^oliumbi-/, "")}.j2`;
      if (!existsSync(path.join(root, template))) {
        fail(`units/${file}: missing environment template ${template}`);
      }
      if (!appRole.includes(`- ${envFile.replace(/^oliumbi-/, "")}`)) {
        // The role loop items are the suffix after oliumbi- for application env files.
        check(
          appRole.includes(`- ${envFile.replace(/^oliumbi-/, "")}`) || appRole.includes(`- ${envFile}`),
          `units/${file}: environment file not rendered by the app role (${envFile})`,
        );
      }
    }
    if (!appRole.includes(`- ${file}`)) fail(`units/${file}: not rendered by the app role`);
  }
  check(
    containerNames.get("platform-db") === "oliumbi-postgres.container" &&
      containerNames.get("platform") === "oliumbi-platform.container" &&
      containerNames.get("web-studio") === "oliumbi-studio.container" &&
      containerNames.get("edge-caddy") === "oliumbi-caddy.container",
    "unit ContainerName contract drifted (expected platform-db/platform/web-*/edge-caddy)",
  );

  // Environment templates may only read vault keys documented in the example.
  const vaultExample = read("ansible/group_vars/all/vault.yml.example");
  const vaultKeys = new Set([...vaultExample.matchAll(/^(vault_[a-z0-9_]+):/gm)].map((match) => match[1]));
  const templatesDir = path.join(root, "ansible/roles/app/templates");
  if (existsSync(templatesDir)) {
    for (const file of readdirSync(templatesDir).filter((name) => name.endsWith(".j2"))) {
      const text = read(`ansible/roles/app/templates/${file}`);
      for (const match of text.matchAll(/vault_[a-z0-9_]+/g)) {
        if (!vaultKeys.has(match[0])) fail(`template ${file} references undocumented vault key ${match[0]}`);
      }
      for (const match of text.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)) {
        if (!match[1].startsWith("vault_")) fail(`template ${file} references unknown variable ${match[1]}`);
      }
    }
  }

  const caddy = read("caddy/Caddyfile");
  for (const upstream of ["web-jublawoma:8001", "web-unclet:8002", "web-zelglihof:8003", "web-oliumbi:8004", "web-studio:8000"]) {
    if (!caddy.includes(`reverse_proxy ${upstream}`)) fail(`caddy/Caddyfile missing upstream ${upstream}`);
  }
  for (const needle of ["acme_dns infomaniak", "rate_limit", "request_body", "Strict-Transport-Security", "Content-Security-Policy"]) {
    if (!caddy.includes(needle)) fail(`caddy/Caddyfile missing ${needle}`);
  }
  const caddyDockerfile = read("caddy/Dockerfile");
  for (const line of caddyDockerfile.split("\n").filter((line) => /^(FROM|caddy:)/.test(line.trim()))) {
    if (line.startsWith("FROM") && !line.includes("@sha256:")) fail(`caddy/Dockerfile image must be pinned by digest: ${line}`);
  }

  const prometheus = read("monitoring/prometheus.yml");
  const alerts = read("monitoring/alerts.yml");
  const blackbox = read("monitoring/blackbox.yml");
  for (const target of [
    "platform:8080",
    "edge-caddy:2019",
    "mon-postgres-exporter:9187",
    "mon-node-exporter:9100",
    "mon-blackbox:9115",
    "platform-db:5432",
    "web-jublawoma:8001",
    "web-studio:8000",
  ]) {
    if (!prometheus.includes(target)) fail(`monitoring/prometheus.yml missing target ${target}`);
  }
  for (const [alert, needle] of [
    ["SiteProbeFailing", 'job="app-http"'],
    ["PlatformDown", 'job="platform"'],
    ["RetentionStale", "platform_retention_last_success_timestamp_seconds"],
    ["RetentionFailures", "platform_retention_failures_total"],
    ["BackupStale", "oliumbi_backup_last_success_timestamp_seconds"],
    ["HousekeepStale", "oliumbi_housekeep_last_success_timestamp_seconds"],
    ["UnitFailing", 'name=~"oliumbi-.*\\\\.service"'],
  ]) {
    const block = alerts.slice(alerts.indexOf(`alert: ${alert}`));
    if (!alerts.includes(`alert: ${alert}`) || !block.slice(0, 900).includes(needle)) {
      fail(`monitoring/alerts.yml ${alert} must reference ${needle}`);
    }
  }
  if (!alerts.includes("runbook:")) fail("monitoring/alerts.yml rules must carry runbook annotations");
  for (const module of ["https_jublawoma", "https_unclet", "https_zelglihof", "https_oliumbi", "https_studio"]) {
    if (!blackbox.includes(`${module}:`)) fail(`monitoring/blackbox.yml missing ${module}`);
  }
  if (!alerts.includes("__NTFY_WEBHOOK_URL__") && !read("monitoring/alertmanager.yml").includes("__NTFY_WEBHOOK_URL__")) {
    fail("monitoring/alertmanager.yml missing __NTFY_WEBHOOK_URL__ placeholder");
  }
  const backup = read("ansible/files/backup.sh");
  const housekeep = read("ansible/files/housekeep.sh");
  for (const metric of ["oliumbi_backup_last_success_timestamp_seconds"]) {
    if (!backup.includes(metric)) fail(`backup.sh missing metric ${metric}`);
  }
  if (housekeep.includes("DELETE FROM ")) fail("host housekeep must not delete database rows; platform owns retention");
  if (!housekeep.includes("oliumbi_housekeep_last_success_timestamp_seconds")) {
    fail("housekeep.sh missing oliumbi_housekeep_last_success_timestamp_seconds");
  }
  if (!backup.includes("platform-db")) fail("backup.sh must use the platform-db container");
  if (!backup.includes("globals.sql")) fail("backup.sh must archive globals.sql");

  const runtimeRole = read("postgres/runtime-role.sql");
  if (!runtimeRole.includes('GRANT studio TO :"runtime_user"')) fail("runtime-role.sql must grant studio membership");
  if (runtimeRole.includes("CREATE TABLE") || runtimeRole.includes("ALTER TABLE")) fail("runtime-role.sql must not own schema DDL");

  const restoreGlobals = read("ansible/files/restore-globals.sh");
  if (!restoreGlobals.includes("GRANTED BY") || !restoreGlobals.includes("SET ROLE")) {
    fail("restore-globals.sh must encode the globals.sql grantor workaround");
  }

  if (failures.length === 0) ok.push(`production operations config valid (${unitFiles.length} quadlet files, 7 images, monitoring/Caddy/ansible)`);
  return { failures, ok };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { failures, ok } = checkOperations();
  for (const line of ok) console.log(`ok   ${line}`);
  for (const failure of failures) console.error(`FAIL ${failure}`);
  if (failures.length) process.exit(1);
  console.log("Operations check passed.");
}
