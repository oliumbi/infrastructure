# Cutover plan

Status: draft plan; production remains on `apps`. This runbook describes the
high-level approach for replacing `apps` with `platform` + `web` + the extracted
`infrastructure` deployment. Details that need an owner decision are listed at
the bottom and tracked in `documentation/work/open-work.md`.

## Principles

- The final cutover deploys on the **same production host**; the process is
  rehearsed end-to-end on the **test server** first.
- The cutover is a replacement deployment, not an in-place rewrite of `apps`.
  On the production host, keep the old `apps` units/configuration, database
  backup, media and rollback notes untouched until acceptance.
- Database schema is frozen at the V017 baseline through cutover. Schema
  redesign/consolidation is a separate post-cutover project
  (`../../platform/documentation/work/schema-evolution.md`).
- During the cutover freeze, accept only bug/security/cutover-blocker changes;
  defer new feature scope and schema redesign.
- Every deploy gate is observable: migration job status, health checks, smoke
  checks, backup freshness and rollback target manifest.

## Decided scope (2026-12-25)

- Final target: same production host; rehearsal: test server.
- Cutover blockers: live SMTP/Mailpit worker verification and public
  form/upload/CSRF browser checks. Template registry/preview, notification
  templates, campaign parity, content-validation parity, field-error mapping
  and audit labels are accepted post-cutover debt.
- Cutover window: short maintenance/write freeze to avoid split-brain writes.
- Feature work: frozen to cutover blockers until cutover; resume small releases
  after a short stabilization window.
- Schema redesign/consolidation: starts after the same stabilization window,
  beginning with inventory on a restored copy before choosing scope.
- Monitoring: extract the full Prometheus/Alertmanager/Grafana stack and rules
  with cutover.
- Design tokens: leave the in-progress `design` v0.23.0 working tree untouched
  for now; resolve consumer pins once that design work lands. Existing
  `v0.19.0` remains the pinned baseline.

## Phase 0 - Freeze and release prep

- Freeze feature work; cutover blockers only.
- Confirm the exact production maintenance window/date (only scheduling detail
  not yet fixed).
- Decide release pairing: image registry/names, exact `vMAJOR.MINOR.PATCH` tags,
  environment manifest and rollback manifest.
- Move/copy canonical ADRs and the migration plan to stable homes, or record
  the archive/link plan before `apps` is archived.

Exit: owner-approved window and release manifest format.

## Phase 1 - Extract production operations into `infrastructure`

Copy/adapt from `apps` without changing the live deployment:

- Ansible roles/playbooks, Quadlet/systemd units, ports/network topology.
- Caddy routes, TLS/DNS-01, security headers, body limits and edge rate limits.
- Prometheus/Alertmanager/Grafana provisioning, including the consolidated
  `oliumbi-overview` dashboard, alert rules and runbooks/owners.
- Backup/restore scripts, secrets/vault contract, monitoring/backup roles and
  environment manifest.
- Encode the `globals.sql` grantor workaround from
  `documentation/runbooks/restore.md` into the backup/restore procedure.
- Provision the split database contract through Ansible/vault: migrator/DDL
  owner runs only `--migrate`; runtime role is DML-only with `studio` membership
  and no DDL; backup/monitoring are explicit read-only exceptions.

Exit: extracted configs validate offline/local; no production units change yet.

## Phase 2 - Rehearse on the test server

Rehearse the complete production procedure on the test server, not the live
host:

1. Apply the extracted Ansible/bootstrap path to the test server; establish
   identity/WireGuard and storage.
2. Provision PostgreSQL 18 and the split roles from vault; obtain DNS-01/TLS
   certificates for the test names.
3. Restore an approved backup or the test-host data set to the test server only
   (verify checksums, row counts and media hashes).
4. Run the one-shot migration gate (`platform --migrate` with the migrator role)
   and gate service startup on success (expect no-op at V017 for the current
   backup, or apply additive migrations if a pre-cutover change was accepted).
5. Start `platform` with the runtime DML-only role and start `web`; bring up
   Prometheus/Alertmanager/Grafana and the extracted alert rules/dashboard.
6. Verify: health, all public sites/Studio, public API reads, restored media
   bytes, public inquiry/analytics writes, public form/upload/CSRF browser
   checks, Studio login/session/upload/browser pages, live SMTP/Mailpit worker
   delivery, retention execution and metrics, monitoring alerts.
7. Take a fresh backup from the restored test server and verify it can be
   decrypted, checksummed and inspected.

Exit: full rehearsal passes on the test server; repeat if there is a fix or a
material production data change.

## Phase 3 - Cutover on the production host

After owner approval, the passed test-server rehearsal, and a short announced
maintenance/write-freeze window:

1. Put `apps` into its maintenance/write-freeze mode so no split-brain writes
   occur while switching hosts in place.
2. Take the final production backup and verify it; keep the existing `apps`
   database, media and deployment artifacts as the rollback line.
3. Run the extracted Ansible/Quadlet deployment on the same production host:
   stop old app units, deploy the extracted configuration, run the one-shot
   migration job with the migrator role, gate platform rollout on success, start
   `platform` with the runtime DML-only role, start `web` and switch Caddy
   upstreams/routes. Do not carry data into a different host.
4. Run the production cutover checklist:
   - all public sites and Studio load through Caddy/TLS;
   - images/documents match restored media;
   - public form writes, Studio login/logout/CSRF and session cookie;
   - queue worker/mail delivery and retention metrics;
   - monitoring alerts/dashboard and backup freshness scheduled.
5. If verification fails, restore/re-enable the preserved `apps` stack on the
   same host using the pre-cutover backup/media/configuration and rollback
   manifest; record the failed gate.
6. Once accepted, keep the `apps` artifacts/backup as rollback evidence through
   the stabilization window and take a fresh backup from the new stack.

Exit: owner accepts production on the replacement stack on the production host;
post-cutover stabilization window starts.

## Phase 4 - Post-cutover stabilization and archive

- Monitor errors, 5xx, queues, retention, backups and site availability through
  the observation window.
- Apply only fixes; feature delivery resumes under the normal change cadence.
- After the owner accepts stabilization: archive `apps`/move canonical decisions
  to stable homes, tag/publish releases as needed, and start the separate schema
  redesign/consolidation project.

## Rollback line

On the same production host, keep `apps` deployment configuration, database
dump/media backup and previous image manifest available until explicit
acceptance. A migration failure or failed cutover check is a stop/rollback
event, not a reason to repair production in place. New schema changes cannot be
applied before cutover; after cutover, rollback relies on the pre-cutover backup
and compatible additive migrations as defined in `schema-evolution.md`.

## Remaining decision

- Exact production cutover date/window (after the test-server rehearsal passes).
- Image registry/release pairing and rollback manifest format.
