# Infrastructure decisions

- Local development uses one Docker Compose stack with PostgreSQL 18, Mailpit,
  a one-shot `platform-migrate` job, platform, Studio and the four public web sites.
- `infrastructure` is the workspace owner: local compose, bootstrap/checkout guidance, cross-repo contract/parity checks, browser E2E harness and release pairing live here; no product code belongs in this repo. `standards` remains the handbook and no separate workspace repo is introduced.
- Web containers receive only `PLATFORM_URL`, timeout and secure-cookie
  settings; database credentials are passed only to platform/migration.
- Platform owns Flyway migrations and exposes a one-shot `--migrate` command;
  local compose runs `platform-migrate` before starting platform, and app
  startup migration is disabled by default. Production triggers the same
  one-shot command before rollout.
- Database roles are split (2026-12-23): `POSTGRES_MIGRATOR_USER`/`PLATFORM_MIGRATION_DATABASE_USER` owns schemas/tables/Flyway and runs the one-shot migration; `PLATFORM_DATABASE_USER` is the DML-only runtime role (`studio` membership for the notification view/legacy RLS compatibility) provisioned by `platform-roles` (`postgres/runtime-role.sql`). Legacy site roles/RLS are retired in the later schema cleanup project. Backup/restore/monitoring remain explicit DB-access exceptions.
- Images are built from each app repo's Dockerfile and will be pinned by
  `vMAJOR.MINOR.PATCH` release tags in the environment manifest.
- Production Ansible/Caddy/monitoring extraction from `apps` is a later step;
  `apps` remains the live production deployment until the split checkpoint.
- Portfolio scope: `infrastructure` hosts the `platform`/`web` production system; `study` and `cv` are independent local/personal projects and have no deployment here unless a new decision adds one.
- Security/availability directions (2026-12-23): edge/Caddy/web enforce browser client-IP rate limits and security headers, while platform enforces app-level limits for public API/login endpoints with a distinct rate-limit error code; actuator exposure defaults to `health` only (`prometheus` opt-in only on the private monitoring network); observability baseline is structured request/error logs with request IDs, restricted metrics/health and basic alerts (platform down/5xx, queue/worker stuck, backup stale, retention failed, disk/media); local verification should use compose-backed default checks with an explicit fast mode.
- Cutover/delivery/schema (decided 2026-12-25): cutover is rehearsed on the test server and finally runs on the same production host during a short maintenance/write-freeze window with `apps` preserved for rollback; cutover blockers are live SMTP/Mailpit + public form/upload/CSRF browser checks; feature work resumes after a short stabilization window; schema redesign starts after stabilization with restored-copy inventory first; full monitoring extraction happens with cutover; in-progress design v0.23.0 work and consumer pins are left untouched for now.
