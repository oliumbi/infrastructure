# AGENTS.md

Read `README.md` and `../standards` before editing.

## Scope

This repo is the workspace entry point (bootstrap, local compose, cross-repo contract/parity checks, browser E2E harness, release pairing) and eventually owns hosts, deployment, Caddy, monitoring, backups, secrets and environment manifests. It does not own application logic, schema definitions or product UI.

## Rules

- Keep `../apps` production deployment working until the infrastructure extraction/pilot is proven; do not edit `apps` during portfolio alignment.
- No secrets in source/docs/logs; secrets come from vault/runtime environment.
- Platform owns migrations; infrastructure triggers the one-shot `--migrate` command before rollout and gates startup on it.
- Current accepted role model is one platform database user; it is under review before cutover (tracked in `documentation/work/open-work.md`). Backup/monitoring are explicit DB-access exceptions.
- Environment manifest pins exact image tags/versions; release tags use `vMAJOR.MINOR.PATCH`.
- Keep `README.md`, `AGENTS.md` and `documentation/` current (decisions, design, features, operations, assumptions, work); docs move with behaviour.
- Verification: `docker compose -f compose.local.yaml --env-file .env.local.example config`; after production extraction also Quadlet/Ansible/Caddy/monitoring checks. Workspace build/contract/E2E checks are still to be added.
- Stop and propose when a deployment/security decision is unresolved.
