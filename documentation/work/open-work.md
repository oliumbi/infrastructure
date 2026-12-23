# Open work

Workspace, production infrastructure and cutover follow-ups.

## Workspace basics (decided: infrastructure is the workspace)

- [ ] **Workspace build/smoke CI**: local `docker compose build` + `up -d` + `smoke.mjs` + `browser-smoke.mjs` pass (verified 2026-12-23; `.gitattributes` keeps LF so Windows checkouts build Linux formatting checks). CI workflow includes sibling checkout + `workspace-check.mjs` and a `stack-smoke` job that builds/boots the stack and runs both smoke scripts; verify it on the next push.
- [x] **Bootstrap/checkout contract**: `scripts/bootstrap.mjs` reports missing siblings, clones with `--clone` and creates `.env.local`; `workspace-check.mjs` validates documentation basics, licensing policy and sibling presence. Keep the clone list in sync with the standards map.
- [x] **Cross-repo contract parity** (workspace-check + CI): `scripts/workspace-check.mjs` compares platform/web OpenAPI copies; still add a breaking-change check (e.g. oasdiff) and generated-client freshness when `web` dependencies are available.
- [ ] **Browser E2E harness**: `scripts/browser-smoke.mjs` covers rendered Studio login page/all sites/static legal page and uncaught errors in headless Chrome; still add deeper interactions (login/logout cookie flow, CSRF rejection, forms, uploads, degraded mode when platform is down) and release it with CI.
- [ ] **Release pairing/manifest**: pin exact `platform`/`web` image tags and `vMAJOR.MINOR.PATCH` versions per environment with rollback manifest; currently no tags exist.
- [ ] **Production extraction**: extract Ansible, Quadlet/systemd units, Caddy routes/rate limits/security headers, monitoring/alerts, backups and secrets/vault contract from `apps` (production remains live there).
- [ ] **Restore drill and migration rollout**: run restore from a pulled production backup on a fresh host; wire deploy workflow to run one-shot `platform --migrate` and gate rollout on success.

## Security and operations review

- [ ] **Edge/security topology implementation** (direction decided 2026-12-23: edge + platform limits): implement Caddy routes, headers, body limits and rate limits for browser→web→platform; Caddy's per-client-IP limit must see the browser client (not the web container), Studio `/api/session/login` needs the strict limit, trusted client-IP forwarding is defined, and platform owns app-level limits for public API/login endpoints returning a distinct rate-limit error code with web UX. Public API/mobile exposure needs a deliberate decision.
- [x] **Actuator default**: platform exposes `health` only by default (`/actuator/prometheus` returns 404 unless `MANAGEMENT_ENDPOINTS_WEB_EXPOSURE_INCLUDE=health,prometheus` is set); keep production Prometheus opt-in on the private monitoring network only.
- [ ] **Database role/privilege deployment contract** (decision 2026-12-23): local compose implements split migrator/DDL + runtime DML-only roles via `platform-migrate` + `platform-roles` and verified runtime DDL denial/`studio` membership; production extraction must provision the same roles (migrator owns schemas/tables/Flyway, runtime grants + `studio` membership, read-only monitoring/backup exceptions) and verify on a production copy.
- [ ] **Portfolio scope**: keep `study`/`cv` out of infrastructure deployments (local/personal only) unless a later decision adds hosting; document the exact host/domain map (production sites, Studio, platform API, Mailpit/SMTP, monitoring) when extracted.
- [ ] **Observability baseline implementation** (direction decided 2026-12-23): platform logging now has MDC request IDs, a requestId console pattern and JSON opt-in (`LOGGING_STRUCTURED_FORMAT_CONSOLE=ecs`) plus method/path on unexpected errors; remaining: restrict health/metrics to monitoring network, add alerts for platform down/5xx, worker/queue stuck, backup stale, retention failure and disk/media usage, record owners/runbooks and retention/queue metrics.
- [ ] **Compose-backed verification default** (direction decided 2026-12-23): add a workspace script that boots disposable Postgres/stack and runs full integration/browser checks by default with an explicit fast mode, keeping skipped suites visible.

## Governance

- [ ] `apps/assessment/README.md` and migration-plan headers still describe web/infrastructure as placeholders and phase gates lag implementation; update only when `apps` is next touched, or keep the decisions in `standards/documentation/work/open-work.md`.
- [ ] `study` remains independent; old `fhnw` repo/domain/identity follow the design identity pass.
