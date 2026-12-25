# Units

Production topology as systemd units (podman Quadlet). One `oli-*.service` per
workload, installed to `/etc/containers/systemd/` by the ansible `app` role.
There is no container daemon and no compose on the server; `compose.local.yaml`
is the workstation development rig and deliberately not a mirror of this.

The `oli-` prefix and container names are intentionally distinct from the
legacy `apps-*` units/containers so the same production host can keep the
legacy deployment intact as the rollback line through cutover.

## Layout

| File | Unit | Notes |
| --- | --- | --- |
| `net-platform.network`, `net-monitor.network` | `net-platform-network.service`, `net-monitor-network.service` | bridge networks created by quadlet; service DNS names are the `ContainerName=` values |
| `oli-postgres.container` | `oli-postgres.service` | PostgreSQL 18 in `/var/lib/apps/postgres` (preserved bind mount) |
| `oli-migrate.container` | `oli-migrate.service` | `Type=oneshot` platform `--migrate` gate before platform; migrator/DDL role |
| `oli-platform.container` | `oli-platform.service` | Spring Boot platform API on 8080, internal only; media in `/var/lib/apps/media`; runtime DML-only role |
| `oli-studio/-jublawoma/-unclet/-zelglihof/-oliumbi` | same name | five TanStack Start SSR web containers on 8000–8004; only talk to `platform:8080`; `Wants=` platform so degraded/static pages stay available when platform is down |
| `oli-caddy` | `oli-caddy.service` | the only unit that publishes public ports (80/443, 443/udp); monitoring binds its ports to the WireGuard address |
| `oli-prometheus/-alertmanager/-node-exporter/-blackbox/-grafana` | same name | monitoring; ports bound to `monitoring_bind` (WireGuard) |
| `oli-postgres-exporter` | same name | read-only database statistics; internal networks only |
| `vol-prometheus.volume`, `vol-grafana.volume` | names | named volumes for state the backup does not cover |

Files contain Jinja placeholders (`{{ images.platform }}`, `{{ monitoring_bind }}`,
and the vault database names for the postgres health command); ansible renders
them from the environment manifest and vault.

## Environment

Secrets never live in the units. Each container gets one environment file,
rendered by ansible from the vault (0600 root), named after its unit:
`/etc/default/oli-<service>`. Static wiring (service URLs, ports) is in the
units themselves. The web containers receive only `PLATFORM_URL`,
`PLATFORM_TIMEOUT_MS` and (Studio) `STUDIO_SECURE_COOKIES=true`; no database or
SMTP credentials live in the web tier.

## State and ownership

Durable state stays under `/var/lib/apps/` (`postgres`, `media`, `caddy-data`,
`caddy-config`) so the same-host cutover preserves existing data and ACME
state. The backup covers postgres and media; Caddy's ACME state re-issues via
DNS-01 if lost. Backup and restore are `pg_dump` and `tar` on the host.
Ownership: assets/platform media uid/gid 100 (platform image pins `app` to
100), postgres 70, caddy root.

## Privileges

The units are rootful system units: systemd starts podman and conmon as root.
Container processes run as their image users (platform/web unprivileged app
user, postgres 70, caddy root, monitoring image defaults). The
platform/web/monitoring units drop all capabilities and set
`NoNewPrivileges=true`; postgres, caddy and the migrator keep what their
entrypoints need. A full rootless stack remains a post-launch project
(`../apps/documentation/work/tech-debt.md#td-23`).

## Deploy, migration gate and rollback

`ansible-playbook playbooks/deploy.yml -e environment=production` validates
`environments/production.json`, renders units with the pinned image
references, pulls images, starts postgres, runs `oli-migrate` (restarting the
oneshot so every deploy executes the deployed image's `--migrate`), provisions
the runtime/monitoring logins, starts platform then web/Caddy/monitoring, waits
for health, and records `/apps/release/active.json` +
`/apps/release/previous.json`. Rollback re-applies the previous manifest with
`ansible-playbook playbooks/rollback.yml`. Mutable tags such as `latest` are
rejected.

## Commands

```sh
systemctl status oli-caddy            # one workload
systemctl list-units 'oli-*'          # the whole stack
systemctl restart oli-platform        # restart one workload
journalctl -u oli-studio -n 200       # its logs (journald is the log store)
podman ps                             # container view
podman exec platform-db pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"
```

Ordering caveat: `oli-platform` Requires `oli-migrate`. Re-running migrations
by hand (`systemctl restart oli-migrate`) propagates a stop to platform —
restart platform afterwards, or just use the deploy playbook.

## Health

Health checks use busybox `wget`: `/actuator/health` for platform, `/` for the
web containers, `pg_isready` for postgres. Prometheus probes the same endpoints
over the network via blackbox; `UnitFailing`/`UnitRestartLoop` alert on
`oli-*.service` units. A failing health check only changes reported status;
`Restart=always` reacts to the main process exiting (there is no
`HealthOnFailure`/`Notify=healthy`). The ansible deploy waits for platform and
web container health before recording the release.

## Debugging unit files

```sh
/usr/lib/systemd/system-generators/podman-system-generator --dryrun
systemd-analyze --generators=true verify oli-platform.service
```
