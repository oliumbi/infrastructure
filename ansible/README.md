# Ansible

The ops interface: everything that happens on or to the server goes through
these playbooks, run from the workstation over WireGuard. Context:
[documentation/operations.md](../../documentation/operations.md) and the
[cutover runbook](../../documentation/runbooks/cutover.md).

## layout

| path | purpose |
| --- | --- |
| `inventory.yml` | production host (WireGuard address) |
| `inventory-first-run.yml.example` | first-run inventory over the LAN, before the tunnel exists |
| `inventory-test.yml.example` | test-server rehearsal inventory over WireGuard |
| `group_vars/all/all.yml` | non-secret configuration |
| `group_vars/all/vault.yml.example` | every secret key, template for the vault |
| `../environments/<name>.json` | pinned release manifests (`images`, `release`) |
| `playbooks/` | one action per playbook |
| `roles/` | one concern per role |
| `files/` | scripts, systemd units and workstation helpers |

## patterns

- **Roles are concerns**: `server` (base system, podman, wireguard), `app`
  (systemd units + environment files + migration/role gate), `dyndns`,
  `backup`, `housekeep`.
- **Playbooks are actions**: `site` (everything), `deploy`, `rollback`,
  `backup`, `housekeep`, `status`, `logs`, and the test-only `test-host`.
- **Server-side naming is `oliumbi-<concern>`**: scripts in
  `/usr/local/sbin/oliumbi-<concern>.sh`, units `oliumbi-<concern>.service/.timer`,
  config `/etc/default/oliumbi-<concern>`. Legacy `apps-*` units stay untouched on
  the production host as the rollback line until cutover acceptance.
- **Recurring work runs as systemd timers on the server**, never scheduled
  from the workstation. Ansible installs and triggers; it does not cron.
- **Database retention runs inside platform**; the host housekeeping timer
  only prunes container artifacts and journald.
- **Images come from the environment manifest**, not an ad-hoc tag argument.
  Deploy is pinned to immutable `vMAJOR.MINOR.PATCH` image tags.

## quick reference

```sh
ansible-playbook playbooks/site.yml -e environment=production     # full setup
ansible-playbook playbooks/deploy.yml -e environment=production   # deploy pinned manifest
ansible-playbook playbooks/rollback.yml                           # re-apply previous manifest
ansible-playbook playbooks/status.yml                             # what is going on
ansible-playbook playbooks/logs.yml -e service=platform           # read logs
ansible-playbook playbooks/backup.yml                             # backup now
ansible-playbook playbooks/housekeep.yml                          # host housekeeping now
```

`deploy.yml` validates the manifest, pulls pinned images, starts postgres,
runs `oliumbi-migrate` (platform `--migrate` with the migrator/DDL role), gates
rollout on success, provisions the runtime DML-only role
(`../postgres/runtime-role.sql`) and monitoring login, starts platform, then
web/Caddy/monitoring, waits for health and records the active manifest and
previous manifest under `/apps/release/`.

The dyndns timer is installed but disabled before cutover
(`dyndns_enabled: false`); enable it explicitly on the cutover run and keep
passing `-e dyndns_enabled=true` to every later `site.yml` run, or it stops live
DNS updates.

Secrets: `ansible-vault create group_vars/all/vault.yml` (start from the
example). The `all/` directory is load-bearing: a top-level
`group_vars/vault.yml` is treated as vars for a group named `vault` and is not
loaded. Nothing secret is ever committed. Restore uses
`files/restore-globals.sh` for the bare-cluster globals workaround; see
[documentation/runbooks/restore.md](../../documentation/runbooks/restore.md).
