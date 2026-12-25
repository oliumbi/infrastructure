# Cutover plan

Status: draft plan; production remains on `apps`. This runbook describes the
high-level approach for replacing `apps` with `platform` + `web` + the extracted
`infrastructure` deployment. Details that need an owner decision are listed at
the bottom and tracked in `documentation/work/open-work.md`.

## Principles

- The cutover is a replacement deployment, not an in-place rewrite of `apps`.
- Production `apps`, its database, media and DNS stay untouched as the rollback
  line until the replacement host passes a from-zero rehearsal and the cutover
  verification.
- Database schema is frozen at the V017 baseline through cutover. Schema
  redesign/consolidation is a separate post-cutover project
  (`../../platform/documentation/work/schema-evolution.md`).
- During the cutover freeze, accept only bug/security/cutover-blocker changes;
  defer new feature scope and schema redesign.
- Every deploy gate is observable: migration job status, health checks, smoke
  checks, backup freshness and rollback target manifest.

## Phase 0 - Decisions and freeze

Before extraction or rehearsal:

- Confirm the replacement host and cutover window with the owner.
- Decide which open parity gaps are cutover blockers vs accepted post-cutover
  work (templates/notifications, campaign parity, live SMTP, content validation
  parity, field-error mapping, audit labels).
- Freeze feature work; cutover blockers only.
- Decide release pairing: image registry/names, exact `vMAJOR.MINOR.PATCH` tags,
  environment manifest and rollback manifest.
- Move/copy canonical ADRs and the migration plan to stable homes, or record
  the archive/link plan before `apps` is archived.

Exit: owner-approved scope, target host, window, release tags/manifest format.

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

## Phase 2 - Build and rehearse a replacement host from zero

Start from a fresh host, not the live one:

1. Build the host through the extracted Ansible/bootstrap path; establish
   identity/WireGuard and storage.
2. Provision PostgreSQL 18 and the split roles from vault; obtain DNS-01/TLS
   certificates for the target names.
3. Take an approved fresh production backup; restore it to the replacement
   host only (verify checksums, row counts and media hashes).
4. Run the one-shot migration gate (`platform --migrate` with the migrator role)
   and gate service startup on success (expect no-op at V017 for the current
   backup, or apply additive migrations if a pre-cutover change was accepted).
5. Start `platform` with the runtime DML-only role and start `web`.
6. Verify: health, all public sites/Studio, public API reads, restored media
   bytes, public inquiry/analytics writes, Studio login/session/upload/browser
   pages, mail/worker/queue, retention execution and metrics, monitoring alerts.
7. Take a fresh backup from the restored host and verify it can be decrypted,
   checksummed and inspected.

Exit: full rehearsal passes on the disposable replacement host; repeat if there
is a fix or a material production data change.

## Phase 3 - Cutover window

After owner approval and a passed rehearsal:

1. Announce the maintenance window and put `apps` into its maintenance/write
   freeze mode (or otherwise ensure no split-brain writes during the window).
2. Take the final production backup and verify it.
3. Deploy the pinned platform/web/infrastructure release to the replacement
   host: run the one-shot migration job, gate rollout on success, then start
   `platform` and `web`; switch DNS/traffic only after local/staging
   verification.
4. Run the cutover checklist:
   - all public sites and Studio load through Caddy/TLS;
   - images/documents match restored media;
   - public form writes, Studio login/logout/CSRF and session cookie;
   - queue worker/mail delivery and retention metrics;
   - monitoring alerts/backup freshness scheduled.
5. If verification fails, roll back to `apps` using the preserved host,
   database, media, DNS/TTL and rollback manifest; record the failed gate and
   do not retire `apps`.
6. Once accepted, keep `apps` untouched as the rollback target through the
   observation window and keep a fresh backup from the replacement host.

Exit: owner accepts production on the replacement stack; post-cutover
stabilization window starts.

## Phase 4 - Post-cutover stabilization and archive

- Monitor errors, 5xx, queues, retention, backups and site availability through
  the observation window.
- Apply only fixes; feature delivery resumes under the normal change cadence.
- After the owner accepts stabilization: archive `apps`/move canonical decisions
  to stable homes, tag/publish releases as needed, and start the separate schema
  redesign/consolidation project.

## Rollback line

Keep `apps` deployment configuration, database dump/media backup, DNS records
and the previous image manifest available until explicit acceptance. A migration
failure or failed cutover check is a stop/rollback event, not a reason to repair
production in place. New schema changes cannot be applied before cutover; after
cutover, rollback relies on the pre-cutover backup and compatible additive
migrations as defined in `schema-evolution.md`.

## Decisions needed

- Target host and cutover window/announcement approach.
- Which parity gaps block cutover.
- Whether cutover includes a write freeze and how long.
- Image registry/release pairing and rollback manifest format.
