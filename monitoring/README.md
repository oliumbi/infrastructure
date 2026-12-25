# Monitoring

The consolidated operations dashboard lives at
`monitoring/grafana/provisioning/dashboards/oliumbi-overview.json` with its
Grafana provisioning config beside it.

## Dashboard layout

One provisioned view (`OliUmbi Overview`, uid `oliumbi-overview`) replaces the
separate legacy Apps/Host dashboards. It has three rows:

1. **Availability** — site/Studio probes, TLS certificate expiry, edge request
   rate, edge 5xx ratio, edge p95 latency, probe duration.
2. **Services, messaging & retention** — service request rate, service 5xx
   ratio, service p95 latency, Hikari pool, messaging queue depth, oldest
   message/queue age, retention freshness (`time() - last_success`) and
   retention failures over 24h.
3. **Host & PostgreSQL** — CPU, memory, root disk, load, network throughput,
   PostgreSQL connections/up/database size.

The dashboard is read-only (`editable: false`); edit the checked-in JSON, not
Grafana UI state. Metrics come from the existing edge/node/Postgres exporters,
service `/actuator/prometheus` endpoints and the platform queue/retention
meters.

## Provisioning scope

`monitoring/grafana/provisioning/` contains the dashboard provider and
Prometheus datasource needed for the consolidated view. Production extraction
still owns Prometheus/Alertmanager/Grafana Quadlet units, scrape/alert rules,
network exposure/PublishPort and the `data-grafana` volume; until those are
extracted, production continues using the `apps` monitoring stack.

`infrastructure/scripts/workspace-check.mjs` validates the dashboard JSON
structure, panel IDs, grid bounds and target queries.
