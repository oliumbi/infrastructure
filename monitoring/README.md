# Monitoring

Production monitoring runs as podman Quadlet units (`../units/oliumbi-prometheus`,
`oliumbi-alertmanager`, `oliumbi-node-exporter`, `oliumbi-blackbox`, `oliumbi-grafana`,
`oliumbi-postgres-exporter`) and is installed by the ansible `app` role from this
directory.

## Files

| File | Purpose |
| --- | --- |
| `prometheus.yml` | scrape config for node, web/site probes, platform metrics, Caddy admin, postgres-exporter and TLS/cert probes |
| `alerts.yml` | alert rules with runbook links (`documentation/runbooks/alerts.md`) |
| `alertmanager.yml` | ntfy webhook receiver; `__NTFY_WEBHOOK_URL__` replaced from vault |
| `blackbox.yml` | HTTP/TCP probes and per-hostname SNI TLS probes against `edge-caddy` |
| `grafana/provisioning/` | datasource + dashboard provider + the consolidated `oliumbi-overview.json` |

Prometheus and blackbox join `net-platform` (to probe containers) and
`net-monitor` (admin network); admin ports bind to the WireGuard address only.
Platform exposes `/actuator/prometheus` (opt-in via
`MANAGEMENT_ENDPOINTS_WEB_EXPOSURE_INCLUDE=health,prometheus`) on the internal
container network; no port is published. Backup and host-housekeeping write
freshness metrics through the node-exporter textfile collector. Platform
retention exposes `platform_retention_last_success_timestamp_seconds` and
`platform_retention_failures_total`; alerts watch both (8-day tolerance for
the weekly run plus any failure). Runbook owners and first responses are in
`../documentation/runbooks/alerts.md`.

## Consolidated dashboard

`grafana/provisioning/dashboards/oliumbi-overview.json` is the single
provisioned, read-only operational view (UI edits refused), replacing the
legacy separate Apps/Host dashboards. Three rows:

1. **Availability** — site probes, TLS certificate expiry, edge traffic/5xx/p95,
   probe duration.
2. **Services, messaging & retention** — platform request rate/5xx/p95, Hikari
   pool, delivery states, oldest pending/queued age, retention freshness and
   24h failures.
3. **Host & PostgreSQL** — CPU, memory, root disk, load, network, PostgreSQL
   connections/up/database size.

Edit the dashboard JSON in git, never in the UI.
