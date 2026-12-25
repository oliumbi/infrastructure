# Infrastructure assumptions

- No production deployment or configuration in `apps` was changed; `apps`
  remains the live rollback target at `2026.12.21.3` / V017.
- Split database roles are the accepted model: migrator/DDL role for one-shot
  migration and runtime DML-only role for the app (local compose implements both
  via `platform-migrate` + `platform-roles`; production Ansible provisions the
  runtime role from `postgres/runtime-role.sql` and the monitoring login after
  `oliumbi-migrate`). Legacy NOLOGIN roles/RLS remain frozen schema objects until
  schema cleanup; backup/monitoring are explicit deployment exceptions.
- Actuator defaults to `health` only; production enables
  `prometheus` only via `MANAGEMENT_ENDPOINTS_WEB_EXPOSURE_INCLUDE=health,prometheus`
  on the internal container network; no platform port is published.
- Platform is the only caller seen by platform rate limits: Caddy enforces
  browser client-IP limits, platform keeps app-level limits with
  `PLATFORM_RATE_LIMIT_TRUST_FORWARDED_HEADERS=false` (no trusted proxy headers
  are accepted behind web).
- Web Dockerfiles are built from the `web` repo context; no database or SMTP
  credentials are passed to web containers.
- Production operations now live in this repo (`ansible/`, `units/`, `caddy/`,
  `monitoring/`, `environments/`, `postgres/`) and use the `oliumbi-` unit/container
  prefix so legacy `apps-*` deployment artifacts stay intact on the same
  production host during cutover/rollback. State paths `/var/lib/apps/*` are
  preserved so restored data and Caddy ACME state carry over.
- Environment manifests pin immutable `vMAJOR.MINOR.PATCH` image tags for
  platform, the five web sites and Caddy; publishing is done by per-repo release
  workflows on matching tags. `v0.1.0` was published for platform, web and
  infrastructure on 2026-12-25 and all seven images are publicly pullable from
  ghcr; CI on all three repos is green.
- Passive monitoring is installed by Ansible and runs on the host; the test-host
  overlay stops production-hostname monitoring and routes mail to Mailpit.
- Local verification is compose-backed by default with an explicit `--fast`
  mode; browser checks require a local Chrome/Chromium/Edge and do not silently
  skip. Live Mailpit worker verification is proven in the compose stack; the
  test-server rehearsal must still prove real-provider SMTP, DNS-01/TLS, restore
  and a fresh backup.
- Current local `design` working tree has unrelated uncommitted v0.23.0 work;
  consumer pins still say v0.19.0 and `workspace-check` reports those three pin
  failures until that design work lands (intentionally left untouched).
