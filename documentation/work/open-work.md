# Open work

Workspace, production infrastructure and cutover follow-ups.

## Workspace basics (decided: infrastructure is the workspace)

- [ ] **Workspace build/smoke CI**: `platform/Dockerfile` now copies `pmd-ruleset.xml` so the image build reaches compilation; CI now runs `workspace-check.mjs` with sibling repos, but still does not build images or boot/smoke the stack. Add image builds, `smoke.mjs` and a minimal browser smoke to CI.
- [ ] **Bootstrap/checkout contract**: `workspace-check.mjs` reports missing siblings; document/validate the sibling checkout layout or add workspace scripts/manifest so a new checkout can bootstrap the stack and run checks from `infrastructure`.
- [x] **Cross-repo contract parity** (workspace-check + CI): `scripts/workspace-check.mjs` compares platform/web OpenAPI copies; still add a breaking-change check (e.g. oasdiff) and generated-client freshness when `web` dependencies are available.
- [ ] **Browser E2E harness**: own the cross-repo E2E smoke (login/session cookie, public forms, uploads, degraded mode, static pages) and run it against the local stack in CI; `scripts/smoke.mjs` currently covers HTTP endpoints only.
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
