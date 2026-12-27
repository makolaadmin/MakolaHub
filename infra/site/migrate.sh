#!/usr/bin/env bash
# Brings the shop server's database to this version of the code (ADR-133): at the first
# setup and after every update. It runs inside the server's own network, as the database's
# owner: no database port is open, and nothing but Docker has to be installed.
set -euo pipefail
set -a; . /etc/makola/site.env; set +a
cd /opt/makola
# Auth, Storage and Realtime make their own tables first; the migrations build on them.
docker compose -p supabase -f /opt/supabase/docker/docker-compose.yml up -d --wait db auth storage realtime
cli="$(sed -nE 's/.*"supabase": "\^?([0-9.]+)".*/\1/p' package.json)"
docker run --rm --network supabase_default -v /opt/makola/supabase:/work/supabase:ro -w /work \
  -e MAKOLA_SITE_DATABASE_URL node:24-slim \
  sh -c "npx --yes supabase@$cli db push --yes --db-url \"\$MAKOLA_SITE_DATABASE_URL\""
