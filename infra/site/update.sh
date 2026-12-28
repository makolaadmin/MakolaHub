#!/usr/bin/env bash
# Brings the shop server to this version of the code (ADR-157): settings, database, then the
# till, displays and Admin. At the first setup, and after each `git pull`. The shop keeps
# working on the old version while the new one is built; the restart takes about a minute.
set -euo pipefail
cd "$(dirname "$0")"
./configure.sh
MAKOLA_BUILD_SHA="$(git -C ../.. rev-parse HEAD)"
export MAKOLA_BUILD_SHA
docker compose build
./migrate.sh
if systemctl is-enabled --quiet makola-site 2>/dev/null; then systemctl restart makola-site; fi
echo "makola-update: this server is at version ${MAKOLA_BUILD_SHA:0:12}"
