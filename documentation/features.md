# Infrastructure features

- `compose.local.yaml` — one-command local stack for PostgreSQL, Mailpit,
  platform and all five web sites.
- `.env.local.example` — non-secret local development defaults.
- Platform health check (`/actuator/health`) gates web container startup.

Production Ansible, Caddy, systemd/Quadlet units, monitoring, backup and deploy
workflows are still in `apps` pending the infrastructure extraction phase.
