# Infrastructure

Deployment, hosts, Caddy, monitoring, backups, secrets and environment manifests for OliUmbi projects.

**Status:** Local development stack implemented (`compose.local.yaml` for platform, PostgreSQL, Mailpit and all five web sites). Production deployment configuration (Ansible, Caddy, monitoring, backups, environment manifest) still lives in `../apps` pending the infrastructure extraction phase; no production deployment was changed during the local split implementation.

## What this repo will own

- Hosts, Ansible, Caddy, monitoring, backups, secrets, image pinning, deploy workflows
- Environment manifest pinning exact platform/web image tags and versions per environment
- Explicit backup/restore/monitoring/migration access contracts

## Local development

```sh
cp .env.local.example .env.local
docker compose -f compose.local.yaml --env-file .env.local up -d --build
```

Local services: PostgreSQL (platform database; migrations run by the one-shot
`platform-migrate` service before platform starts), Mailpit UI at
<http://localhost:8025>, platform API at <http://localhost:8080>
(`/actuator/health`, `/v3/api-docs`, `/docs` in the local dev profile), Studio at
<http://localhost:8000> and public sites at <http://localhost:8001>–<http://localhost:8004>
(jublawoma, unclet, zelglihof, oliumbi). Web containers receive only
`PLATFORM_URL`; no database credentials are passed to web. One platform database
user (`POSTGRES_USER`) accesses all schemas for runtime and migration; legacy
per-site roles/RLS remain schema objects, not runtime isolation.

For frontend-only work run platform infrastructure in Docker and
`pnpm dev:<site>` from `../web` with `PLATFORM_URL=http://localhost:8080`.

## Commands

```powershell
docker compose -f compose.local.yaml --env-file .env.local.example config
docker compose -f compose.local.yaml --env-file .env.local up -d --build
```

## Documentation

- [documentation/README.md](documentation/README.md) — decisions, design,
  features, operations and assumptions.
- Workspace standards: `../standards`.

## Rules

- App repos own Dockerfiles/build/tests; infrastructure owns runtime config, secrets, deployment and manifest.
- Platform owns migrations; infrastructure triggers the one-shot `--migrate` command before rollout and gates startup on it.
- One platform database user with access to all schemas is the accepted runtime/migration role model; backup/restore/monitoring remain explicit DB-access exceptions.
- Cleanup/retention runs inside platform; infrastructure only triggers/schedules and cleans host artifacts.
- Release tags use `vMAJOR.MINOR.PATCH`.
