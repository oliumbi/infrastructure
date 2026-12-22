# AGENTS.md

Read `README.md` and `../standards` before editing.

## Scope

This repo will own hosts, deployment, Caddy, monitoring, backups, secrets and environment manifests. It does not own application logic, schema definitions or product UI.

## Rules

- Keep `../apps` production deployment working until the infrastructure extraction/pilot is proven.
- No secrets in source/docs/logs; secrets come from vault/runtime environment.
- Platform owns migrations; infrastructure triggers the one-shot `--migrate` command before rollout and gates startup on it.
- One platform database user with access to all schemas is the accepted runtime/migration role model; legacy NOLOGIN roles/RLS are not a runtime isolation boundary. Backup/monitoring are explicit DB-access exceptions.
- Environment manifest pins exact image tags/versions; release tags use `vMAJOR.MINOR.PATCH`.
- Keep `README.md` and `documentation/` current (decisions, design, features, operations, assumptions); docs move with behaviour.
- Verification: `docker compose -f compose.local.yaml --env-file .env.local.example config`; after production extraction also Quadlet/Ansible/Caddy/monitoring checks.
- Stop and propose when a deployment/security decision is unresolved.
