#!/usr/bin/env bash
# Hourly encrypted backup of the shop server's database (ADR-133), run by
# makola-backup.timer. Keeps 48 hourly dumps and 14 daily ones. The cloud holds every
# order the shop has uploaded, so a lost server is restored from the latest dump (or
# re-seeded from the cloud) and only what had not been uploaded is at risk.
set -euo pipefail
set -a; . /etc/makola/site.env; set +a
dir="${MAKOLA_BACKUP_DIR:-/var/backups/makola}"
mkdir -p "$dir/hourly" "$dir/daily"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$dir/hourly/makola-$stamp.dump.age"

docker exec supabase-db pg_dump -U postgres -d postgres --format=custom --no-owner \
  | age --encrypt --recipient "$MAKOLA_BACKUP_RECIPIENT" --output "$file.part"
mv "$file.part" "$file"

# The first dump of each day is also kept as the daily one.
day="$dir/daily/makola-$(date -u +%Y%m%d).dump.age"
[ -e "$day" ] || cp "$file" "$day"

ls -1t "$dir"/hourly/*.age | tail -n +49 | xargs -r rm --
ls -1t "$dir"/daily/*.age | tail -n +15 | xargs -r rm --
echo "makola-backup: wrote $file ($(du -h "$file" | cut -f1))"
