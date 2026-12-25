# Cutover plan

Status: production operations are extracted into `infrastructure` and verified
offline/local (2026-12-25); test-server rehearsal and production cutover remain
to be executed. Production remains on `apps` (`2026.12.21.3`, V017), and `apps`
is untouched as the live rollback target.

## Principles

- The final cutover deploys on the **same production host**; the process is
  rehearsed end-to-end on the **test server** first.
- The cutover is a replacement deployment, not an in-place rewrite of `apps`.
  On the production host, keep the old `apps` units/configuration, database
  backup, media and rollback notes untouched until acceptance. New `oliumbi-*`
  units/containers use distinct names and preserve `/var/lib/apps/{postgres,
  media,caddy-data,caddy-config}` so data and ACME state carry across without
  colliding with the legacy stack.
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
  form/upload/CSRF browser checks. Local browser/Mailpit delivery now passes
  (`scripts/browser-smoke.mjs`): newsletter confirmation+welcome, contact,
  Uncle-T inquiry, Studio upload, CSRF 403s. Real-provider SMTP delivery is
  checked in the test-server rehearsal. Template registry/preview,
  notification templates, campaign parity, content-validation parity,
  field-error mapping and audit labels are accepted post-cutover debt.
- Cutover window: short maintenance/write freeze to avoid split-brain writes.
- Feature work: frozen to cutover blockers until cutover; resume small releases
  after a short stabilization window.
- Schema redesign/consolidation: starts after the same stabilization window,
  beginning with inventory on a restored copy before choosing scope.
- Monitoring: extract the full Prometheus/Alertmanager/Grafana stack and rules
  with cutover — done in `infrastructure/monitoring` + `units/oliumbi-*`.
- Design tokens: leave the in-progress `design` v0.23.0 working tree untouched
  for now; resolve consumer pins once that design work lands. Existing
  `v0.19.0` remains the pinned baseline.

## Phase 0 - Freeze and release prep (implemented 2026-12-25)

- Freeze feature work; cutover blockers only.
- Release pairing format resolved: `environments/{production,test}.json` pin
  `platform`, five `web-*` sites and `infrastructure-caddy` to immutable
  `vMAJOR.MINOR.PATCH` tags; per-repo `publish.yml` workflows publish them
  after CI; `scripts/release.mjs check` validates; Ansible renders images from
  the manifest and rejects mutable tags. `v0.1.0` tags were pushed for
  platform/web/infrastructure on 2026-12-25, publish workflows succeeded and
  all seven images are publicly pullable from ghcr.
- Confirm the exact production maintenance window/date (only scheduling detail
  not yet fixed).
- Move/copy canonical ADRs and the migration plan to stable homes, or record
  the archive/link plan before `apps` is archived.

Exit: owner-approved window, release tags published and image tags verified.

## Phase 1 - Extract production operations into `infrastructure` (done)

Extracted without changing the live deployment:

- Ansible roles/playbooks (`infrastructure/ansible/`), `oliumbi-*` Quadlet units
  (`infrastructure/units/`), ports/network topology, vault contract.
- Caddy routes, TLS/DNS-01, security headers/CSP, body limits and edge rate
  limits (`infrastructure/caddy/`).
- Prometheus/Alertmanager/Grafana provisioning and units, consolidated
  `oliumbi-overview` dashboard, alert rules with runbook links
  (`infrastructure/monitoring/`, `units/oliumbi-*`, `runbooks/alerts.md`).
- Backup/housekeep/dyndns scripts/timers, restore globals helper encoding the
  bare-cluster grantor workaround, and environment manifests.
- Split database contract: `oliumbi-migrate` one-shot with migrator/DDL role,
  runtime DML-only role provisioned from `postgres/runtime-role.sql`, monitoring
  login, read-only exporter.

Validation evidence: `ops-check.mjs`, release tests, Ansible syntax-check,
Quadlet generator (19 files), promtool (22 rules), amtool, blackbox config and
Caddy image build; details in `documentation/operations.md`.

Exit: extracted configs validate offline/local; no production units changed yet.

## Phase 2 - Rehearse on the test server

Rehearse the complete production procedure on the test server, not the live
host:

1. Apply the extracted Ansible/bootstrap path to the test server with
   `inventory-test.yml`, `-e environment=test`, using
   `ansible/files/test/make-vault.py` for disposable credentials; establish
   identity/WireGuard, storage and timers.
2. Provision PostgreSQL 18 with the migrator initial superuser; run the test
   overlay (`playbooks/test-host.yml`) for sslip.io Caddy with Let's Encrypt
   TLS and Mailpit. (The overlay replaces `ZELGLIHOF_PUBLIC_URL` and SMTP with
   Mailpit.) For the production-SMTP portion of rehearsal, use the real vault
   on the test server with a test-data copy and disable the Mailpit override.
3. Restore an approved production backup to the test server only:
   decrypt/verify checksums; restore globals via
   `ansible/files/restore-globals.sh`; create the `apps` database owned by the
   migrator; `pg_restore`; restore media to `/var/lib/apps/media` preserving
   100:100 and verify counts/hashes against the source snapshot.
4. Run `playbooks/deploy.yml -e environment=test` (or `site.yml`): the app role
   runs `oliumbi-migrate` (`platform --migrate` with the migrator role) before
   platform starts (expect no-op at V017 for the current backup), provisions
   the runtime DML-only role and monitoring login, starts platform/web/Caddy,
   waits for health and records active/previous manifests; verify migration
   failed start would block rollout.
5. Start monitoring (`oliumbi-prometheus` ... `oliumbi-grafana`) and verify scrapes,
   alert evaluation, consolidated dashboard and runbook links (test names may
   require adjusting probe targets via test overlay; production probes run on
   the production host).
6. Verify: health, all public sites/Studio, public API reads, restored media
   bytes, public inquiry/analytics writes, public form/upload/CSRF browser
   checks (reuse `scripts/browser-smoke.mjs` against test URLs or equivalent
   Playwright/CDP script), Studio login/session/upload/browser pages, live SMTP
   worker delivery (Mailpit sink first, then real-provider test recipient if
   approved), retention execution and metrics, backup/host timers. Seed
   `playbooks/test-smoke-admin.yml -e environment=test` only if needed for
   browser login; never on production.
7. Take a fresh backup with `playbooks/backup.yml` from the restored test
   server, pull/decrypt/verify it, and verify `restore-globals.sh` plus
   `runtime-role.sql` work on a clean target; record row/media reconciliation
   and deviations.

Exit: full rehearsal passes on the test server; repeat if there is a fix or a
material production data change.

## Phase 3 - Cutover on the production host

After owner approval, the passed test-server rehearsal, and a short announced
maintenance/write-freeze window:

1. Put `apps` into its maintenance/write-freeze mode so no split-brain writes
   occur while switching hosts in place.
2. Take the final production backup (`ansible-playbook playbooks/backup.yml` on
   the legacy deployment or its existing timer) and verify it; keep the
   existing `apps` database directory, media and deployment artifacts untouched
   as the rollback line.
3. Run the extracted Ansible deployment on the same production host:
   `ansible-playbook playbooks/site.yml -e environment=production`
   (or `deploy.yml` if base/host setup is already done). Ensure old `apps-*`
   units are stopped during the write freeze so old/new ports 80/443 and
   `/var/lib/apps` state do not conflict, but do not delete old units/configs.
   The app role pulls pinned images, runs `oliumbi-migrate` with the migrator role
   (expect no-op at V017), provisions the runtime/monitoring logins, starts
   `platform` then `web-*` and `oliumbi-caddy`, and records active/previous
   manifests. Do not carry data into a different host.
4. Run the production cutover checklist:
   - all public sites and Studio load through Caddy/TLS (DNS-01 wildcard);
   - restored media/images/documents match the source;
   - public form writes, Studio login/logout/CSRF and session cookie;
   - queue worker/mail delivery and retention metrics;
   - monitoring alerts/dashboard, backup freshness scheduled and timers active
     (`dyndns_enabled=true` when DNS updates are approved);
   - `apps` artifacts remain preserved.
5. If verification fails, restore/re-enable the preserved `apps` stack on the
   same host using the pre-cutover backup/media/configuration and active
   manifest; record the failed gate and stop/rollback rather than repairing
   production in place.
6. Once accepted, keep `apps` artifacts/backup as rollback evidence through the
   stabilization window and take a fresh backup from the new stack.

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

On the same production host, keep `apps` deployment configuration/units
(`apps-*`, `/etc/default/apps-*`), database dump/media backup and previous
image manifest available until explicit acceptance. A migration failure or
failed cutover check is a stop/rollback event, not a reason to repair
production in place. New schema changes cannot be applied before cutover; after
cutover, rollback relies on the pre-cutover backup and compatible additive
migrations as defined in `schema-evolution.md`. `playbooks/rollback.yml`
re-applies the previous `oliumbi-*` release manifest for post-cutover release
rollbacks.

## Remaining decisions / execution gates

- Exact production cutover date/window (after the test-server rehearsal passes).
- Run the test-server rehearsal with published `v0.1.0` images and record
  evidence here.
- Real-provider SMTP test recipient approval for rehearsal (Mailpit path is
  already verified locally).
