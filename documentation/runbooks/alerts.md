# Alert runbook

All alerts route through Alertmanager to the ntfy topic configured in
`vault_ntfy_webhook_url`. This file names the response for each rule; severity
`critical` means act now, `warning` means investigate during the working day.

## Availability

- **SiteProbeFailing / PlatformDown / PostgresNotAnswering / NodeExporterDown /
  ProbeSeriesMissing / ScrapeTargetDown / TlsProbeFailing / CertificateExpiringSoon**
  Owner: infrastructure operator. Check `systemctl status oli-*`, `podman ps`,
  `journalctl -u oli-<service>`, then `ansible-playbook playbooks/status.yml`.
  A failed `oli-*` unit should be restarted via the deploy playbook (rollback
  if the current manifest is the cause). Certificate expiry means Caddy DNS-01
  renewal is failing: check Infomaniak token/API and `journalctl -u oli-caddy`.
- **UnitFailing / UnitRestartLoop**: inspect the unit's journal first. Repeated
  restarts usually mean a bad config/env or unapplied migration; roll back the
  previous manifest if the release is implicated.

## Capacity

- **DiskFillingUp**: prune old backups/images only after checking
  `podman system df` and backup rotation; do not delete `/var/lib/apps/postgres`
  or `/var/lib/apps/media`.
- **PostgresConnectionsHigh / DbPoolSaturated**: check traffic/long-running
  queries; platform pool max is 5 per instance.
- **HousekeepStale**: verify `oli-housekeep.timer` and manual
  `playbooks/housekeep.yml`; it only prunes host artifacts and journald.

## Backup and retention

- **BackupStale**: run `ansible-playbook playbooks/backup.yml`, check
  `/etc/default/oli-backup`, age recipient and `/var/backups/apps` permissions;
  `journalctl -u oli-backup.service`.
- **RetentionStale / RetentionFailures**: platform runs DB retention on its
  scheduler and reports `platform_retention_*`; check
  `journalctl -u oli-platform` and `platform.retention.enabled`.

## Application and messaging

- **Edge5xxRate / Service5xxRate**: correlate with edge/unit logs; roll back
  the previous manifest if a release introduced it.
- **MessageFailed / QueueStalled / QueueIntakeStalled**: inspect Studio
  messages/attempts (`/api/v1/studio/messages`) and the platform worker logs;
  confirm SMTP credentials/mailbox sender and inbound queue intake. For live
  verification use the disposable Mailpit stack or the test server, never
  production recipients.
