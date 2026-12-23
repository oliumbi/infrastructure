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

- [ ] **Edge/security topology contract**: define Caddy routes, headers, body limits and rate limits for browser→web→platform; Caddy's per-client-IP limit must see the browser client (not the web container), Studio `/api/session/login` needs the strict limit, and public API/mobile exposure needs a deliberate decision. Add a distinct rate-limit error contract with `web`/`platform`.
- [ ] **Actuator/Prometheus exposure**: platform exposes `health,prometheus` unauthenticated by default; restrict `/actuator/**` and metrics to the monitoring network/contract or add auth before production exposure.
- [ ] **Database role/privilege contract**: re-evaluate the single runtime+migration platform user before cutover with `platform`/`standards` (at minimum separate migrator/DDL and runtime, keep read-only monitoring, decide RLS/site roles); verify ownership/DDL/grants on a production copy.
- [ ] **Portfolio scope**: keep `study`/`cv` out of infrastructure deployments (local/personal only) unless a later decision adds hosting; document the exact host/domain map (production sites, Studio, platform API, Mailpit/SMTP, monitoring) when extracted.
- [ ] **Observability baseline**: define who owns logging/metrics/alert rules for the new topology; add alerts for platform down, worker/queue stuck, failed retention run, backup stale and disk/media usage.

## Governance

- [ ] `apps/assessment/README.md` and migration-plan headers still describe web/infrastructure as placeholders and phase gates lag implementation; update only when `apps` is next touched, or keep the decisions in `standards/documentation/work/open-work.md`.
- [ ] `study` remains independent; old `fhnw` repo/domain/identity follow the design identity pass.
