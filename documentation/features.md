# Infrastructure features

- `compose.local.yaml` — one-command local stack for PostgreSQL, Mailpit,
  one-shot migration, runtime-role provisioning, platform and all five web sites.
- `.env.local.example` — non-secret local development defaults.
- `scripts/workspace-check.mjs` — sibling checkout, documentation/licensing
  basics, OpenAPI mirror parity + structural compatibility, consolidated
  Grafana dashboard validation, offline production operations config,
  design.lock.json version pins for `web`/`study`/`cv` against sibling `design`,
  and compose-config check.
- `scripts/ops-check.mjs` — offline validation of extracted production config:
  required files, pinned manifest images, unit/env/placeholder/container-name
  contracts, vault-key usage, Caddy routes/limits, monitoring jobs/alerts/
  runbooks, backup/housekeep/restore contracts and role SQL.
- `scripts/release.mjs` + `scripts/release.test.mjs` — environment manifest
  validation (immutable tags, paired platform/web/infrastructure versions) and
  deploy/rehearsal/rollback command plan.
- `scripts/bootstrap.mjs` — sibling report/bootstrap and `.env.local` helper.
- `scripts/verify.mjs` — full workspace verification (workspace-check, compose
  build/boot, HTTP smoke, seeded browser E2E, degraded smoke, web generate
  freshness + check/test, design/web/study/cv token parity, release tests,
  platform Maven suite on disposable PostgreSQL) and explicit `--fast` mode.
- `scripts/smoke.mjs` — HTTP smoke against the running local stack, plus
  Studio login same-origin/CSRF route checks (missing/cross-origin -> 403,
  same-origin bad credentials -> 401).
- `scripts/browser-smoke.mjs` + `scripts/lib/cdp.mjs` — zero-dependency
  headless Chrome E2E: all sites/Studio/static pages with no uncaught errors;
  Studio invalid-login alert; public newsletter signup -> Mailpit confirmation
  -> confirm page -> welcome mail; public contact and Uncle-T inquiry forms ->
  Mailpit; seeded Studio login/dashboard/session cookie, browser image upload
  in the library and from an existing content entry (immediate persistence),
  and logout/cookie clear; cross-origin browser
  fetch to a TanStack server function and Studio's login route both rejected
  403; CDP network tracking.
- `scripts/degraded-smoke.mjs` — headless Chrome degraded-mode check run by
  `verify.mjs` with platform stopped.
- `scripts/seed-smoke.mjs` + `scripts/sql/smoke-admin.sql` — idempotently seeds
  the local-compose-only Studio smoke admin; test-server equivalent is the
  explicitly test-only `ansible/playbooks/test-smoke-admin.yml`.
- `scripts/openapi-compat.mjs` + `scripts/openapi-compat.test.mjs` — structural
  OpenAPI breaking-change check against a base ref/file (10 tests).
- `ansible/` — production server/deploy roles and playbooks, environment
  manifest loading, pinned image pulls, one-shot migration gate, runtime/
  monitoring role provisioning, health waits, active/previous manifest
  recording and rollback playbook; backup, host housekeeping and dyndns timers;
  test-host overlay (sslip.io Caddyfile, Mailpit sink, disposable vault
  generator) and `restore-globals.sh` bare-cluster helper.
- `units/` — 19 production Quadlet files (`oliumbi-*` containers, networks,
  volumes) with distinct container names/naming from legacy `apps-*`.
- `caddy/Caddyfile` + `caddy/Dockerfile` — production routing for all sites,
  DNS-01 via Infomaniak, security headers/CSP, per-client IP rate limits,
  body limits, caching and custom pinned Caddy build.
- `monitoring/` — Prometheus scrape/alert rules (22 rules), Alertmanager,
  blackbox, Grafana datasource/dashboard provisioning and consolidated
  `oliumbi-overview` dashboard.
- `postgres/runtime-role.sql` — runtime DML-only role provisioning after
  migrations (table/sequence grants + `studio` membership; no DDL/ownership).
- `environments/{production,test}.json` — immutable release manifests.
- `.github/workflows/ci.yml` + `publish.yml` — workspace/ops checks, config
  parser validation (quadlet generator, Ansible syntax, promtool, amtool,
  blackbox, Caddy image build), stack smoke and tagged image publishing for
  `infrastructure-caddy`.
- `documentation/runbooks/` — cutover phases/decisions, restore procedure and
  drill records, alert ownership/first response.
- `documentation/split-status.html` — one-page summary of the split,
  verification evidence, remaining cutover gates and next actions.

Remaining work is host execution rather than missing code: test-server
rehearsal (from-zero Ansible, DNS-01/TLS, restore backup, real SMTP provider
delivery), scheduling/executing the same-host cutover with write freeze, and
post-cutover stabilization/schema project. `study` and `cv` are local-only and
not hosted here.
