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
- One platform database user with access to all schemas is the current accepted role
  model for runtime and migration; existing NOLOGIN roles/RLS remain legacy
  schema objects. It is under review before cutover (runtime/DDL separation and
  RLS/roles cleanup) in `platform`/`infrastructure` open work. Backup/monitoring
  are separate deployment exceptions.
- Images are built from each app repo's Dockerfile and will be pinned by
  `vMAJOR.MINOR.PATCH` release tags in the environment manifest.
- Production Ansible/Caddy/monitoring extraction from `apps` is a later step;
  `apps` remains the live production deployment until the split checkpoint.
- Portfolio scope: `infrastructure` hosts the `platform`/`web` production system; `study` and `cv` are independent local/personal projects and have no deployment here unless a new decision adds one.
