# Infrastructure

Workspace entry point and operations for OliUmbi projects: local development bootstrap, cross-repo checks, deployment, hosts, Caddy, monitoring, backups, secrets and environment manifests.

**Status:** local development stack implemented (`compose.local.yaml` for platform, PostgreSQL, Mailpit and all five web sites). `infrastructure` was chosen as the workspace owner for bootstrap/cross-repo checks/E2E/release pairing; only local compose exists so far. Production deployment configuration (Ansible, Caddy, monitoring, backups, environment manifest) still lives in `../apps` pending the infrastructure extraction phase; no production deployment was changed during the local split implementation.

## What this repo owns

- Workspace entry point: clone/bootstrap guidance, one-command local stack, cross-repo contract/parity checks, browser E2E harness and release pairing (no product code)
- Hosts, Ansible, Caddy, monitoring, backups, secrets, image pinning, deploy workflows
- Environment manifest pinning exact platform/web image tags and versions per environment
- Explicit backup/restore/monitoring/migration access contracts

## Local development

```sh
cp .env.local.example .env.local
docker compose -f compose.local.yaml --env-file .env.local up -d --build
```

Local services: PostgreSQL (platform database; migrations run by the one-shot
`platform-migrate` service using the migrator role, then `platform-roles`
provisions the runtime DML-only role), Mailpit UI at
<http://localhost:8025>, platform API at <http://localhost:8080>
(`/actuator/health`, `/v3/api-docs`, `/docs` in the local dev profile), Studio at
<http://localhost:8000> and public sites at <http://localhost:8001>–<http://localhost:8004>
(jublawoma, unclet, zelglihof, oliumbi). Web containers receive only
`PLATFORM_URL`; no database credentials are passed to web. Platform runtime uses
the DML-only `PLATFORM_DATABASE_USER` role (`studio` membership for the
notification view/legacy RLS compatibility); `POSTGRES_MIGRATOR_USER` owns
schemas/tables and runs migrations. Legacy per-site roles/RLS remain schema
objects until schema cleanup retires them. If you have an existing local
Postgres volume from before the role split, recreate it once (`down -v`).

For frontend-only work run platform infrastructure in Docker and
`pnpm dev:<site>` from `../web` with `PLATFORM_URL=http://localhost:8080`.

The workspace currently expects sibling checkouts (`../platform`, `../web`, `../standards`, etc.) because compose build contexts and repo docs use relative paths; workspace bootstrap/checks are tracked in [documentation/work/open-work.md](documentation/work/open-work.md).

## Commands

```powershell
node scripts/bootstrap.mjs            # report missing siblings / create .env.local; add --clone to clone missing repos
node scripts/verify.mjs                # full: workspace-check + compose build/boot + smoke + browser + platform tests (fresh PG)
node scripts/verify.mjs --fast         # explicit fast mode: no Docker/Postgres/browser; workspace-check --skip-docker + repo unit checks
```

- `node scripts/workspace-check.mjs --skip-docker` checks siblings, docs/licensing, OpenAPI mirror parity + structural compatibility (default base `origin/main`, else `HEAD`; override `OPENAPI_BASE_REF` or run `node scripts/openapi-compat.mjs --base <ref|file>`), design.lock.json version pins for `web`/`study`/`cv` against sibling `design`, and compose config.

`verify.mjs` is the compose-backed default verification entry point; it runs
the OpenAPI compatibility CLI + `node --test scripts/openapi-compat.test.mjs`,
creates a disposable PostgreSQL 18 container for the platform suite (Flyway from zero,
integration tests run) and cleans up the stack (`--keep-stack` keeps it,
`--no-build` reuses images). If your local 5432 port is taken, set
`POSTGRES_PORT` in `.env.local` (for example `55432`).

If your local 5432 port is taken by another service, set `POSTGRES_PORT` in
`.env.local` (for example `55432`) before running full verification. Full
verification stops the compose stack and removes its volumes afterwards
(`--keep-stack` keeps it running); `--no-build` reuses existing images.

`bootstrap.mjs` checks sibling repos next to `infrastructure`, optionally clones
missing public repos (`--clone`) and copies `.env.local.example` to `.env.local`
when absent. `workspace-check.mjs` verifies sibling checkouts, documentation
basics and licensing policy, OpenAPI mirror parity
(`platform/openapi/openapi-v1.json` vs `web/packages/platform-client/openapi-v1.json`)
and the rendered compose config. `smoke.mjs` polls the local stack endpoints
until healthy or the timeout expires (`--timeout-ms=60000` by default).
- `scripts/smoke.mjs` polls the local stack endpoints
until healthy or the timeout expires (`--timeout-ms=60000` by default).
`browser-smoke.mjs` loads the Studio login page, all public sites and a static
legal page in headless Chrome via CDP (set `CHROME_PATH` if needed; no
Playwright/Puppeteer dependency), submits an invalid Studio login to verify the
error alert, then signs in with the seeded local-only smoke admin to verify the
dashboard, session cookie, logout and cleared cookie (run `seed-smoke.mjs`
first when running standalone; `verify.mjs` does it automatically). `smoke.mjs`
also verifies Studio login same-origin/CSRF route responses (missing/cross-origin
-> 403, same-origin bad credentials -> 401).
`degraded-smoke.mjs` runs with platform stopped and verifies legal pages stay
available, dynamic pages disclose degradation and Oliumbi/Studio static screens
still render.

## Documentation

- [documentation/README.md](documentation/README.md) — decisions, design,
  features, operations and assumptions.
- [documentation/runbooks/cutover.md](documentation/runbooks/cutover.md) — high-level cutover plan and rollback line.
- [documentation/runbooks/restore.md](documentation/runbooks/restore.md) — restore procedure and drill records.
- [monitoring/README.md](monitoring/README.md) — consolidated Grafana dashboard and provisioning scope.
- [documentation/runbooks/restore.md](documentation/runbooks/restore.md) —
  restore procedure and 2026-12-23 archive restore drill record.
- [LICENSE](LICENSE) — MIT code license.
- Workspace standards: `../standards`.

## Rules

- Workspace orchestration lives here; product code stays in the app repos.
- App repos own Dockerfiles/build/tests; infrastructure owns runtime config, secrets, deployment and manifest.
- Platform owns migrations; infrastructure triggers the one-shot `--migrate` command before rollout and gates startup on it.
- Database roles are split: migrator/DDL role for `--migrate`, runtime DML-only role (`studio` membership for the notification view/legacy RLS compatibility) provisioned by `platform-roles`; backup/restore/monitoring remain explicit DB-access exceptions. Legacy site roles/RLS are retired in schema cleanup.
- Cleanup/retention runs inside platform; infrastructure only triggers/schedules and cleans host artifacts.
- Release tags use `vMAJOR.MINOR.PATCH`.
