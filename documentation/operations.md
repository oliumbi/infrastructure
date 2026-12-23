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
docker compose -f compose.local.yaml --env-file .env.local.example config
```

Current CI only validates compose config; it does not build images or boot the
stack (a fresh platform image build currently fails because
`platform/Dockerfile` misses `pmd-ruleset.xml`). Add build/boot/smoke/contract/
E2E checks as workspace work.

## Production (pending extraction)

Production remains deployed from `apps` (`2026.12.21.3`) until the split
checkpoint. Future extraction will pin `vMAJOR.MINOR.PATCH` images, run the
one-shot platform migration job before rollout, keep backup/monitoring as
explicit DB-access exceptions and keep rollback manifests. Production
Ansible/Quadlet/Caddy/monitoring/backup extraction is still open work in this
repo.
