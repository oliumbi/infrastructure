# Infrastructure decisions

- Local development uses one Docker Compose stack with PostgreSQL 18, Mailpit,
  a one-shot `platform-migrate` job, platform, Studio and the four public web sites.
- `infrastructure/compose.local.yaml` is the local workspace entry point for now;
  `standards` remains the handbook, with no separate workspace/bootstrap repo
  introduced for this split.
- Web containers receive only `PLATFORM_URL`, timeout and secure-cookie
  settings; database credentials are passed only to platform/migration.
- Platform owns Flyway migrations and exposes a one-shot `--migrate` command;
  local compose runs `platform-migrate` before starting platform, and app
  startup migration is disabled by default. Production triggers the same
  one-shot command before rollout.
- One platform database user with access to all schemas is the accepted role
  model for runtime and migration; existing NOLOGIN roles/RLS remain legacy
  schema objects. Backup/monitoring are separate deployment exceptions.
- Images are built from each app repo's Dockerfile and will be pinned by
  `vMAJOR.MINOR.PATCH` release tags in the environment manifest.
- Production Ansible/Caddy/monitoring extraction from `apps` is a later step;
  `apps` remains the live production deployment until the split checkpoint.
