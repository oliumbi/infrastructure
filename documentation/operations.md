# Infrastructure operations

## Local stack

```sh
cp .env.local.example .env.local
docker compose -f compose.local.yaml --env-file .env.local up -d --build
```

Endpoints:

- Platform API/health: <http://localhost:8080>, `/actuator/health`
- Platform docs (`/docs`, `/v3/api-docs`): local `dev` profile only
- Studio: <http://localhost:8000>
- Jublawoma: <http://localhost:8001>; Uncle-T: 8002; Zelglihof: 8003;
  oliumbi: 8004
- Mailpit UI/API: <http://localhost:8025>

`platform-migrate` runs once per compose invocation with the migrator/DDL role
and exits; `platform-roles` provisions the runtime DML-only role
(`PLATFORM_DATABASE_USER`) via `postgres/runtime-role.sql`; platform starts with
`PLATFORM_FLYWAY_ENABLED=false`, the runtime role, and actuator exposing health
only. Postgres is published on `127.0.0.1:${POSTGRES_PORT:-5432}` (set
`POSTGRES_PORT=55432` if 5432 is taken). Local volumes created before the split
must be recreated once (`down -v`) so the migrator user owns the cluster.

## Verification

```powershell
node scripts/verify.mjs                # full compose-backed verification
node scripts/verify.mjs --fast         # explicit fast mode (no Docker/Postgres/browser)
node scripts/ops-check.mjs             # offline production ops config check
node scripts/release.mjs check         # environment manifests
node --test scripts/release.test.mjs
```

`verify.mjs` runs `workspace-check.mjs`, builds/boots compose, runs
`smoke.mjs` (HTTP + Studio login same-origin/CSRF checks), seeds the local-only
smoke admin (`seed-smoke.mjs` using `scripts/sql/smoke-admin.sql`), runs
`browser-smoke.mjs` (site/Studio render; invalid login; public newsletter
signup -> Mailpit confirmation -> confirm page -> welcome mail; public contact
and Uncle-T inquiry forms -> Mailpit; seeded Studio login, browser image
upload, logout/cookie clear; cross-origin browser fetch to server function and
Studio login route both 403), stops platform to run `degraded-smoke.mjs`,
checks web `pnpm generate` freshness + check/test and token parity, and runs
the platform Maven suite against a disposable PostgreSQL 18 container (fresh
Flyway from zero, integration suites must run). `--keep-stack`, `--no-build`
and step logs are supported. `--fast` runs workspace/ops checks, release tests,
OpenAPI checks, platform unit suite and web checks without Docker/browser.

`workspace-check.mjs` checks siblings/docs/licensing, OpenAPI mirror parity and
structural compatibility against `origin/main`/`HEAD` (`OPENAPI_BASE_REF` or
`--base` override), design.lock pins, the consolidated Grafana dashboard, the
offline operations config (`ops-check.mjs`), and `docker compose config` when
Docker is available.

Local builds require LF working copies: `.gitattributes` enforces `eol=lf` in
`platform`/`web`/`infrastructure`/`standards` so Windows checkouts do not fail
Linux container formatting checks.

## Production deployment

Reference: [ansible/README.md](../ansible/README.md),
[units/README.md](../units/README.md), and
[runbooks/cutover.md](runbooks/cutover.md).

- **Release manifests:** `environments/production.json` (production host) and
  `environments/test.json` (rehearsal host) pin exact immutable
  `vMAJOR.MINOR.PATCH` image references for platform, the five web sites and
  Caddy. Release workflows publish images on matching tags in `platform`,
  `web` and `infrastructure`; `scripts/release.mjs` validates them locally/CI
  and prints the deploy commands (`plan --environment production`).
- **Ansible:** `site.yml` bootstraps the host (packages, podman, WireGuard,
  IPv6 disable, journald/podman drop-ins, SSH), deploys the `oliumbi-*` stack,
  timers (dyndns, backup, host housekeeping) and monitoring. `deploy.yml`
  validates the manifest, renders units/environment files from vault, pulls
  images, starts postgres, runs `oliumbi-migrate` (`--migrate` with migrator
  role), provisions runtime/monitoring logins, starts platform then web and
  Caddy, waits for health and records active/previous manifests under
  `/apps/release/`. `rollback.yml` re-applies the previous manifest.
- **Units/network:** production topology lives in `units/` with the `oliumbi-`
  prefix and container names distinct from legacy `apps-*`; platform/web talk
  over `net-platform`, monitoring joins `net-platform`/`net-monitor`, admin
  UIs bind only to the WireGuard address. State paths stay `/var/lib/apps/*`
  so the same-host cutover preserves restored data and ACME state. Caddy is
  the only public listener (80/443) and enforces security headers/CSP,
  per-client IP rate limits (public and strict Studio login), body limits
  (10 MB public / 55 MB Studio), caching and readable 5xx pages.
- **Vault:** `ansible/group_vars/all/vault.yml` supplies database passwords
  (migrator, runtime, monitoring), SMTP mailboxes, site reply addresses,
  Infomaniak token/ACME email, WireGuard keys, age recipient, ntfy webhook and
  Grafana admin password; see `vault.yml.example`. Secrets never enter units,
  env files or the repo.
- **Backup/restore:** `oliumbi-backup` timer runs `oliumbi-backup.sh` (pg_dump +
  globals + media, age-encrypted, rotated, freshness metric in node-exporter
  textfile collector). `oliumbi-housekeep` only prunes images/containers/journald
  and reports its own freshness; database retention runs inside platform.
  Restore follows [runbooks/restore.md](runbooks/restore.md) and
  `ansible/files/restore-globals.sh` handles the globals grantor/self-role
  workaround. Test-host overlay lives in `ansible/playbooks/test-host.yml`
  with `ansible/files/test/` (sslip.io Caddyfile, Mailpit sink, disposable
  vault generator); test smoke-admin playbook is test-only.
- **Monitoring:** `monitoring/` is installed by the app role; units are
  `oliumbi-prometheus`, `oliumbi-alertmanager`, `oliumbi-node-exporter`, `oliumbi-blackbox`,
  `oliumbi-grafana`, `oliumbi-postgres-exporter`. Alerts/rules/runs are documented in
  `monitoring/README.md` and `runbooks/alerts.md`. Platform exposes
  `/actuator/prometheus` only on the internal network via
  `MANAGEMENT_ENDPOINTS_WEB_EXPOSURE_INCLUDE=health,prometheus`.

## Current verification evidence

- 2026-12-25: extracted operations config validated offline (`ops-check.mjs`),
  Ansible playbooks syntax-checked (ansible-core 2.22.0), all 19 Quadlet units
  generated by podman-system-generator 5.8.9, Prometheus config/rules (22
  rules), Alertmanager and blackbox configs validated with pinned images,
  custom Caddy image built and Caddyfile validated at build time. Compose
  stack smoke + seeded browser smoke passed, including public forms -> live
  Mailpit SMTP worker delivery, Studio image upload in browser, cross-origin
  server-function/login CSRF 403 responses, and degraded mode; release manifest
  validation/tests passed. Main CI (`workspace`, `ops-config`, `stack-smoke`)
  is green on `platform`, `web` and `infrastructure`; `v0.1.0` publish
  workflows succeeded and all seven images were anonymously verified in ghcr.
- 2026-12-23: production-copy test-host V012->V017 migration/role drill and
  production-backup offline drill on a disposable local target passed (see
  [runbooks/restore.md](runbooks/restore.md)). Production stayed online and
  `apps` was not changed.
- Remaining before production cutover: execute the full test-server rehearsal
  (from-zero host via Ansible, Caddy DNS-01/TLS, restore production backup,
  fresh backup, deploy migration gate, real-provider SMTP delivery/browser
  checks), then schedule and execute the same-host cutover with write freeze.
