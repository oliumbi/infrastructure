# Infrastructure assumptions

- No production deployment or configuration in `apps` was changed; `apps`
  remains the live rollback target.
- Current accepted role model is one platform database user with access to all
  schemas for runtime and one-shot migration; it is under review before cutover.
  Legacy NOLOGIN roles/RLS remain frozen schema objects, not a runtime isolation
  boundary. Backup/monitoring are explicit deployment exceptions.
- Web Dockerfiles are built from the `web` repo context; no database credentials
  are passed to web containers.
- Full Ansible/Caddy/monitoring/backup extraction is deferred to the later
  infrastructure phase; the local compose is the implemented local path.
- Workspace responsibilities are assigned here (bootstrap, contract parity, E2E,
  release pairing) but the tooling/scripts are not implemented yet.
