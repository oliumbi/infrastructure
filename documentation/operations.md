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

`platform-migrate` runs once per compose invocation with the migrator/DDL role
and exits; `platform-roles` then provisions the runtime DML-only role
(`PLATFORM_DATABASE_USER`) via `postgres/runtime-role.sql`; platform starts with
`PLATFORM_FLYWAY_ENABLED=false`, the runtime role, and actuator exposing health
only. Production must provision the same split roles: migrator owns
schemas/tables/Flyway history and runs `--migrate`; runtime has DML/sequence
grants plus `studio` membership and no DDL. Backup/monitoring remain explicit
exceptions. Local volumes created before the split must be recreated once
(`docker compose ... down -v`) so the migrator user owns the cluster.

`infrastructure` is also the workspace entry point: bootstrap/checkout
guidance, cross-repo contract parity checks, browser E2E harness and release
pairing belong here; only the compose stack exists so far.

## Checks

```powershell
node scripts/verify.mjs                # full compose-backed verification
node scripts/verify.mjs --fast         # explicit fast mode (no Docker/Postgres/browser)
```

`verify.mjs` runs `workspace-check.mjs`, builds/boots the compose stack, runs
`smoke.mjs`, seeds the local-only Studio smoke admin (`seed-smoke.mjs`), runs
`browser-smoke.mjs` (including seeded login/dashboard/cookie and logout flow),
stops platform to run `degraded-smoke.mjs`,
runs web `pnpm generate` freshness + `pnpm check`/`pnpm test`, token parity
checks, and the platform Maven suite against a disposable PostgreSQL 18
container (fresh Flyway from zero, integration suites must run). It cleans up
the stack and container afterwards (`--keep-stack`, `--no-build`). `--fast` runs
`workspace-check --skip-docker` plus platform unit suite and web checks only;
Maven reports skipped integration suites explicitly.

`bootstrap.mjs` checks sibling repos, optionally clones missing public repos
(`--clone`) and creates `.env.local` from `.env.local.example`.
`workspace-check.mjs` checks required sibling repos and docs/licensing basics,
OpenAPI mirror parity, OpenAPI structural compatibility against the platform
base ref (`origin/main`, falling back to `HEAD`; override with
`OPENAPI_BASE_REF` or run `node scripts/openapi-compat.mjs --base <ref|file>`),
`design.lock.json` version pins for `web`/`study`/`cv` against sibling `design`,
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

Production-copy verification (2026-12-23): on the disposable test host running
old apps `2026.11.28-test.3` (Flyway V012), the current platform image migrated
a database clone V012→V017 with the existing owner/migrator role; a runtime role
provisioned by `postgres/runtime-role.sql` had DML grants and `studio`
membership, was denied DDL, and ran the platform with health UP, a public read
returning 200 and `/actuator/prometheus` 404 by default. This exercised the
upgrade path and split-role contract against real-shaped data, not the
production Ansible/vault provisioning.

Archive restore drill (2026-12-23): the backup script produced an age-encrypted
archive using a disposable drill identity; checksums passed, database row counts
and all 54 media hashes matched the source, the restored V012 database migrated
to V017 through the split migrator/runtime roles, and public API reads, an
image byte-hash check, an analytics durable write and Studio/site browser
pages passed on a disposable local target. See
[runbooks/restore.md](runbooks/restore.md).

Production-backup offline drill (2026-12-23): a real production backup was
taken while production stayed online and was restored only into a disposable
local target. Production V017 schema validated with no migrations applied,
runtime split-role DML/DDL checks passed, all public site reads and restored
media bytes matched, public inquiry/analytics writes, Studio session and
synthetic asset upload worked, and headless Chrome rendered Studio and restored
public content pages. All temporary production extracts were deleted after the
drill. Remaining acceptance gates are a from-zero host via Ansible, Caddy
DNS-01/TLS, a fresh backup from the restored host and the deploy migration
gate.
