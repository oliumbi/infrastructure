# Infrastructure features

- `compose.local.yaml` — one-command local stack for PostgreSQL, Mailpit,
  one-shot migration, runtime-role provisioning, platform and all five web sites.
- `.env.local.example` — non-secret local development defaults.
- `scripts/workspace-check.mjs` — sibling checkout, documentation/licensing
  basics, OpenAPI mirror parity + structural compatibility, consolidated Grafana
  dashboard validation, design.lock.json version pins for `web`/`study`/`cv`
  against sibling `design`, and compose-config check (CI runs it with `platform`
  and `web` checked out as siblings).
- `scripts/bootstrap.mjs` — sibling report/bootstrap and `.env.local` helper.
- `scripts/verify.mjs` — full workspace verification (workspace-check, compose
  build/boot, HTTP + browser smoke incl. CSRF checks/invalid login alert, web
  `pnpm generate` freshness + check/test, design/web/study/cv token parity,
  platform test suite on disposable PostgreSQL) and explicit `--fast` mode (no
  Docker/Postgres/browser). CI checks out design alongside platform/web for
  token parity.
- `scripts/smoke.mjs` — HTTP smoke against the running local stack, plus
  Studio login same-origin/CSRF route checks (missing/cross-origin -> 403,
  same-origin bad credentials -> 401).
- `scripts/openapi-compat.mjs` + `scripts/openapi-compat.test.mjs` — structural OpenAPI breaking-change check against a base ref/file (currently compares platform's checked-in spec with `origin/main`/`HEAD` or `OPENAPI_BASE_REF`/`--base`; run by `workspace-check.mjs` and `verify.mjs`); test suite 10 cases.
- `scripts/browser-smoke.mjs` + `scripts/lib/cdp.mjs` — zero-dependency headless
  Chrome smoke (Studio login page, all sites, static legal page, uncaught page
  errors, Studio invalid-login error alert, seeded Studio smoke-admin
  login/dashboard/cookie → logout/cookie-cleared flow).
- `scripts/seed-smoke.mjs` + `scripts/lib/smoke-account.mjs` — idempotently seeds
  the local-compose-only Studio smoke admin (`studio.admin`); never for a
  deployed environment. `verify.mjs` runs it before `browser-smoke.mjs`; run it
  manually before standalone browser smoke.
- `scripts/degraded-smoke.mjs` — headless Chrome degraded-mode check run by
  `verify.mjs` with platform stopped (static legal page available, dynamic home
  shows disclosed unavailable state, Oliumbi/Studio static screens available).
- `scripts/workspace-check.mjs` also verifies sibling checkouts and OpenAPI
  mirror parity; `.gitattributes` keeps text files LF so container builds match
  Linux formatting checks.
- `documentation/runbooks/restore.md` — restore procedure, the 2026-12-23
  test-host archive drill and the 2026-12-23 production-backup offline drill
  record (production backup restored only on a disposable local target: row and
  media reconciliation, no-op V017 migration, split roles, public API reads,
  media bytes, writes, Studio session/upload and headless-browser content pages
  passed); from-zero host/Caddy/TLS/fresh-backup acceptance remains open.
- Platform health check (`/actuator/health`) gates web container startup;
  `platform-migrate` and `platform-roles` completion gate platform startup.
- `postgres/runtime-role.sql` — provisions the runtime DML-only role after
  migration (table/sequence grants + `studio` membership; no DDL/ownership).
- Workspace owner (decided): bootstrap/checkout guidance, cross-repo
  contract/parity checks, browser E2E harness, release pairing and environment
  manifest; basic compose/check/smoke/browser-smoke are implemented, deeper
  interaction E2E and release pairing remain open.

Production Ansible, Caddy, systemd/Quadlet units, monitoring, backup and deploy
workflows are still in `apps` pending the infrastructure extraction phase.
`study` and `cv` are local-only and not hosted here.
