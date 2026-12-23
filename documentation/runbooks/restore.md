# Restore runbook and 2026-12-23 drill

Draft for the split platform. The archive backup → restore → migrate → runtime
path was exercised on 2026-12-23 against the disposable test host's old `apps`
deployment (`2026.11.28-test.3`, Flyway V012). It is not yet a from-zero-host
drill: production identity/WireGuard pull, Ansible host build, Caddy DNS-01/TLS
and a fresh backup taken from the restored host remain open.

## Archive contract

A backup archive (`apps-<UTC-stamp>.tar.gz.age`) contains:

- `database.dump` — `pg_dump -Fc` of the application database
- `globals.sql` — `pg_dumpall --globals-only` (includes role password hashes)
- `media.tgz` — media root (`/var/lib/apps/media`)
- `manifest.txt` — timestamp, PostgreSQL version and running image snapshot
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
   `\restrict`/`\unrestrict` meta-commands):

   - On a bare cluster, restore `globals.sql` first. Running it as a superuser
     other than `apps_migrator` (for example the default `postgres`) creates all
     roles but stops on `GRANT pg_monitor TO monitoring ... GRANTED BY
     apps_migrator` with `permission denied to grant privileges as role
     "apps_migrator"`. Complete that grant as the grantor after role creation:

     ```sh
     psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f globals.sql
     # expected stop on the GRANT ... GRANTED BY apps_migrator line; roles exist
     psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
       -c "SET ROLE apps_migrator; GRANT pg_monitor TO monitoring WITH INHERIT TRUE;"
     ```

     Alternatively strip that grant line from `globals.sql`, run the remaining
     role DDL, then execute the grant as `apps_migrator`. Never replay
     `globals.sql` on a host where those roles already exist.
   - Set the migrator password from the vault (the archive only has the old
     hash), create the database owned by the migrator/owner role (legacy
     `apps_migrator`) and restore the dump as that role:

     ```sh
     psql -U postgres -c "ALTER ROLE apps_migrator PASSWORD '<vault-value>';" \
       -c "CREATE DATABASE apps OWNER apps_migrator;"
     pg_restore -U apps_migrator -d apps --exit-on-error database.dump
     ```

     Stop on errors. Verify the Flyway head and compare sampled row counts with
     the source before continuing.

3. **Restore media.** Extract `media.tgz` into the media root
   (`/var/lib/apps/media` for legacy paths; new platform uses
   `ASSETS_STORAGE_ROOT` with the same `images/...` layout) with owner uid/gid
   `100:100`, then compare file count and SHA-256 values with the source
   snapshot. A media sample must hash identically.

4. **Migrate and provision split roles.** Run the current platform image
   one-shot with the migrator/DDL owner role, which upgrades the restored
   baseline (verified V012→V017):

   ```sh
   <platform-image> --migrate
   ```

   Then provision the runtime DML-only role with
   `infrastructure/postgres/runtime-role.sql` (`runtime_user` /
   `runtime_password` psql variables) and verify the runtime role has DML
   grants and `studio` membership but cannot run DDL.

5. **Start platform and web on the restored data.**
   - Platform runtime uses `PLATFORM_DATABASE_USER`/`PLATFORM_DATABASE_PASSWORD`,
     `PLATFORM_FLYWAY_ENABLED=false`, `ASSETS_STORAGE_ROOT=<restored media>`;
     actuator exposes `health` only by default (`/actuator/prometheus` is 404).
   - Verify public API reads return restored data across sites, one image
     response hashes identically to restored media, and one durable write
     succeeds.
   - Start Studio and the public sites against platform; sign in to Studio and
     list content, open content pages on the sites, and confirm no uncaught page
     errors.
   - If the vault/admin password does not match the restored hash, resolve it
     through the documented credential provisioning/reset path; do not assume
     the printed bootstrap sheet stayed in sync with later password changes.

6. **Close the drill.** Re-enable backups, take and verify a fresh backup from
   the restored host, record row counts/media samples/deviations, and keep old
   data directories until acceptance. Caddy DNS-01/TLS, DNS/redirects and the
   Ansible deploy workflow are still part of the from-zero-host acceptance.

## Drill record (2026-12-23)

- **Source:** disposable test host running old `apps` `2026.11.28-test.3`
  (PostgreSQL 18.6, Flyway V012, 11 migrations); media 54 files / 9.8 MB.
- **Archive:** generated by the existing backup script with a disposable drill
  `age` identity (default server backup env and backups were restored/left
  intact). Outer archive verified with `tar tzf`; `sha256sum -c SHA256SUMS`
  passed for `database.dump`, `globals.sql`, `manifest.txt`, `media.tgz`.
  `manifest.txt` recorded the old image tags.
- **Target:** disposable local PostgreSQL 18.6 container plus platform image
  built from current source; archive copied over scp (not WireGuard), fresh
  host and Ansible deploy not exercised.
- **Restore:** globals roles created (one grantor workaround above), database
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
- **Runtime:** platform health UP, `/actuator/prometheus` 404, public endpoints
  returned 200 with restored content (e.g. Jublawoma story `Lorem Ipsum`,
  Zelglihof product/article `Rindfleisch`), image GET returned 200 JPEG with
  SHA-256 matching restored `lg.jpg`, analytics POST returned 204 and created a
  new `analytics.view_daily` row.
- **Studio/UI:** platform session create/validate/list accounts/audit/logout
  worked (logout 204, reused token afterwards 401). The test host's
  `test-credentials.txt` did not match the restored `root` hash, so the
  disposable copy's root password was reset for the login test; the browser
  Studio login showed the dashboard and session cookie. Jublawoma home/story,
  Zelglihof home/article, Unclet home and Oliumbi home rendered in headless
  Chrome without uncaught page errors.
- **Deviations:** bare-cluster `globals.sql` grantor failure above; test-host
  bootstrap credential sheet mismatch; disposable identity and local target
  instead of production identity and from-zero host; Caddy/DNS-01/TLS, deploy
  workflow rollout gate and post-restore backup pull not exercised.
