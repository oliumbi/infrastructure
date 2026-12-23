# Infrastructure features

- `compose.local.yaml` — one-command local stack for PostgreSQL, Mailpit,
  one-shot migration, platform and all five web sites.
- `.env.local.example` — non-secret local development defaults.
- Platform health check (`/actuator/health`) gates web container startup;
  `platform-migrate` completion gates platform startup.
- Workspace owner (decided, tooling still to implement): bootstrap/checkout
  guidance, cross-repo contract/parity checks, browser E2E harness, release
  pairing and environment manifest.

Production Ansible, Caddy, systemd/Quadlet units, monitoring, backup and deploy
workflows are still in `apps` pending the infrastructure extraction phase.
`study` and `cv` are local-only and not hosted here.
