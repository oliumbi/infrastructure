# Infrastructure assumptions

- No production deployment or configuration in `apps` was changed; `apps`
  remains the live rollback target.
- One platform database user with access to all schemas is the accepted role
  model for runtime and one-shot migration; per-site runtime role splitting is
  rejected. Legacy NOLOGIN roles/RLS remain frozen schema objects, not a
  runtime isolation boundary. Backup/monitoring are explicit deployment
  exceptions.
- Web Dockerfiles are built from the `web` repo context; no database credentials
  are passed to web containers.
- Full Ansible/Caddy/monitoring/backup extraction is deferred to the later
  infrastructure phase; the local compose is the implemented local path.
