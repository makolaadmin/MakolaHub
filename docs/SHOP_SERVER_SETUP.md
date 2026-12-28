# Set up the shop server PC

A small Linux PC in the shop that runs the till, the displays and Admin from its own copy of the shop's data, and syncs with the online system ([how it works](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md)). It is **on trial, not part of the launch**: set it up only after the online system is live ([DEPLOY.md](DEPLOY.md)). The shop does not rely on it until the trial week has passed.

**You need:** a mini PC (Intel or AMD, 16 GB RAM, 512 GB SSD) used for nothing else, a UPS, a network cable to the router, a USB stick, a router that lets you add local DNS names, and a Cloudflare account. Setup erases the PC and the stick.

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

## 2. Give the PC its web addresses

The tills and tablets in the shop open this PC in a browser, like a website. This part makes these three addresses lead to the PC. They work only inside the shop. The examples use the domain `makola-ops.com` and a shop called `bellfort`; put your own in their place.

| Address | What it is for |
|---|---|
| `pos.bellfort.makola-ops.com` | The till |
| `admin.bellfort.makola-ops.com` | Admin, the displays and the stock tablet |
| `data.bellfort.makola-ops.com` | Pictures and live updates; nobody types it |

**A. Buy the domain.** In Cloudflare → **Domain Registration**, buy a new domain for staff only, not `makolamarketplace.com`. Add no records to it.

**B. Set up the shop's router.** Open the router's own settings page:

1. Find the PC in the list of connected devices and **reserve its IP address** (also called a static lease), so that it never changes. For example `192.168.1.10`.
2. Find **Local DNS** (also called DNS records or host names) and add the three addresses above, each pointing to that IP address. If the router has no such page, the shop needs one that does: these addresses must also work when the internet is down.
3. Check on the PC: `getent hosts pos.bellfort.makola-ops.com` must print the reserved IP address.

**C. Make a Cloudflare token.** The PC uses it to get the certificates that browsers ask for. In Cloudflare → **My Profile** → **API Tokens** → **Create Token**, use the template **Edit zone DNS**, choose only the new domain, and save the token in your password manager.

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

3. `nano /etc/makola/site.env` and fill in the five empty values under **Fill in**: the shop's address from part 2 without `pos.` (`bellfort.makola-ops.com`), the Cloudflare token, the production Supabase **URL** and its **publishable key** (never the secret key), and the **public key** (`age1…`) just printed.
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
4. On a till, open the shop's till address (`https://pos.bellfort.makola-ops.com`) and sign in. Pictures show, and the light at the top says **Synced**.

## 5. Switch the shop over

1. Do the [hardware tests](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md#14-what-is-left), and let the PC run for a week beside the online till: Last contact stays **Now**.
2. While the shop is closed, press **Go live** in Admin → Devices → Shop server. From then on the online till no longer sells for this shop.
3. On each till, display and stock tablet, open the address from part 2 (the till address with `/pair`; the Admin address with `/kds/pair` for a display or `/tablet/pair` for a stock tablet) and pair it with a code from **Devices**.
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
