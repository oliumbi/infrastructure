# Infrastructure design

## Local stack

`compose.local.yaml` defines:

- `postgres` — PostgreSQL 18 with a persistent volume and health check.
- `mailpit` — SMTP sink on 1025 and UI on 8025.
- `platform-migrate` — one-shot platform `--migrate` using the migrator/DDL role.
- `platform-roles` — one-shot PostgreSQL `psql` role provisioning
  (`postgres/runtime-role.sql`) granting the runtime DML role schema usage,
  table/sequence DML and `studio` membership.
- `platform` — Spring Boot API on 8080 (startup Flyway disabled, runtime
  DML-only role, actuator exposing health only), writing assets to the
  `media-data` volume, sending mail through Mailpit.
- `studio` (8000), `jublawoma` (8001), `unclet` (8002), `zelglihof` (8003),
  `oliumbi` (8004) — web containers calling `http://platform:8080`.

## Workspace contract

- `infrastructure` owns workspace bootstrap/checkout guidance, the local stack,
  cross-repo contract/parity checks, browser E2E harness, release pairing and
  environment manifests.
- It contains no product code and no duplicated contracts; checks compare the
  owning repos' files/artifacts (`platform` OpenAPI with the `web` client copy,
  generated client freshness, platform/web image tags paired in manifests).

## Production deployment contract

- Environment manifests (`environments/production.json`, `test.json`) pin all
  seven image references (`platform`, five `web-*` sites,
  `infrastructure-caddy`) to immutable `vMAJOR.MINOR.PATCH` tags; unit files
  render `Image={{ images.* }}` and reject mutable tags. Release workflows in
  `platform`, `web` and `infrastructure` publish matching tags after CI.
- Platform owns schema/migrations; infrastructure triggers the one-shot
  `--migrate` job with the migrator/DDL role before starting platform and gates
  rollout on its success. No startup migration.
- Split DB roles: migrator/DDL role owns schemas/tables/Flyway history; runtime
  DML-only role has grants across schemas plus `studio` membership for
  `studio.notification_recipient`/legacy RLS compatibility and cannot run DDL.
  Ansible provisions both from vault; backup/restore/monitoring are explicit
  DB-access exceptions. Legacy NOLOGIN site roles/RLS stay frozen until schema
  cleanup retires them.
- New production units/containers use the `oliumbi-` prefix and distinct names so
  legacy `apps-*` units/containers remain untouched on the same production host
  as the rollback line through cutover; state stays under `/var/lib/apps` so
  restored data and Caddy ACME state carry across.
- Cleanup/retention runs inside platform (enabled by default, including
  expired-session purge); infrastructure triggers/schedules only host cleanup
  and reports freshness/failure metrics.
- Caddy terminates TLS (DNS-01 wildcard), enforces security headers/CSP,
  per-client-IP rate limits (public 20/2s, Studio login 10/min), body limits
  (10 MB public, 55 MB Studio), caching and readable 5xx errors, routing public
  hosts to `web-*` containers. Browsers never reach platform directly; Studio
  enforces TanStack CSRF middleware plus same-origin login route checks and
  defaults session cookies to Secure/`__Host-`. Platform keeps app-level rate
  limits as a backstop and trusts no forwarded headers (web is the only
  internal caller); actuator defaults to `health` only and production enables
  `prometheus` only on the internal network for Prometheus.
- Monitoring extraction is complete: full Prometheus/Alertmanager/Grafana +
  node-exporter/blackbox/postgres-exporter units, rules, runs and the single
  consolidated Grafana overview (`monitoring/grafana/provisioning/dashboards/oliumbi-overview.json`,
  validated by `workspace-check.mjs`). Alerts cover availability, TLS, unit
  failures, disk/DB capacity, backup/host-housekeeping freshness, platform
  retention freshness/failures, 5xx ratios, queue/message failures and
  connections with runbook annotations (`runbooks/alerts.md`).
- Cutover sequencing is in [runbooks/cutover.md](runbooks/cutover.md); restore
  and globals handling in [runbooks/restore.md](runbooks/restore.md).
