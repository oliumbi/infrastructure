# Infrastructure design

## Local stack

`compose.local.yaml` defines:

- `postgres` — PostgreSQL 18 with a persistent volume and health check.
- `mailpit` — SMTP sink on 1025 and UI on 8025.
- `platform-migrate` — one-shot Flyway migration (`java -jar app.jar --migrate`) that exits successfully before platform starts.
- `platform` — Spring Boot API on 8080 (startup Flyway disabled), writing assets to the `media-data` volume, sending mail to Mailpit.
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
  `--migrate` job with the platform database user before starting platform and
  gates rollout on its success. No startup migration.
- Current accepted role model is one platform database user owning/accessing all
  schemas (runtime + migration) and needing schema/table ownership or superuser
  for future DDL; this is under review before cutover. Legacy NOLOGIN roles/RLS
  are not a runtime isolation boundary. Backup, restore and monitoring are
  explicit database-access exceptions.
- Cleanup/retention runs inside platform (enabled by default, including
  expired-session purge); infrastructure only triggers/schedules host cleanup.
- Caddy terminates TLS, enforces security headers/rate limits and routes host
  names to the appropriate web container; browsers never reach platform directly
  for web pages. Studio enforces TanStack CSRF middleware plus same-origin login
  route checks and defaults session cookies to Secure/`__Host-`. Rate-limit
  ownership, client-IP trust and actuator/Prometheus exposure still need a
  contract (see open work).
