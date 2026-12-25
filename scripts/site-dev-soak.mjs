#!/usr/bin/env node
/**
 * Phase L soak (G-11, ADR-133), on the two local stacks after `site-dev.mjs register`
 * and the agent's `pair` and `init`. Till orders are rung up at the site in batches
 * while the sync agent runs and is killed at random moments (mid-upload included);
 * then a slice of delivered events is sent again (duplicates). At the end the cloud
 * must hold exactly what the site holds: orders, lines, payments, the stock ledger,
 * and no failures.
 *
 *   node scripts/site-dev-soak.mjs [orders=300]
 *
 * Development only. It uses the admin login's staff record for the till session
 * (a session row made and removed inside each batch's transaction).
 */
import { spawn, spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const total = Number(process.argv[2] ?? 300);
const batch = 25;
const location = "00000000-0000-4000-8000-0000000005e1";
const admin = "00000000-0000-4000-8000-000000085a01";
const session = "00000000-0000-4000-8000-0000005e55e3";
const id = (s) => `00000000-0000-4000-8000-${s.padStart(12, "0")}`;

function psql(container, sql) {
  const result = spawnSync(
    "docker",
    ["exec", "-i", container, "psql", "-U", "postgres", "-q", "-At", "-v", "ON_ERROR_STOP=1"],
    {
      input: sql,
      encoding: "utf8",
    },
  );
  if (result.status !== 0) throw new Error(`${container}: ${result.stderr}`);
  return result.stdout.trim();
}
const site = (sql) => psql("supabase_db_makola-site", sql);
const cloud = (sql) => psql("supabase_db_makola-rev", sql);

/** n till orders in one transaction: mostly a Kitchen item, every tenth a tracked Store item. */
function ringUp(n, offset) {
  const lines = [];
  for (let i = 0; i < n; i += 1) {
    const store = (offset + i) % 10 === 0;
    const division = store ? id("d2") : id("d1");
    const offering = store ? id("d0003") : id("d0002");
    lines.push(`
      v := api.place_order(jsonb_build_object('channel', 'pos', 'origin_app', 'pos', 'location_id', '${location}',
        'idempotency_key', gen_random_uuid(),
        'groups', jsonb_build_array(jsonb_build_object('division_id', '${division}', 'method', 'pickup')),
        'lines', jsonb_build_array(jsonb_build_object('division_id', '${division}', 'offering_id', '${offering}',
                                                      'variant_id', '${id("c0021")}', 'quantity', 1))));
      perform api.record_counter_payment((v ->> 'order_id')::uuid, 'cash', (v ->> 'total_cents')::bigint, 100000);`);
  }
  site(`
    begin;
    insert into auth.sessions (id, user_id, created_at, updated_at, aal) values ('${session}', '${admin}', now(), now(), 'aal2');
    with f as (insert into private.staff_session_families (staff_member_id, started_at)
               select id, now() from public.staff_members where auth_user_id = '${admin}' returning id)
    insert into private.staff_sessions (session_id, family_id, app) select '${session}', f.id, 'pos' from f;
    set local role authenticated;
    select set_config('request.headers', '{}', true), set_config('request.jwt.claims', jsonb_build_object(
      'sub', '${admin}', 'role', 'authenticated', 'session_id', '${session}', 'aal', 'aal2',
      'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true);
    do $$ declare v jsonb; begin ${lines.join("")} end $$;
    reset role;
    delete from private.staff_session_families
    where id in (select family_id from private.staff_sessions where session_id = '${session}');
    delete from auth.sessions where id = '${session}';
    commit;`);
}

let agent = null;
let restarts = 0;
function startAgent() {
  agent = spawn(process.execPath, ["--env-file=.site-dev/site.env", "apps/sync/src/main.ts", "run"], {
    cwd: root,
    stdio: "ignore",
    env: { ...process.env, MAKOLA_SYNC_IDLE_MS: "500" },
  });
}
function killAgent() {
  agent?.kill("SIGKILL");
  agent = null;
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One "cashier" rings up every order here: the till's per-cashier limit is lifted for
// the run and put back at the end.
const limit = site("select pos_per_cashier_per_10_minutes from private.order_limits");
site("update private.order_limits set pos_per_cashier_per_10_minutes = 100000");
process.on("exit", () => {
  killAgent();
  site(`update private.order_limits set pos_per_cashier_per_10_minutes = ${Number(limit)}`);
});

const before = Number(site(`select count(*) from public.orders where location_id = '${location}'`));
console.log(`soak: ${total} till orders in batches of ${batch}; the agent is killed at random`);
startAgent();
for (let done = 0; done < total; done += batch) {
  ringUp(Math.min(batch, total - done), done);
  if (Math.random() < 0.4) {
    // Killed somewhere in its next upload or pull.
    await sleep(Math.floor(Math.random() * 400));
    killAgent();
    restarts += 1;
    startAgent();
  }
}

// Duplicates: a slice of what was delivered goes again.
const resent = site(`with d as (delete from sync.outbox_delivery where event_id in
  (select event_id from sync.outbox_delivery where acked_at is not null order by random() limit 50) returning 1)
  select count(*) from d`);
console.log(`soak: ${restarts} agent kills; ${resent} delivered events sent again`);

// Wait until the site has nothing left to send.
for (let i = 0; i < 120; i += 1) {
  const pending = Number(site("select jsonb_array_length(sync.pending_upload(200))"));
  if (pending === 0) break;
  await sleep(1000);
}
await sleep(2000);
killAgent();

const facts = `
  select (select count(*) from public.orders where location_id = '${location}') as orders,
         (select count(*) from public.order_items i join public.fulfillment_groups g on g.id = i.fulfillment_group_id
          join public.orders o on o.id = g.order_id where o.location_id = '${location}') as items,
         (select coalesce(sum(p.amount_cents), 0) from public.payments p join public.orders o on o.id = p.order_id
          where o.location_id = '${location}') as paid_cents,
         (select coalesce(sum(m.quantity), 0) from public.inventory_movements m join public.inventory_locations i
          on i.id = m.inventory_location_id where i.location_id = '${location}') as ledger,
         (select count(*) from (select inventory_location_id, variant_id, sum(quantity) total from public.inventory_movements
            where inventory_location_id in (select id from public.inventory_locations where location_id = '${location}')
            group by 1, 2) m left join public.inventory_levels l using (inventory_location_id, variant_id)
          where l.on_hand is distinct from m.total) as level_mismatches`;
const atSite = site(facts);
const atCloud = cloud(facts);
const failures = cloud("select count(*) from sync.failures where resolved_at is null");
const pending = site("select jsonb_array_length(sync.pending_upload(200))");
console.log(`site : orders|items|paid_cents|ledger|level_mismatches = ${atSite}`);
console.log(`cloud: orders|items|paid_cents|ledger|level_mismatches = ${atCloud}`);
console.log(
  `new orders at the site: ${Number(atSite.split("|")[0]) - before}; open failures: ${failures}; left to send: ${pending}`,
);
const ok = atSite === atCloud && failures === "0" && pending === "0" && atSite.endsWith("|0");
console.log(ok ? "soak: PASS" : "soak: FAIL");
process.exit(ok ? 0 : 1);
