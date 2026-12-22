# Infrastructure design

## Local stack

`compose.local.yaml` defines:

- `postgres` — PostgreSQL 18 with a persistent volume and health check.
- `mailpit` — SMTP sink on 1025 and UI on 8025.
- `platform` — Spring Boot API on 8080, applying Flyway migrations at startup,
  writing assets to the `media-data` volume, sending mail to Mailpit.
- `studio` (8000), `jublawoma` (8001), `unclet` (8002), `zelglihof` (8003),
  `oliumbi` (8004) — web containers calling `http://platform:8080`.

## Target deployment contract

- Infrastructure pins exact platform/web image tags per environment.
- Platform owns schema/migrations; migration execution uses a separate role.
- Backup, restore and monitoring are explicit database-access exceptions.
- Cleanup/retention runs inside platform; infrastructure only triggers/schedules.
- Caddy terminates TLS, enforces security headers/rate limits and routes host
  names to the appropriate web container; browsers never reach platform directly
  for web pages.
