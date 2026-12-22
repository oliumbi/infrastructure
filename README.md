# Infrastructure

Deployment, hosts, Caddy, monitoring, backups, secrets and environment manifests for OliUmbi projects.

**Status:** Reserved for extraction — current configuration lives in `../apps/ansible`, `../apps/infrastructure` and deployment docs. Extraction happens after the platform/web contracts are proven (or as a small pilot for other projects).

## What this repo will own

- Hosts, Ansible, Caddy, monitoring, backups, secrets, image pinning, deploy workflows
- Environment manifest pinning exact platform/web image tags and versions per environment
- Explicit backup/restore/monitoring/migration access contracts

## Rules

- App repos own Dockerfiles/build/tests; infrastructure owns runtime config, secrets, deployment and manifest.
- Platform owns migrations; infrastructure triggers the platform one-shot migration command with a separate migration role.
- Backup/restore/monitoring are explicit DB-access exceptions; runtime app roles stay least-privilege.
- Cleanup/retention runs inside platform; infrastructure only triggers/schedules and cleans host artifacts.
- Release tags use `vMAJOR.MINOR.PATCH`.
