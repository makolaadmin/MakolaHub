#!/usr/bin/env node
// Removes what the end-to-end tests leave in the LOCAL development database:
//   - orders placed with an @example.test contact email (every e2e order uses one);
//   - devices whose name ends in a test run's stamp (" mxxrq251": Date.now() in base 36),
//     with the orders and payments taken on them;
//   - customers the tests made, once their orders are gone: an @example.test email, or a
//     staff sign-in address (@staff-login.*, made by invitations before migration 0048),
//     and the @example.test sign-in accounts of customers (never a staff member's).
//     A customer who still has an order is kept.
// Everything that depends on those rows goes too (items, events, payments, notifications,
// stock movements, pairing codes, screens), found from the foreign keys. The net stock
// effect of the removed movements is given back to stock on hand. The audit log is kept.
//
// Usage: pnpm db:clean-test            (dry run: counts only, nothing changes)
//        pnpm db:clean-test --apply    (deletes; cannot be undone)
//        add --run=<stamp> to touch one till run only: the devices ending in that stamp, the
//        orders taken on them, and those orders' test customers. Other runs' rows stay.
//
// Local only: it refuses any database that is not on 127.0.0.1 / localhost. Orders and
// order history are immutable by design (triggers); this script turns triggers off for its
// own transaction only (session_replication_role = replica), which only a local
// superuser can do. Never point it at a real database.
import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:55322/postgres";
const apply = process.argv.includes("--apply");

const host = new URL(DATABASE_URL).hostname;
if (host !== "127.0.0.1" && host !== "localhost") {
  console.error(`db:clean-test refuses ${host}: it only runs against the local development database.`);
  process.exit(1);
}

const run = process.argv.find((a) => a.startsWith("--run"))?.replace(/^--run=?/, "");
if (run !== undefined && !/^m[a-z0-9]{7}$/.test(run)) {
  console.error("db:clean-test: --run needs a run's stamp, such as --run=mxxrq251.");
  process.exit(1);
}

const STAMPED_DEVICE = run ? ` ${run}$` : String.raw` m[a-z0-9]{7}$`;
const EVERY_RUN = run === undefined;

const sql = String.raw`
create temp table purge_counts (tbl text, n bigint) on commit drop;

-- Deletes rows of p_table matching p_where, children first (single-column foreign keys).
create function pg_temp.purge(p_table regclass, p_where text, p_depth int default 0)
returns void language plpgsql as $$
declare
  r record;
  n bigint;
begin
  if p_depth > 8 then
    raise exception 'db:clean-test: foreign keys nest too deep at %', p_table;
  end if;
  for r in
    select c.conrelid::regclass as child, a.attname as child_col, pa.attname as parent_col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
    where c.contype = 'f' and c.confrelid = p_table and c.conrelid <> p_table
      and cardinality(c.conkey) = 1
  loop
    perform pg_temp.purge(r.child,
      format('%I in (select %I from %s where %s)', r.child_col, r.parent_col, p_table, p_where), p_depth + 1);
  end loop;
  -- Stock: give back the net effect of the movements about to go.
  if p_table = 'public.inventory_movements'::regclass then
    execute format($q$
      update public.inventory_levels l set on_hand = l.on_hand - m.qty, updated_at = now()
      from (select inventory_location_id, variant_id, sum(quantity) as qty
            from public.inventory_movements where %s group by 1, 2) m
      where l.inventory_location_id = m.inventory_location_id and l.variant_id = m.variant_id$q$, p_where);
  end if;
  execute format('delete from %s where %s', p_table, p_where);
  get diagnostics n = row_count;
  if n > 0 then
    insert into purge_counts values (p_table::text, n);
  end if;
end;
$$;

set local session_replication_role = replica;

create temp table purge_devices on commit drop as
  select id from public.devices where name ~ '${STAMPED_DEVICE}';
create temp table purge_orders on commit drop as
  select id from public.orders
  where (${EVERY_RUN} and contact_email like '%@example.test') or pos_device_id in (select id from purge_devices);
create temp table run_customers on commit drop as
  select distinct customer_id as id from public.orders where id in (select id from purge_orders);

-- Orders that point at a doomed order (a reorder) keep their own row.
update public.orders set related_order_id = null
where related_order_id in (select id from purge_orders) and id not in (select id from purge_orders);

select pg_temp.purge('public.orders', 'id in (select id from purge_orders)');
select pg_temp.purge('public.devices', 'id in (select id from purge_devices)');

-- Test customers and their sign-in accounts, after their orders.
create temp table purge_users on commit drop as
  select u.id from auth.users u
  where u.email like '%@example.test'
    and (${EVERY_RUN} or exists (select 1 from public.customers c
                                 where c.auth_user_id = u.id and c.id in (select id from run_customers)))
    and not exists (select 1 from public.staff_members s where s.auth_user_id = u.id);
create temp table purge_customers on commit drop as
  select c.id from public.customers c
  where (c.email like '%@example.test' or c.email like '%@staff-login.%'
         or c.auth_user_id in (select id from purge_users))
    and (${EVERY_RUN} or c.id in (select id from run_customers))
    and not exists (select 1 from public.orders o where o.customer_id = c.id);
-- An account whose customer is kept (it has orders) keeps its sign-in too.
delete from purge_users u
where exists (select 1 from public.customers c
              where c.auth_user_id = u.id and c.id not in (select id from purge_customers));
-- Records merged into a doomed customer keep their own row.
update public.customers set merged_into_id = null
where merged_into_id in (select id from purge_customers) and id not in (select id from purge_customers);

select pg_temp.purge('public.customers', 'id in (select id from purge_customers)');
select pg_temp.purge('auth.users', 'id in (select id from purge_users)');
`;

const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();
try {
  await client.query("begin");
  await client.query(sql);
  const { rows } = await client.query("select tbl, sum(n)::bigint as n from purge_counts group by tbl order by tbl");
  if (rows.length === 0) console.log("No test data found.");
  else {
    console.log(apply ? "Deleted:" : "Would delete (dry run; add --apply to delete):");
    for (const r of rows) console.log(`  ${r.tbl.padEnd(34)} ${r.n}`);
  }
  await client.query(apply ? "commit" : "rollback");
} catch (error) {
  await client.query("rollback").catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
