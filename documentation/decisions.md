# Infrastructure decisions

- Local development uses one Docker Compose stack with PostgreSQL 18, Mailpit,
  platform, Studio and the four public web sites.
- Web containers receive only `PLATFORM_URL`, timeout and secure-cookie
  settings; database credentials are passed only to platform.
- Platform owns Flyway migrations and runs them on startup in local development.
  Production keeps the accepted direction of an explicit one-shot migration
  command/role from the ADR set.
- Images are built from each app repo's Dockerfile and will be pinned by
  `vMAJOR.MINOR.PATCH` release tags in the environment manifest.
- Production Ansible/Caddy/monitoring extraction from `apps` is a later step;
  `apps` remains the live production deployment until the split checkpoint.
