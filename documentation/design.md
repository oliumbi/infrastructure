# Infrastructure design

## Local stack

`compose.local.yaml` defines:

- `postgres` — PostgreSQL 18 with a persistent volume and health check.
- `mailpit` — SMTP sink on 1025 and UI on 8025.
- `platform-migrate` — one-shot Flyway migration (`java -jar app.jar --migrate` using the migrator/DDL role) that exits successfully before roles/platform.
- `platform-roles` — one-shot PostgreSQL `psql` role provisioning (`postgres/runtime-role.sql`) granting the runtime DML role schema usage, table/sequence DML and `studio` membership; exits before platform starts.
- `platform` — Spring Boot API on 8080 (startup Flyway disabled, runtime DML-only role, actuator exposing health only), writing assets to the `media-data` volume, sending mail to Mailpit.
- `studio` (8000), `jublawoma` (8001), `unclet` (8002), `zelglihof` (8003),
  `oliumbi` (8004) — web containers calling `http://platform:8080`.

## Workspace contract

- `infrastructure` owns workspace bootstrap/checkout guidance, the local stack,
  cross-repo contract/parity checks, browser E2E harness and release pairing.
- It contains no product code and no duplicated contracts; checks compare the
  owning repos' files/artifacts (`platform` OpenAPI with the `web` client copy,
  generated client freshness, platform/web release pairing).
- Current compose build contexts expect sibling checkouts (`../platform`,
  `../web`); the workspace scripts must make that dependency and its checks
  explicit.

## Target deployment contract

- Infrastructure pins exact platform/web image tags per environment.
- Platform owns schema/migrations; infrastructure triggers the one-shot
  `--migrate` job with the migrator/DDL role before starting platform and gates
  rollout on its success. No startup migration.
- Split DB roles (2026-12-23): migrator/DDL role owns schemas/tables/Flyway
  history; runtime DML-only role has grants across schemas plus `studio`
  membership for `studio.notification_recipient`/legacy RLS compatibility and
  cannot run DDL. Local compose provisions both; production must do the same.
  Legacy NOLOGIN site roles/RLS stay frozen until schema cleanup retires them.
  Backup, restore and monitoring are explicit database-access exceptions.
- Cleanup/retention runs inside platform (enabled by default, including
  expired-session purge); infrastructure only triggers/schedules host cleanup.
- Caddy terminates TLS, enforces security headers/rate limits and routes host
  names to the appropriate web container; browsers never reach platform directly
  for web pages. Studio enforces TanStack CSRF middleware plus same-origin login
  route checks and defaults session cookies to Secure/`__Host-`. Direction:
  edge/Caddy/web own browser client-IP limits and platform owns app-level
  limits for public API/login endpoints with a distinct rate-limit error code;
  actuator defaults to `health` only and `prometheus` is opt-in only on the
  private monitoring network. Rate-limit/edge implementation still open.
- Monitoring extraction owns one consolidated Grafana overview
  (`monitoring/grafana/provisioning/dashboards/oliumbi-overview.json`) covering
  availability, edge/service traffic, messaging/retention and host/PostgreSQL,
  with provisioning config validated by `scripts/workspace-check.mjs`.
  Prometheus/Alertmanager/Grafana units, scrape/alert rules and deployment
  verification are extracted with cutover (decided 2026-12-25); cutover
  sequencing is in [runbooks/cutover.md](runbooks/cutover.md).
