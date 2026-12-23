# Infrastructure features

- `compose.local.yaml` — one-command local stack for PostgreSQL, Mailpit,
  one-shot migration, runtime-role provisioning, platform and all five web sites.
- `.env.local.example` — non-secret local development defaults.
- `scripts/workspace-check.mjs` — sibling checkout, documentation/licensing
  basics, OpenAPI mirror parity and compose-config check (CI runs it with
  `platform` and `web` checked out as siblings).
- `scripts/bootstrap.mjs` — sibling report/bootstrap and `.env.local` helper.
- `scripts/verify.mjs` — full workspace verification (workspace-check, compose
  build/boot, HTTP + browser smoke, platform test suite on disposable PostgreSQL,
  web check/test) and explicit `--fast` mode (no Docker/Postgres/browser).
- `scripts/smoke.mjs` — HTTP smoke against the running local stack.
- `scripts/browser-smoke.mjs` + `scripts/lib/cdp.mjs` — zero-dependency headless
  Chrome smoke (Studio login page, all sites, static legal page, uncaught page
  errors).
- `scripts/workspace-check.mjs` also verifies sibling checkouts and OpenAPI
  mirror parity; `.gitattributes` keeps text files LF so container builds match
  Linux formatting checks.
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
