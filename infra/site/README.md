# The shop server (Local Operations Server)

Phase L, ADR-133. This is how a location's shop server is set up, kept and recovered. **It is on trial.** Until the pilot (L6) passes, the shop still follows the outage plan (ADR-039) when the internet goes down, and nobody is told that the shop works offline.

What runs on the server:

- the self-hosted Supabase core (the official `supabase/docker` bundle): Postgres, Auth, PostgREST, Realtime, Storage, Kong. It runs the **same migrations** as the online database;
- the sync agent (`apps/sync`, the `sync` service in `compose.yml`). It sends the shop's changes up and copies the online system's changes down, every 5 seconds;
- an hourly encrypted backup (`backup.sh` on `makola-backup.timer`);
- from L5, the staff apps built for the site (`MAKOLA_DEPLOYMENT=site`).

Connections only go out from the shop (HTTPS to the online database). Nothing is opened to the internet.

## 1. Hardware

- A Linux mini PC (x86-64, 16 GB RAM, 512 GB SSD with full-disk encryption) on a UPS. It needs a wired connection to the shop's network.
- Ubuntu Server LTS. Any Linux with systemd, Docker Engine and bash works, but the steps below assume Ubuntu. Not Windows or macOS: the scripts are bash, the services are systemd units, and the server must restart by itself after a power cut with nobody signed in.
- **A spare unit** on the shelf. ADR-133 dropped the warm standby: a broken server is replaced by the spare, restored from the latest backup or re-seeded from the cloud (§6).
- The L1 hardware checks run on this machine before the pilot (power cut, printers, certificates, restore). See IMPLEMENTATION_ROADMAP, Phase L.

## 2. Install (once)

As root, on Ubuntu Server LTS with Docker Engine and the compose plugin installed, plus `age` (`apt install age`):

1. Get the code: `git clone <repo> /opt/makola` at the released tag.
2. Get the Supabase bundle: `git clone --depth 1 --branch <pinned tag> https://github.com/supabase/supabase /opt/supabase-src`, then `cp -r /opt/supabase-src/docker /opt/supabase/docker`. In `/opt/supabase/docker/.env`, set new secrets (`POSTGRES_PASSWORD`, `JWT_SECRET`, the keys, the dashboard password) and turn off the studio port. Start it once with `docker compose -p supabase up -d`.
3. Apply the migrations: `npx supabase db push --db-url postgresql://postgres:<POSTGRES_PASSWORD>@127.0.0.1:5432/postgres` from `/opt/makola`. Use the same migrations as the online database. Do not load the seed.
4. Copy `site.env.example` to `/etc/makola/site.env`, fill it in, and run `chmod 600`.
5. Build the agent: `docker compose -f infra/site/compose.yml build`.
6. Install the units: copy `makola-site.service`, `makola-backup.service` and `makola-backup.timer` to `/etc/systemd/system/`. Then run `systemctl daemon-reload && systemctl enable --now makola-site makola-backup.timer`.

## 3. Pair and copy the data (once per server)

1. In the online Admin, go to **Devices → Shop server → Set up shop server**. You need the location manager with two-step verification. Note the pairing code (it works for 10 minutes).
2. On the server, pair it:

   ```sh
   cd /opt/makola
   docker compose -f infra/site/compose.yml run --rm --user root \
     -v /etc/makola:/etc/makola -e MAKOLA_SITE_TOKEN_FILE=/etc/makola/site.token sync pair <CODE>
   chown 1000:1000 /etc/makola/site.token   # the agent runs as the image's node user
   ```

3. Copy everything: run the same command with `init` instead of `pair <CODE>`. It empties the fresh database, copies the catalogue, prices, outlets, staff accounts and stock, and makes the database this location's site.
4. Start syncing: `systemctl restart makola-site`. In Admin, the Shop server section should say **In touch**.
5. **Go live** (in Admin) only when the staff apps run on the server (L5) and the shop is ready. Open online orders move to the server. From then on, the online system takes no till orders for this location. It pauses online orders whenever the server has been out of touch for 2 minutes.

## 4. Every day

- `docker compose -f infra/site/compose.yml logs -f sync` shows one JSON line per round. The line includes `uploaded`, `pulled`, and `rejected` when something was refused.
- In Admin, the Shop server section shows contact, rows waiting to copy, problems and the agent's version.
- A **problem** is an upload the online system refused, for example because it does not belong to this shop. It is kept, never dropped. Fix the cause, then send it again from the site's health page, or with `api.site_retry_uploads()`.

## 5. Updates

Update the online database first, then each server: `git fetch && git checkout <tag>`, apply the new migrations (§2 step 3), rebuild (§2 step 5), and run `systemctl restart makola-site`. Cloud and server must run the same migrations. The agent reports its version to the cloud.

## 6. Backups and recovery

- `backup.sh` runs hourly. It encrypts each dump to the `age` public key in `site.env`, and keeps 48 hourly and 14 daily dumps in `/var/backups/makola`. Copy that folder to a USB drive weekly. The private key never lives on the server: keep it in the owner's password manager.
- **Restore** on the same or the spare server: `systemctl stop makola-site`, then `./restore.sh <dump.age> <identity.txt>`, then `systemctl start makola-site`. The agent sends what the restored outbox still holds, and the cloud ignores what it already has.
- **No usable backup:** install a fresh server (§2), then in Admin get a new pairing code (**New pairing code**, or set the shop server up again) and run `pair` and `init`. The cloud re-sends everything it holds. Only changes the old server never uploaded are lost. Check the last upload time in Admin.
- Test a restore on the spare unit every quarter.

## 7. What the shop server does not do yet

- It does not replace the outage plan (ADR-039) until L6 passes.
- From the shop, "pause online ordering" is refused. Use the online Admin.
- The online Admin cannot change an order the server holds, and customers cannot cancel such an order from the tracking page. Staff at the shop do it.
- Kitchen displays and tills paired online must be paired again on the server.
- Staff credentials are not yet limited to 72 hours without a sync (Q-29).
