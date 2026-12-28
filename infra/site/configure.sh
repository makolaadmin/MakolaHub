#!/usr/bin/env bash
# The shop server's settings (ADR-157). Run it until it says "Settings are complete":
# the first run makes /etc/makola/site.env; fill in what it names, then run it again.
# It also tells this server's own Supabase its address and which functions to serve.
set -euo pipefail
cd "$(dirname "$0")"
etc="${MAKOLA_ETC:-/etc/makola}"
core="${MAKOLA_SUPABASE_DIR:-/opt/supabase/docker}/.env"
file="$etc/site.env"

read_value() { sed -n "s|^$2=||p" "$1" | head -n 1 | tr -d '\r'; }
write_value() { # file, name, value
  if grep -q "^$2=" "$1"; then sed -i "s|^$2=.*|$2=$3|" "$1"; else printf '%s=%s\n' "$2" "$3" >> "$1"; fi
}

[ -f "$core" ] || { echo "makola-configure: Supabase is not installed ($core is missing)" >&2; exit 1; }
[ -f "$file" ] || install -Dm 600 site.env.example "$file"
ln -sfn "$file" .env # Docker Compose reads the values from here

write_value "$file" MAKOLA_SITE_DATABASE_URL "postgresql://postgres:$(read_value "$core" POSTGRES_PASSWORD)@db:5432/postgres"
write_value "$file" MAKOLA_SITE_PUBLISHABLE_KEY "$(read_value "$core" SUPABASE_PUBLISHABLE_KEY)"
write_value "$file" MAKOLA_SITE_SECRET_KEY "$(read_value "$core" SUPABASE_SECRET_KEY)"

missing=()
for name in MAKOLA_SITE_DOMAIN MAKOLA_DNS_TOKEN MAKOLA_CLOUD_URL MAKOLA_CLOUD_PUBLISHABLE_KEY MAKOLA_BACKUP_RECIPIENT \
  MAKOLA_SITE_PUBLISHABLE_KEY MAKOLA_SITE_SECRET_KEY; do
  [ -n "$(read_value "$file" "$name")" ] || missing+=("$name")
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "makola-configure: fill in $file, then run this again. Missing: ${missing[*]}" >&2
  exit 1
fi
case "$(read_value "$file" MAKOLA_CLOUD_PUBLISHABLE_KEY)" in
  sb_publishable_*) ;;
  *) echo "makola-configure: MAKOLA_CLOUD_PUBLISHABLE_KEY must be the publishable key (sb_publishable_...)" >&2; exit 1 ;;
esac

domain="$(read_value "$file" MAKOLA_SITE_DOMAIN)"
write_value "$core" SUPABASE_PUBLIC_URL "https://data.$domain"
write_value "$core" API_EXTERNAL_URL "https://data.$domain/auth/v1"
write_value "$core" SITE_URL "https://admin.$domain"
write_value "$core" PGRST_DB_SCHEMAS public,api
write_value "$core" PGRST_DB_EXTRA_SEARCH_PATH public,extensions
write_value "$core" DISABLE_SIGNUP true # accounts come from the cloud, never from here
echo "makola-configure: Settings are complete."
