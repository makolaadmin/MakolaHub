# Set up the shop server PC

A small Linux PC in the shop that keeps its own copy of the shop's data and syncs it with the online system ([how it works](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md)). It is **on trial, not part of the launch**: set it up only after the online system is live ([DEPLOY.md](DEPLOY.md)).

**You need:** a mini PC (Intel or AMD, 16 GB RAM, 512 GB SSD) used for nothing else, a UPS, a network cable to the router, and a USB stick. Setup erases the PC and the stick.

## 1. Install Ubuntu

1. On another computer, write **Ubuntu Server 24.04 LTS** to the USB stick with Rufus.
2. In the PC's BIOS, turn on the TPM and **power on after power loss**. Start from the stick.
3. In the installer, use the whole disk and tick **Encrypt the LVM group with LUKS**. Keep the passphrase in your password manager.
4. Sign in and run `sudo -i` (again after every restart: all commands here need it). These let the PC unlock its own disk after a power cut; type the passphrase when asked:

   ```sh
   apt update && apt install -y git curl age clevis-luks clevis-tpm2 clevis-initramfs
   clevis luks bind -d "$(blkid -t TYPE=crypto_LUKS -o device)" tpm2 '{"pcr_ids":"7"}'
   update-initramfs -u -k all && reboot
   ```

## 2. Install Makola

1. Get the code and install Docker and Supabase (about 10 minutes). For the password, GitHub wants an access token that can read the repository.

   ```sh
   git clone https://github.com/owusu-king/MakolaHub.git /opt/makola
   mkdir -p /opt/supabase && cd /opt/supabase
   curl -fsSLO https://raw.githubusercontent.com/supabase/supabase/self-hosted/v0.8.7/docker/setup.sh
   sh setup.sh -y --ref self-hosted/v0.8.7 --project-dir docker
   ```

2. Make the settings file and the backup key. Save all that `age-keygen` prints in your password manager: without it, no backup opens.

   ```sh
   cd /opt/makola/infra/site
   install -Dm 600 site.env.example /etc/makola/site.env
   sed -i "s|<POSTGRES_PASSWORD>|$(sed -n 's/^POSTGRES_PASSWORD=//p' /opt/supabase/docker/.env)|" /etc/makola/site.env
   ln -s "$PWD/makola-sync" /usr/local/bin/
   age-keygen
   ```

3. `nano /etc/makola/site.env`: fill in the three empty values, which are the production Supabase **URL**, its **publishable key** (never the secret key) and the **public key** (`age1…`) just printed.
4. Create the database with `./migrate.sh`. It must say `Finished supabase db push`.

## 3. Connect it to the shop

1. Online Admin → **Devices** → **Shop server** → **Set up** → **Get pairing code** (platform admin only; works for 10 minutes).
2. On the PC:

   ```sh
   makola-sync pair <CODE>
   makola-sync init
   cp makola-*.service makola-backup.timer /etc/systemd/system/
   systemctl enable --now makola-site makola-backup.timer
   ```

3. In Admin → Devices → Shop server → **Manage**, Last contact says **Now**. Pull the PC's plug and put it back: it must say **Now** again within minutes, untouched.

**Stop here. Do not press Go live:** the till and displays cannot run on this PC yet, and it would stop the shop's online till. In an outage, use [the paper plan](LAUNCH_READINESS.md#6-internet-outage-the-manual-fallback-g-10-adr-039).

## 4. Look after it

Run these in `/opt/makola/infra/site`.

| When | Do |
|---|---|
| After each online release | `git pull && ./migrate.sh && docker compose -f compose.yml build && systemctl restart makola-site` |
| Every week | Copy `/var/backups/makola` (hourly, encrypted) to a USB drive |
| Last contact is not **Now** | Check the internet, then `systemctl restart makola-site`. Reason: `docker compose -f compose.yml logs --tail 20 sync` |
| Data damaged | `./restore.sh <backup file> <key file>`, the key file being what `age-keygen` printed. Delete it afterwards |
| PC broken or stolen | Parts 1 to 3 on a spare, with **Manage** → **New pairing code**, which cuts the old PC off. Only unsent changes are lost. Stolen: [also do this](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md#13-security-and-staff-sign-in) |
