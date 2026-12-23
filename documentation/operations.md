# Infrastructure operations

## Local stack

```sh
cp .env.local.example .env.local
docker compose -f compose.local.yaml --env-file .env.local up -d --build
```

Endpoints:

- Platform API/health: <http://localhost:8080>, `/actuator/health`
- Platform docs (`/docs`, `/v3/api-docs`): enabled by the local `dev` profile only
- Studio: <http://localhost:8000>
- Jublawoma: <http://localhost:8001>
- Uncle-T: <http://localhost:8002>
- Zelglihof: <http://localhost:8003>
- Oliumbi: <http://localhost:8004>
- Mailpit UI: <http://localhost:8025>

`platform-migrate` runs once per compose invocation and exits; platform then
starts with `PLATFORM_FLYWAY_ENABLED=false`. The same `POSTGRES_USER`/
`POSTGRES_PASSWORD` is the single platform database user for local runtime and
migration; production uses the same single-user contract and must make that
user the schema/database owner (or superuser) for future DDL, with `studio`
membership if not already covered by ownership. This role model is under
review before cutover (see `work/open-work.md`).

`infrastructure` is also the workspace entry point: bootstrap/checkout
guidance, cross-repo contract parity checks, browser E2E harness and release
pairing belong here; only the compose stack exists so far.

## Checks

```powershell
node scripts/bootstrap.mjs
node scripts/workspace-check.mjs
docker compose -f compose.local.yaml --env-file .env.local up -d --build
node scripts/smoke.mjs
node scripts/browser-smoke.mjs
```

`bootstrap.mjs` checks sibling repos, optionally clones missing public repos
(`--clone`) and creates `.env.local` from `.env.local.example`.
`workspace-check.mjs` checks required sibling repos and docs/licensing basics,
OpenAPI mirror parity,
generated web types presence and `docker compose config` (skips compose config
with a warning when Docker is unavailable). CI checks out `platform` and `web`
as siblings, runs `workspace-check.mjs`, builds/boots the compose stack, and
runs `smoke.mjs` plus `browser-smoke.mjs`. `infrastructure` also owns
bootstrap/checkout tooling, deeper interaction browser E2E and release pairing
(open work).

Local builds require LF working copies: `.gitattributes` enforces `eol=lf` in
`platform`/`web`/`infrastructure`/`standards` so Windows checkouts do not fail
Linux container formatting checks (Spotless).

## Production (pending extraction)

Production remains deployed from `apps` (`2026.12.21.3`) until the split
checkpoint. Future extraction will pin `vMAJOR.MINOR.PATCH` images, run the
one-shot platform migration job before rollout, keep backup/monitoring as
explicit DB-access exceptions and keep rollback manifests. Production
Ansible/Quadlet/Caddy/monitoring/backup extraction is still open work in this
repo.
