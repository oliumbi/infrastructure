# Open work

Workspace, production infrastructure and cutover follow-ups.

## Workspace basics (decided: infrastructure is the workspace)

- [x] **Workspace build/smoke CI**: local `verify.mjs` (full and fast) passes (full: stack build/boot + smoke + browser + web checks + platform tests with 0 skipped on disposable Postgres; fast: no Docker; platform now 361 tests). CI `stack-smoke` job runs `verify.mjs` with pnpm/Node/Java setup; verify it on the next push.
- [x] **Bootstrap/checkout contract**: `scripts/bootstrap.mjs` reports missing siblings, clones with `--clone` and creates `.env.local`; `workspace-check.mjs` validates documentation basics, licensing policy and sibling presence. Keep the clone list in sync with the standards map.
- [x] **Cross-repo contract parity** (workspace-check + CI): `scripts/workspace-check.mjs` checks platform/web OpenAPI copy parity; `verify.mjs` runs `pnpm generate` and fails if `schema.d.ts` changes (generated-client freshness); remaining: a structural breaking-change comparison against the base branch (e.g. oasdiff).
- [ ] **Browser E2E harness**: `scripts/browser-smoke.mjs` covers rendered Studio login page/all sites/static legal page, no uncaught errors, and Studio invalid-login error alert; `smoke.mjs` covers Studio login CSRF/same-origin route checks; `degraded-smoke.mjs` (run by `verify.mjs` with platform stopped) verifies static privacy stays available and dynamic home shows the disclosed platform-unavailable state (plus Oliumbi/Studio static screens). Still add deeper successful login/logout cookie flow with a seeded test account, public form submissions, uploads, and CSRF rejection in browser fetch.
- [ ] **Release pairing/manifest**: pin exact `platform`/`web` image tags and `vMAJOR.MINOR.PATCH` versions per environment with rollback manifest; currently no tags exist.
- [ ] **Production extraction**: extract Ansible, Quadlet/systemd units, Caddy routes/rate limits/security headers, monitoring/alerts, backups and secrets/vault contract from `apps` (production remains live there).
- [ ] **Restore drill and migration rollout**: run restore from a pulled production backup on a fresh host; wire deploy workflow to run one-shot `platform --migrate` and gate rollout on success.

## Security and operations review

- [ ] **Edge/security topology implementation** (direction decided 2026-12-23: edge + platform limits; platform app-level limits implemented): platform `RateLimitFilter` limits login (10/min) and public writes (60/min) with `429 rate.limited`/`Retry-After` (verified direct and via Studio login route), test-disabled in Maven; web maps 429 to distinct `rate-limited` UX. Remaining: implement Caddy/web edge per-client-IP limits, body limits and strict Studio login limit for browser traffic, plus trusted client-IP forwarding config so platform can key browser clients behind web when desired; public API/mobile exposure decision remains.
- [x] **Actuator default**: platform exposes `health` only by default (`/actuator/prometheus` returns 404 unless `MANAGEMENT_ENDPOINTS_WEB_EXPOSURE_INCLUDE=health,prometheus` is set); keep production Prometheus opt-in on the private monitoring network only.
- [ ] **Database role/privilege deployment contract** (decision 2026-12-23): local compose implements split migrator/DDL + runtime DML-only roles via `platform-migrate` + `platform-roles` and verified runtime DDL denial/`studio` membership; production extraction must provision the same roles (migrator owns schemas/tables/Flyway, runtime grants + `studio` membership, read-only monitoring/backup exceptions) and verify on a production copy.
- [ ] **Portfolio scope**: keep `study`/`cv` out of infrastructure deployments (local/personal only) unless a later decision adds hosting; document the exact host/domain map (production sites, Studio, platform API, Mailpit/SMTP, monitoring) when extracted.
- [ ] **Observability baseline implementation** (direction decided 2026-12-23): platform logging now has MDC request IDs, a requestId console pattern and JSON opt-in (`LOGGING_STRUCTURED_FORMAT_CONSOLE=ecs`) plus method/path on unexpected errors; remaining: restrict health/metrics to monitoring network, add alerts for platform down/5xx, worker/queue stuck, backup stale, retention failure and disk/media usage, record owners/runbooks and retention/queue metrics.
- [x] **Compose-backed verification default** (direction decided 2026-12-23): `scripts/verify.mjs` provides full compose/stack/browser/platform-on-disposable-Postgres verification and `--fast` explicit no-Docker mode; CI can call verify in the stack job (currently stack-smoke job runs the same stages directly).

## Governance

- [ ] `apps/assessment/README.md` and migration-plan headers still describe web/infrastructure as placeholders and phase gates lag implementation; update only when `apps` is next touched, or keep the decisions in `standards/documentation/work/open-work.md`.
- [ ] `study` remains independent; old `fhnw` repo/domain/identity follow the design identity pass.
