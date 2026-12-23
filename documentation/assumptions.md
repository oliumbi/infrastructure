# Infrastructure assumptions

- No production deployment or configuration in `apps` was changed; `apps`
  remains the live rollback target.
- Split database roles are the accepted model: migrator/DDL role for one-shot
  migration and runtime DML-only role for the app (local compose implements both
  via `platform-migrate` + `platform-roles`; production extraction must match).
  Legacy NOLOGIN roles/RLS remain frozen schema objects until schema cleanup;
  backup/monitoring are explicit deployment exceptions.
- Actuator defaults to `health` only; Prometheus is exposed only where explicitly
  enabled (`MANAGEMENT_ENDPOINTS_WEB_EXPOSURE_INCLUDE=health,prometheus`) on the
  private monitoring network.
- Web Dockerfiles are built from the `web` repo context; no database credentials
  are passed to web containers.
- Full Ansible/Caddy/monitoring/backup extraction is deferred to the later
  infrastructure phase; the local compose is the implemented local path.
- Workspace responsibilities are assigned here (bootstrap, contract parity, E2E,
  release pairing); bootstrap/workspace-check/verify/browser smoke and the
  restore drill runbook are implemented; deeper interaction E2E, release pairing
  and full from-zero-host restore acceptance remain open.
