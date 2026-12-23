# Open work

Workspace, production infrastructure and cutover follow-ups.

## Workspace basics (decided: infrastructure is the workspace)

- [ ] **Workspace build/smoke CI**: current CI only runs `docker compose config`; a fresh `docker compose build` fails at the platform image (Dockerfile misses `pmd-ruleset.xml`; fix in `platform`). Add image builds plus boot/health smoke and a minimal browser smoke to CI.
- [ ] **Bootstrap/checkout contract**: document/validate the sibling checkout layout (`../platform`, `../web`, etc.) or add workspace scripts/manifest so a new checkout can bootstrap the stack and run checks from `infrastructure`.
- [ ] **Cross-repo contract parity**: compare `platform/openapi/openapi-v1.json` with `web/packages/platform-client/openapi-v1.json` (or consume a versioned contract artifact) and run a breaking-change check; currently only local per-repo checks exist.
- [ ] **Browser E2E harness**: own the cross-repo E2E smoke (login/session cookie, public forms, uploads, degraded mode, static pages) and run it against the local stack in CI.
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
