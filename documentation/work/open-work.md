# Open work

Production infrastructure extraction and cutover follow-ups.

- [ ] Extract production Ansible, Quadlet/systemd units, Caddy routes/rate limits/security headers, monitoring/alerts, backups and secrets/vault contract from `apps`.
- [ ] Define environment manifest pinning exact `vMAJOR.MINOR.PATCH` platform/web image tags and rollback procedure.
- [ ] Wire deploy workflow to run the one-shot `platform --migrate` job with the single platform database user and gate platform rollout on success.
- [ ] Provision/verify the single platform DB user contract on a production-like copy: ownership/DDL rights for future migrations (transfer ownership or make it owner/superuser), schema/table grants, `studio` membership for `studio.notification_recipient`, retention DELETE permissions.
- [ ] Run restore drill from a pulled production backup on a fresh host before cutover (ADR-009 prerequisite).
- [ ] Add live SMTP/Mailpit and browser E2E smoke to deployment rehearsal.
- [ ] Add infrastructure CI validation for Quadlet/Ansible/Caddy/monitoring once extracted; current CI only validates local compose config.
- [ ] Create release tags (`vMAJOR.MINOR.PATCH`) for platform/web/infrastructure after rehearsal.
- [ ] Governance cleanup: `apps/assessment/README.md` and the migration plan header still describe web/infrastructure as placeholders, and phase gates lag implementation; update/archive those status docs when apps docs are next touched.
