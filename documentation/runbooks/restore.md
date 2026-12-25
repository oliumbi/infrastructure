# Restore runbook and 2026-12-23 drill

Draft for the split platform. The archive backup -> restore -> migrate ->
runtime path was exercised on 2026-12-23 against the disposable test host's old
`apps` deployment (`2026.11.28-test.3`, Flyway V012) and the production-backup
offline drill on a disposable local target. It is still not a from-zero-host
drill with extracted Ansible/TLS/production SMTP; see the cutover plan
([cutover.md](cutover.md)).

## Archive contract

A backup archive (`apps-<UTC-stamp>.tar.gz.age`) contains:

- `database.dump` — `pg_dump -Fc` of the application database
- `globals.sql` — `pg_dumpall --globals-only` (includes role password hashes)
- `media.tgz` — media root (`/var/lib/apps/media`)
- `manifest.txt` — timestamp, PostgreSQL version, release manifest and running
  image snapshot
- `SHA256SUMS` — checksums with relative names

Treat the extracted directory as secret: it carries role password hashes.
`SHA256SUMS` proves the archive contents; it does not list individual media
files, so compare media files against a source file/hash snapshot when
reconciling a drill.

## Procedure

1. **Decrypt and verify on the workstation.**

   ```sh
   age -d -i <identity> -o apps-<stamp>.tar.gz apps-<stamp>.tar.gz.age
   tar tzf apps-<stamp>.tar.gz > /dev/null
   mkdir extract && tar xzf apps-<stamp>.tar.gz -C extract
   (cd extract && sha256sum -c SHA256SUMS)
   ```

   Stop on any checksum failure. The identity stays off the server.

2. **Restore roles and database on a fresh PostgreSQL 18 target** (no live
   traffic; matching `psql`/`pg_restore` 18 client because dumps contain
   `\restrict`/`\unrestrict` meta-commands). On the extracted stack, the
   `platform-db` container is initialised with the migrator superuser from
   vault (`POSTGRES_USER=apps_migrator` production; test host uses its own
   disposable values). Stop the stack's platform/web units (or only run
   `oliumbi-postgres`), then run the helper on the target host:

   ```sh
   ./ansible/files/restore-globals.sh extract/globals.sql apps_migrator platform-db
   ```

   `restore-globals.sh` strips the self-role `CREATE ROLE <migrator>;` line
   when the current superuser is the migrator, and otherwise defers
   `GRANT ... GRANTED BY <migrator>` lines to `SET ROLE <migrator>` — encoding
   the bare-cluster grantor workaround discovered in the 2026-12-23 drills
   (the legacy manual workaround was to run globals as another superuser, stop
   on the grantor error, then `SET ROLE apps_migrator; GRANT pg_monitor TO
   monitoring WITH INHERIT TRUE;`). Never replay `globals.sql` on a host where
   those roles already exist.

   Set the migrator password from the vault (the archive only has the old
   hash), create the database owned by the migrator/owner role and restore the
   dump as that role:

   ```sh
   psql -U apps_migrator -d postgres \
     -c "ALTER ROLE apps_migrator PASSWORD '<vault-value>'" \
     -c "CREATE DATABASE apps OWNER apps_migrator;"
   pg_restore -U apps_migrator -d apps --exit-on-error database.dump
   ```

   Stop on errors. Verify the Flyway head and compare sampled row counts with
   the source before continuing.

3. **Restore media.** Extract `media.tgz` into `/var/lib/apps/media` with owner
   uid/gid `100:100` (`ASSETS_STORAGE_ROOT` uses the same `images/...` layout),
   then compare file count and SHA-256 values with the source snapshot. A
   media sample must hash identically.

4. **Migrate and provision split roles.** Run the extracted deploy/role path:
   `deploy.yml` restarts `oliumbi-migrate` (the pinned platform image with
   `--migrate` using the migrator/DDL role) and fails rollout if migration
   fails; for the restored baseline this is a no-op at V017. It then provisions
   the runtime DML-only role from `postgres/runtime-role.sql` and the
   monitoring login from vault and verifies logins on the non-loopback
   address. For a manual step, run the same SQL with psql variables
   `runtime_user`/`runtime_password` and confirm DDL is denied for the runtime
   role.

5. **Start platform and web on the restored data.**
   `ansible-playbook playbooks/deploy.yml -e environment=<env>` starts
   `platform` (`PLATFORM_DATABASE_USER`, `PLATFORM_FLYWAY_ENABLED=false`,
   `ASSETS_STORAGE_ROOT=/media`, actuator health+prometheus on internal
   network only) then the five web containers and Caddy; health waits gate
   recording the release manifest. Verify public API reads return restored
   data across sites, one image response hashes identically to restored media,
   and one durable write succeeds. Start Studio/sites; sign in to Studio and
   list content, open content pages, confirm no uncaught page errors, and run
   the public form/upload/CSRF/Mailpit browser checks. If the vault/admin
   password does not match the restored hash, resolve it through the
   documented credential provisioning/reset path; use the test-only smoke
   admin fixture only on a test database.

6. **Close the drill.** Re-enable backups, take and verify a fresh backup from
   the restored host (decrypt, checksum, inspect), record row counts/media
   samples/deviations, and keep old data directories until acceptance.

## Drill record (2026-12-23, pre-extraction legacy stack)

- **Source:** disposable test host running old `apps` `2026.11.28-test.3`
  (PostgreSQL 18.6, Flyway V012, 11 migrations); media 54 files / 9.8 MB.
- **Archive:** generated by the legacy backup script with a disposable drill
  `age` identity; outer archive verified with `tar tzf`; `sha256sum -c
  SHA256SUMS` passed for `database.dump`, `globals.sql`, `manifest.txt`,
  `media.tgz`. `manifest.txt` recorded the old image tags.
- **Target:** disposable local PostgreSQL 18.6 container plus platform image
  built from current source; archive copied over scp (not WireGuard), fresh
  host and Ansible deploy not exercised.
- **Restore:** globals roles created (grantor workaround above), database
  restored, pre-migration row counts matched the source exactly for
  `identity.account` 4, `studio.audit_event` 21, `jublawoma.event` 2,
  `jublawoma.story` 1, `unclet.showcase` 0, `zelglihof.product` 3,
  `zelglihof.article` 1, `assets.image` 9, `assets.document` 0,
  `queue.message` 0, `messaging.message` 6, `analytics.view_daily` 48.
  Media file hashes matched all 54 source files.
- **Migration/roles:** `--migrate` applied V013–V017 (16 migrations total,
  head V017); runtime role from `runtime-role.sql` was granted DML/sequence
  access and `studio`, and DDL failed with `permission denied for schema
  public`.
- **Runtime/UI:** platform health UP, `/actuator/prometheus` 404, public
  endpoints returned 200 with restored content, image GET matched restored
  `lg.jpg` hash, analytics POST 204 added a row; Studio session
  create/validate/list accounts/audit/logout/browser login/dashboard/cookie
  passed; Jublawoma home/story, Zelglihof home/article, Unclet home and oliumbi
  home rendered in headless Chrome without uncaught errors.
- **Deviations:** bare-cluster `globals.sql` grantor failure above; test-host
  bootstrap credential sheet mismatch; disposable identity/local target
  instead of production identity/from-zero host; Caddy/DNS-01/TLS, deploy
  gate and post-restore backup pull not exercised at that time.

## Production-backup offline drill (2026-12-23, pre-extraction legacy stack)

**Ran entirely on a disposable workstation target; production was not restored,
stopped, migrated or modified.** The only production action was the approved
backup script invocation; production stayed online and all public sites/Studio
responded normally afterwards.

- **Backup:** production backup script completed (database dump, media archive,
  manifest, checksums, encryption), rotated to three copies; all production
  containers remained healthy with public endpoints 200.
- **Workstation:** archive copied off the server, decrypted with the production
  recovery identity, outer tar verified, `sha256sum -c SHA256SUMS` passed.
- **Restore target:** fresh disposable local PostgreSQL 18 container; production
  schema head V017 restored; globals required the same bare-cluster grantor
  workaround; `--migrate` with current platform validated 16 migrations and
  completed no-op at V017; `runtime-role.sql` provisioned the runtime DML-only
  role (DML/`studio` membership, DDL denied).
- **Runtime:** platform health UP, `/actuator/prometheus` 404; all public site
  reads 200; restored image bytes matched stored variant hash; analytics POST
  added one view; public Unclet inquiry persisted +1 with notification rows.
- **Studio/browser:** temporary drill admin inserted only into the restored
  disposable copy; session create/validate/list accounts/messages/traffic/
  logout/401 passed; synthetic PNG upload 201 with 7 variants; headless Chrome
  verified Studio login/dashboard/cookie/logout and public home/story/showcase
  pages with no uncaught errors.
- **Reconciliation:** every restored table row count matched source except one
  live `analytics.view_daily` row written between backup and source count;
  restored media aggregate file count, bytes and SHA-256 matched production
  exactly.
- **Limits/deviations:** production snapshot is V017; from-zero host, Caddy
  DNS-01/TLS, extracted Ansible deploy gate, fresh backup from restored host
  and real-provider SMTP remained open; all extracted production data,
  decrypted archive, containers and drill image were deleted after the drill.

## Extracted-stack local verification (2026-12-25)

- `ops-check.mjs`, release manifest tests, Ansible syntax-check, Quadlet
  generation (19 units), promtool (22 rules), amtool, blackbox and Caddy build
  passed locally.
- Compose smoke + seeded browser smoke passed with live Mailpit worker
  delivery from public newsletter/contact/Uncle-T forms, Studio upload, CSRF
  403 browser checks and degraded mode. Full test-server rehearsal (from-zero
  Ansible, DNS-01/TLS, restored backup, fresh backup, real SMTP provider) is
  still required before production cutover.
