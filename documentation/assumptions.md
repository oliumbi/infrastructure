# Infrastructure assumptions

- No production deployment or configuration in `apps` was changed; `apps`
  remains the live rollback target.
- Local development uses a single PostgreSQL role for platform convenience.
  Production role separation (runtime/migration/backup/monitoring) is accepted
  direction but not implemented here.
- Web Dockerfiles are built from the `web` repo context; no database credentials
  are passed to web containers.
- Full Ansible/Caddy/monitoring/backup extraction is deferred to the later
  infrastructure phase; the local compose is the implemented local path.
