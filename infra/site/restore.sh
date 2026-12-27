#!/usr/bin/env bash
# Puts a backup made by backup.sh back into the shop server's database (ADR-133).
#   sudo ./restore.sh /var/backups/makola/hourly/makola-<stamp>.dump.age /path/to/age-key.txt
# It replaces the whole database: everything on this server since that backup is lost,
# except what had already been uploaded, which comes back from the cloud. It stops the
# services itself and starts them again; the agent then uploads what the restored outbox
# still holds. With no usable backup, pair a new server instead (docs/SHOP_SERVER_SETUP.md).
set -euo pipefail
backup="${1:?backup file}"
identity="${2:?age key file (the private key, kept off the server)}"
dump="$(mktemp)"
trap 'rm -f "$dump"' EXIT
# Read the backup before anything is touched: a wrong key or a damaged file stops here.
age --decrypt --identity "$identity" "$backup" > "$dump"

systemctl stop makola-site
docker compose -p supabase -f /opt/supabase/docker/docker-compose.yml up -d --wait db
docker exec -i supabase-db pg_restore --list < "$dump" > /dev/null
# As the superuser: the backup holds Supabase's own objects, each with its own owner.
docker exec supabase-db psql -U supabase_admin -d template1 -qc 'drop database if exists postgres with (force)'
docker exec -i supabase-db pg_restore -U supabase_admin -d template1 --create --exit-on-error \
  --section=pre-data --section=data < "$dump"
# A shop's copy leaves out some rows the cloud owns, so old rows may point at them. The
# links come back as they were on the live server: kept for new rows, old ones not checked.
docker exec -i supabase-db pg_restore --section=post-data -f - < "$dump" \
  | sed -E '/^ +ADD CONSTRAINT .* FOREIGN KEY /s/;$/ NOT VALID;/' \
  | docker exec -i supabase-db psql -U supabase_admin -d postgres -q -v ON_ERROR_STOP=1 > /dev/null
systemctl start makola-site
echo "makola-restore: restored $backup"
