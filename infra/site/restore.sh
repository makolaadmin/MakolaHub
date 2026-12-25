#!/usr/bin/env bash
# Restores a backup made by backup.sh into the shop server's database (ADR-133).
#   sudo ./restore.sh /var/backups/makola/hourly/makola-<stamp>.dump.age /path/to/age-identity.txt
# Stop the agent first (systemctl stop makola-site), restore, then start it: it uploads
# whatever the restored outbox still holds (the cloud ignores what it already has) and
# pulls what changed since. If no backup is usable, set up a fresh database instead and
# run `makola-sync init` again: the cloud re-seeds everything it holds.
set -euo pipefail
backup="${1:?backup file}"
identity="${2:?age identity file (the private key, kept off the server)}"
age --decrypt --identity "$identity" "$backup" \
  | docker exec -i supabase-db pg_restore -U postgres -d postgres --clean --if-exists --no-owner --single-transaction
echo "makola-restore: restored $backup"
