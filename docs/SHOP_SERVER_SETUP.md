# Set up the shop server PC

A small Linux PC in the shop that runs the till, the displays and Admin from its own copy of the shop's data, and syncs with the online system ([how it works](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md)). It is **on trial, not part of the launch**: set it up only after the online system is live ([DEPLOY.md](DEPLOY.md)). The shop does not rely on it until the trial week has passed.

**You need:** a mini PC (Intel or AMD, 16 GB RAM, 512 GB SSD) used for nothing else, a UPS, a network cable to the router, a USB stick, and a domain on Cloudflare that only staff use. Setup erases the PC and the stick.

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

## 2. Give it an address

Pick a name for the shop on the staff domain, for example `bellfort.example.com`. In the shop's router:

1. Give the PC a **fixed address** on the network, such as `192.168.1.10`.
2. Add three local DNS names that point to it: `admin.`, `pos.` and `data.` before the shop's name. Nothing goes in the public DNS.

In Cloudflare → **My Profile → API Tokens**, make a token that can **edit DNS** for that domain only. The PC uses it for its certificates.

## 3. Install Makola

1. Get the code and install Docker and Supabase (about 10 minutes). For the password, GitHub wants an access token that can read the repository.

   ```sh
   git clone https://github.com/owusu-king/MakolaHub.git /opt/makola
   mkdir -p /opt/supabase && cd /opt/supabase
   curl -fsSLO https://raw.githubusercontent.com/supabase/supabase/self-hosted/v0.8.7/docker/setup.sh
   sh setup.sh -y --ref self-hosted/v0.8.7 --project-dir docker
   ```

2. Make the backup key and the settings file. Save all that `age-keygen` prints in your password manager: without it, no backup opens. `configure.sh` then names what is missing.

   ```sh
   cd /opt/makola/infra/site
   ln -s "$PWD/makola-sync" /usr/local/bin/
   age-keygen
   ./configure.sh
   ```

3. `nano /etc/makola/site.env` and fill in the five empty values under **Fill in**: the shop's name from part 2, the Cloudflare token, the production Supabase **URL** and its **publishable key** (never the secret key), and the **public key** (`age1…`) just printed.
4. Run `./update.sh` (about 10 minutes). It must end with `this server is at version …`.

## 4. Connect it to the shop

1. Online Admin → **Devices** → **Shop server** → **Set up** → **Get pairing code** (platform admin only; works for 10 minutes).
2. On the PC:

   ```sh
   makola-sync pair <CODE>
   makola-sync init
   cp makola-*.service makola-backup.timer /etc/systemd/system/
   systemctl enable --now makola-site makola-backup.timer
   ```

3. In Admin → Devices → Shop server → **Manage**, Last contact says **Now**. Pull the PC's plug and put it back: it must say **Now** again within minutes, untouched.
4. On a till, open `https://pos.<the shop's name>` and sign in. Pictures show, and the light at the top says **Synced**.

## 5. Switch the shop over

1. Do the [hardware tests](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md#14-what-is-left), and let the PC run for a week beside the online till: Last contact stays **Now**.
2. While the shop is closed, press **Go live** in Admin → Devices → Shop server. From then on the online till no longer sells for this shop.
3. On each till, display and stock tablet, open the shop's own address and pair it with a code from **Devices**.
4. New staff choose their password and set up their authenticator app in the online Admin first.

Until you have signed off step 1, an outage means [the paper plan](LAUNCH_READINESS.md#6-internet-outage-the-manual-fallback-g-10-adr-039).

## 6. Look after it

Run these in `/opt/makola/infra/site`.

| When | Do |
|---|---|
| After each online release | `git pull && ./update.sh`. The shop keeps working while it builds, then restarts for about a minute |
| Every week | Copy `/var/backups/makola` (hourly, encrypted) to a USB drive |
| Last contact is not **Now** | Check the internet, then `systemctl restart makola-site`. Reason: `docker compose -f compose.yml logs --tail 20 sync` |
| Data damaged | `./restore.sh <backup file> <key file>`, the key file being what `age-keygen` printed. Delete it afterwards |
| PC broken or stolen | Parts 1 to 4 on a spare, with **Manage** → **New pairing code**, which cuts the old PC off. Only unsent changes are lost. Stolen: [also do this](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md#13-security-and-staff-sign-in) |
