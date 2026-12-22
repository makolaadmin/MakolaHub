#!/usr/bin/env node
/**
 * Creates the first admin of a new Supabase project (staging or production), once.
 *
 *   node scripts/create-first-admin.mjs --url https://<ref>.supabase.co \
 *     --root makolamarketplace.com --username <username> --name "<Full name>"
 *
 * Staff are invited by an admin in Admin → Staff, so a new project needs one admin
 * made another way. This asks for the project's secret key (typed hidden, never
 * stored or printed; MAKOLA_SETUP_KEY in the environment is used instead when
 * set), creates the sign-in account through the Auth admin API and the staff row
 * with the platform_admin role through api.create_first_admin (migration 0057).
 * It prints a temporary password once. At first sign-in the admin must choose a
 * new password and then set up the authenticator app.
 *
 * The database refuses it as soon as any staff member has signed in and chosen a
 * password. The development staff seed is never used on a hosted project.
 */
import { randomBytes, randomUUID } from "node:crypto";

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1].trim() : "";
};
// Problems end the run by throwing: calling process.exit() while a request is still
// closing crashes Node on Windows.
class Stop extends Error {}
function stop(message) {
  throw new Stop(message);
}

async function main() {
  const url = option("url").replace(/\/+$/, "");
  const root = option("root").toLowerCase();
  const username = option("username").toLowerCase();
  const displayName = option("name");

  const hosted = /^https:\/\/[a-z]{20}\.supabase\.co$/.test(url);
  const local = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url);
  if (!hosted && !local)
    stop("--url must be https://<project-ref>.supabase.co (Supabase → Settings → API → Project URL)");
  if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(root)) {
    stop("--root must be the site's root domain, e.g. makolamarketplace.com or staging.makolamarketplace.com");
  }
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
    stop("--username has 3 to 32 lower-case letters, digits, dots, dashes or underscores");
  }
  if (displayName.length < 1 || displayName.length > 80)
    stop('--name is the person\'s name, 1 to 80 characters, e.g. --name "Ama Mensah"');

  /** Reads one line without showing it. */
  function askHidden(question) {
    return new Promise((resolve, reject) => {
      const { stdin, stdout } = process;
      if (!stdin.isTTY) return reject(new Error("no terminal to ask in; set MAKOLA_SETUP_KEY for this one command"));
      stdout.write(question);
      stdin.setRawMode(true);
      stdin.resume();
      stdin.setEncoding("utf8");
      let value = "";
      const onData = (chunk) => {
        for (const ch of chunk) {
          if (ch === "\r" || ch === "\n") {
            stdin.setRawMode(false);
            stdin.pause();
            stdin.off("data", onData);
            stdout.write("\n");
            return resolve(value);
          }
          if (ch === "\u0003") {
            stdin.setRawMode(false);
            stdin.pause();
            stdin.off("data", onData);
            stdout.write("\n");
            return reject(new Error("cancelled"));
          }
          if (ch === "\u0008" || ch === "\u007f") value = value.slice(0, -1);
          else if (ch >= " ") value += ch;
        }
      };
      stdin.on("data", onData);
    });
  }

  let secretKey = (process.env.MAKOLA_SETUP_KEY ?? "").trim();
  if (!secretKey) {
    try {
      secretKey = (await askHidden(`Secret key of ${url} (starts with sb_secret_, typing is hidden): `)).trim();
    } catch (error) {
      stop(error.message);
    }
  }
  if (!secretKey.startsWith("sb_secret_")) stop("that is not a secret key (it starts with sb_secret_)");

  const headers = { apikey: secretKey, authorization: `Bearer ${secretKey}`, "content-type": "application/json" };

  async function call(method, path, body, extra = {}) {
    let response;
    try {
      response = await fetch(`${url}${path}`, {
        method,
        headers: { ...headers, ...extra },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      stop(`${url} did not answer (${error.name === "TimeoutError" ? "timed out" : error.message})`);
    }
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { ok: response.ok, status: response.status, data };
  }
  const rpc = (name, params) => call("POST", `/rest/v1/rpc/${name}`, params, { "content-profile": "api" });
  const reason = (result) =>
    typeof result.data === "object" && result.data
      ? (result.data.message ?? result.data.msg ?? result.data.error_description ?? JSON.stringify(result.data))
      : String(result.data ?? `HTTP ${result.status}`);

  const needed = await rpc("first_admin_needed", {});
  if (!needed.ok) {
    stop(
      needed.status === 401 || needed.status === 403
        ? "the key was refused: use the secret key of this project (Supabase → Settings → API Keys → Secret keys)"
        : `the project is not ready (${reason(needed)}). Apply the migrations first (the Deploy workflow does it).`,
    );
  }
  if (needed.data !== true) {
    stop("staff have signed in to this project already. An admin invites new staff in Admin → Staff.");
  }

  /** Three groups of four characters that are not confused when read aloud (as Admin → Staff gives). */
  function temporaryPassword() {
    const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const limit = 256 - (256 % alphabet.length);
    const chars = [];
    while (chars.length < 12) {
      for (const byte of randomBytes(24))
        if (byte < limit && chars.length < 12) chars.push(alphabet[byte % alphabet.length]);
    }
    return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8, 12)].map((g) => g.join("")).join("-");
  }

  const staffMemberId = randomUUID();
  const password = temporaryPassword();
  const created = await call("POST", "/auth/v1/admin/users", {
    email: `${staffMemberId}@staff-login.${root}`,
    password,
    email_confirm: true,
    app_metadata: { account_type: "staff" },
  });
  if (!created.ok || !created.data?.id) stop(`the sign-in account could not be created (${reason(created)})`);

  const staff = await rpc("create_first_admin", {
    p_staff_member_id: staffMemberId,
    p_auth_user_id: created.data.id,
    p_username: username,
    p_display_name: displayName,
  });
  if (!staff.ok) {
    const removed = await call("DELETE", `/auth/v1/admin/users/${created.data.id}`);
    stop(
      `${reason(staff)}${removed.ok ? "" : `\nThe unused sign-in account ${created.data.id} could not be removed; delete it in Supabase → Authentication → Users.`}`,
    );
  }

  const scheme = local ? "http" : "https";
  const port = local ? ":3000" : "";
  console.log(`
The first admin is ready.

  Sign in at:          ${scheme}://admin.${root}${port}/sign-in
  Username:            ${username}
  Temporary password:  ${password}

Write the password down now: it is not shown again and is stored nowhere.
At the first sign-in you choose your own password, then set up the authenticator
app. After that, add the other staff in Admin → Staff.
`);
}

main().catch((error) => {
  console.error(`create-first-admin: ${error instanceof Stop ? error.message : (error?.stack ?? error)}`);
  process.exitCode = 1;
});
