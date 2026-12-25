# Infrastructure

Workspace entry point and production operations for OliUmbi projects. It owns
local development compose, bootstrap/cross-repo checks, browser E2E, release
manifests, production Ansible/Quadlet units, Caddy edge config, monitoring,
backups, secrets/vault contracts and restore runbooks.

**Status:** production operations configuration is extracted into this repo
(Ansible roles/playbooks, `oliumbi-*` podman Quadlet units, Caddy edge, full
Prometheus/Alertmanager/Grafana stack + consolidated dashboard, backups,
restore helper, environment manifests and publish workflows). Offline checks,
config parsers, full compose-backed browser suite (public forms -> Mailpit,
Studio upload, CSRF rejection, degraded mode) and CI passed; `v0.1.0` images
are published and publicly pullable from ghcr. The test-server rehearsal with
real DNS-01/TLS, restored backup and real-provider SMTP, then the same-host
production cutover, have not been executed yet. Production remains on `apps`
(`2026.12.21.3`, V017) and `apps` is untouched as the rollback line.

## What this repo owns

- Workspace entry point: clone/bootstrap guidance, one-command local stack,
  cross-repo contract/parity checks, browser E2E harness and release pairing
- Hosts, Ansible, Caddy, monitoring, backups, secrets, image pinning, deploy
  workflows and environment manifests
- Explicit backup/restore/monitoring/migration access contracts

## Layout

| Path | Purpose |
| --- | --- |
| `compose.local.yaml`, `.env.local.example` | local dev stack: PostgreSQL 18, Mailpit, one-shot migration/role provisioning, platform and five web sites |
| `ansible/` | server bootstrap, app deploy/migration gate, backup/housekeep/dyndns roles, test-host overlay and test smoke-admin playbook |
| `units/` | production topology as systemd Quadlet units (`oliumbi-*`, plus networks/volumes) |
| `caddy/` | production Caddyfile (routes, DNS-01, security headers, CSP, rate limits, body limits) and custom Caddy image Dockerfile |
| `monitoring/` | Prometheus scrape/alert rules, Alertmanager, blackbox, Grafana provisioning and consolidated `oliumbi-overview` dashboard |
| `postgres/runtime-role.sql` | runtime DML-only role provisioning after migrations |
| `environments/` | pinned environment manifests (`production.json`, `test.json`) |
| `scripts/` | bootstrap/workspace/operations checks, release manifest tooling, verify, smoke/browser/degraded harnesses, OpenAPI compat, seeding |
| `documentation/` | decisions, design, operations, cutover/restore/alert runbooks and work registers |

## Local development

```sh
cp .env.local.example .env.local
docker compose -f compose.local.yaml --env-file .env.local up -d --build
```

Local services: PostgreSQL (`127.0.0.1:${POSTGRES_PORT:-5432}`; override
`POSTGRES_PORT` if 5432 is taken), Mailpit UI on <http://localhost:8025>,
platform API on <http://localhost:8080> (`/actuator/health`, `/v3/api-docs`
and `/docs` in the local dev profile), Studio on <http://localhost:8000> and
the public sites on 8001–8004 (jublawoma, unclet, zelglihof, oliumbi). Web
containers receive only `PLATFORM_URL`; no database credentials are passed to
web. `platform-migrate` runs `--migrate` with the migrator role and
`platform-roles` provisions the runtime DML-only role from
`postgres/runtime-role.sql`. For frontend-only work run platform infra in
Docker and `pnpm dev:<site>` from `../web`.

The workspace expects sibling checkouts (`../platform`, `../web`, `../design`,
`../standards`, ...) because compose build contexts and docs use relative
paths; `scripts/bootstrap.mjs` reports/clones missing siblings.

## Verification

```powershell
node scripts/bootstrap.mjs             # report missing siblings / create .env.local; --clone clones missing
node scripts/workspace-check.mjs       # sibling/docs/licensing, OpenAPI mirror+compat, design pins, dashboard, ops config, compose config
node scripts/ops-check.mjs             # offline production ops config check (run inside workspace-check)
node scripts/release.mjs check         # validate environment manifests
node --test scripts/release.test.mjs   # release manifest unit tests
node scripts/verify.mjs --fast         # explicit no-Docker mode: checks + platform unit suite + web checks
node scripts/verify.mjs                # full: workspace-check + compose build/boot + smoke + seeded browser smoke + degraded smoke + web/design checks + platform Maven suite on disposable PostgreSQL
```

`workspace-check.mjs` covers sibling checkouts, documentation/licensing basics,
OpenAPI mirror parity and structural compatibility against the platform base
ref (`openapi-compat.mjs`, 10 tests), design.lock.json version pins, the
consolidated Grafana dashboard, the offline production operations config
(`ops-check.mjs`) and `docker compose config`. `verify.mjs` full runs the
compose stack, HTTP smoke, seeds the local-only smoke admin, runs
`browser-smoke.mjs` (all sites; Studio invalid login, seeded login/upload/
logout; public newsletter/contact/Uncle-T forms -> Mailpit live worker
delivery; cross-origin fetch CSRF 403s), stops platform for
`degraded-smoke.mjs`, checks web generate freshness/check/test and design token
parity, and runs the platform Maven suite against a disposable PostgreSQL 18
container (integration suites must run). `--keep-stack` and `--no-build` support
iteration. CI runs the same workspace/ops checks, config parsers (quadlet
generator, Ansible syntax, promtool, amtool, blackbox, Caddy image build) and
stack smoke.

If your local 5432 port is taken, set `POSTGRES_PORT` in `.env.local` (for
example `55432`). Full verification cleans up the stack unless `--keep-stack`.

## Production operations

- **Images:** platform publishes `ghcr.io/oliumbi/platform`, web publishes
  `ghcr.io/oliumbi/web-{studio,jublawoma,unclet,zelglihof,oliumbi}` and
  infrastructure publishes `ghcr.io/oliumbi/infrastructure-caddy` on
  `vMAJOR.MINOR.PATCH` tags. Environment manifests in `environments/*.json`
  pin all seven exact image references; mutable tags are rejected by
  `release.mjs`, CI and Ansible.
- **Deploy/migration gate:** `ansible/playbooks/deploy.yml` validates the
  manifest, renders the `oliumbi-*` units/env from vault, starts postgres, runs
  the one-shot `oliumbi-migrate` (`platform --migrate` with the migrator role),
  provisions the runtime DML-only role and monitoring login, starts platform
  before web/Caddy, waits for health, and records
  `/apps/release/{active,previous}.json`. `playbooks/rollback.yml` re-applies
  the previous manifest.
- **Same-host cutover:** new units/containers use the `oliumbi-` prefix and
  distinct container names so the legacy `apps-*` deployment stays intact on
  the production host as the rollback line; state stays under `/var/lib/apps`
  so restored data and Caddy ACME state carry over. See
  [documentation/runbooks/cutover.md](documentation/runbooks/cutover.md).
- **Backup/restore:** `oliumbi-backup.sh` dumps the `platform-db` database and
  globals plus media, age-encrypts, rotates and records freshness metrics;
  `ansible/files/restore-globals.sh` encodes the bare-cluster globals grantor
  workaround. See [documentation/runbooks/restore.md](documentation/runbooks/restore.md).
- **Monitoring:** full Prometheus/Alertmanager/node-exporter/blackbox/Grafana/
  postgres-exporter stack extracted; one read-only consolidated
  `oliumbi-overview` dashboard; alert rules cover site/platform/DB availability,
  retention freshness/failures, backup/housekeep freshness, 5xx, queue/message
  health, connections, disk and certificate expiry with runbook links
  ([documentation/runbooks/alerts.md](documentation/runbooks/alerts.md)).
- **Database roles:** migrator/DDL owns schemas/tables/Flyway and runs only
  `--migrate`; runtime is DML-only with `studio` membership and no DDL;
  backup/restore/monitoring are explicit exceptions. Schema stays frozen at
  V001–V017 through cutover; redesign is post-cutover
  (`../platform/documentation/work/schema-evolution.md`).

## Rules

- Workspace orchestration lives here; product code stays in app repos.
- App repos own Dockerfiles/build/tests; infrastructure owns runtime config,
  secrets, deployment and manifest.
- Platform owns migrations; infrastructure triggers the one-shot `--migrate`
  command before rollout and gates startup on it.
- Cleanup/retention runs inside platform; infrastructure triggers/schedules
  host cleanup and publishes freshness/failure metrics.
- Release tags use `vMAJOR.MINOR.PATCH`; never move a published tag.
- `study` and `cv` are local/personal and not deployed here.

## Documentation

- [documentation/README.md](documentation/README.md) — decisions, design,
  features, operations and assumptions.
- [documentation/runbooks/cutover.md](documentation/runbooks/cutover.md) —
  rehearsal/cutover phases, rollback line and remaining decisions.
- [documentation/runbooks/restore.md](documentation/runbooks/restore.md) —
  restore procedure and drill records.
- [documentation/runbooks/alerts.md](documentation/runbooks/alerts.md) — alert
  owners/first response.
- [monitoring/README.md](monitoring/README.md) — monitoring stack and
  consolidated dashboard.
- [LICENSE](LICENSE) — MIT.
- Workspace standards: `../standards`.
