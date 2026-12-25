#!/bin/sh
set -eu

[ -f /etc/default/oliumbi-housekeep ] && . /etc/default/oliumbi-housekeep

: "${TEXTFILE_DIR:=/var/lib/oliumbi-exporter-textfile}"

# Weekly host housekeeping. Database retention (messages, notifications, audit,
# analytics, closed submissions, stale subscribers) runs inside the platform
# service and reports its own freshness/failure metrics; this script only
# handles host artifacts, so it stays safe when platform is down.
#
# Bounded on purpose: a week of images for rollback, what nothing references,
# and a capped journald.

# One run at a time: a manual invocation must not interleave with the timer.
exec 9> /run/oliumbi-housekeep.lock
flock -n 9 || {
	echo "housekeep: another run holds the lock"
	exit 0
}

echo "housekeep: podman image gc (keep 7 days)"
podman image prune -af --filter "until=168h"
podman container prune -f
# Named volumes (prometheus history, grafana dashboards/users) are intentionally
# never pruned: they are not backed up and a stopped container would make them
# look unused (DR-09).

echo "housekeep: journald"
journalctl --vacuum-size=200M

# Success metric last: a failed stage above must not look like a good run.
if [ -n "${TEXTFILE_DIR:-}" ]; then
	mkdir -p "$TEXTFILE_DIR"
	echo "oliumbi_housekeep_last_success_timestamp_seconds $(date +%s)" \
		> "$TEXTFILE_DIR/oliumbi_housekeep.prom.tmp"
	mv -f "$TEXTFILE_DIR/oliumbi_housekeep.prom.tmp" \
		"$TEXTFILE_DIR/oliumbi_housekeep.prom"
fi

echo "housekeep: disk"
df -h /
podman system df
