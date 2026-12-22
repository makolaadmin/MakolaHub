-- Schema-wide rules (DATABASE_DESIGN §1, §14). These enumerate the catalogue, so
-- every future table and function is checked without editing this file.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

select is(
  (select array_agg(c.relname::text order by c.relname)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  null,
  'RLS is enabled on every table in public'
);

select is(
  (select array_agg(distinct g.table_name || ' ' || g.grantee || ' ' || g.privilege_type)
   from information_schema.role_table_grants g
   where g.table_schema = 'public'
     and g.grantee in ('anon', 'authenticated')
     and g.privilege_type <> 'SELECT'),
  null,
  'anon and authenticated have no write privileges on public tables (writes go through api.*)'
);

select is(
  (select array_agg(distinct g.table_name || ' ' || g.grantee || ' ' || g.privilege_type)
   from information_schema.column_privileges g
   where g.table_schema = 'public'
     and g.grantee in ('anon', 'authenticated')
     and g.privilege_type <> 'SELECT'
     -- The one exception (§14 rule 3): customers write their own addresses, under RLS.
     and not (g.table_name = 'customer_addresses' and g.grantee = 'authenticated'
              and g.privilege_type in ('INSERT', 'UPDATE'))),
  null,
  'anon and authenticated have no column-level write privileges, apart from customer addresses'
);

-- ADR-005: products carry identity only. Every price question needs a division.
select is(
  (select array_agg(column_name::text order by column_name)
   from information_schema.columns
   where table_schema = 'public' and table_name = 'products'
     and column_name ~ '(price|cents|stock|avail|tax|categor|division_id$|on_hand)'
     and column_name <> 'created_by_division_id'),
  null,
  'products has no price, availability, stock, tax or category column'
);

select is(
  (select array_agg(p.oid::regprocedure::text order by 1)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('api', 'private')
     and not coalesce(p.proconfig @> array['search_path=""'], false)),
  null,
  'every function in api and private pins search_path to empty'
);

select is(
  (select array_agg(p.oid::regprocedure::text order by 1)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('api', 'private')
     and (p.proacl is null
          or exists (select 1 from aclexplode(p.proacl) a
                     where a.grantee = 0 and a.privilege_type = 'EXECUTE'))),
  null,
  'no function in api or private is executable by PUBLIC'
);

select is(
  (select array_agg(p.oid::regprocedure::text order by 1)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef),
  null,
  'no SECURITY DEFINER function lives in public'
);

-- Every foreign key is backed by a non-partial index whose leading columns are the key's columns.
select is(
  (select array_agg(c.conrelid::regclass::text || ' ' || c.conname order by 1)
   from pg_constraint c
   join pg_namespace n on n.oid = c.connamespace
   where c.contype = 'f' and n.nspname = 'public'
     and not exists (
       select 1 from pg_index i
       where i.indrelid = c.conrelid
         and i.indpred is null
         and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] = c.conkey
     )),
  null,
  'every foreign key in public has a supporting index'
);

-- Single writer (ADR-045, ADR-076): every table says who owns it, and is guarded accordingly.
select is(
  (select array_agg(c.relname::text order by 1)
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and not exists (select 1 from sync.ownership_rules r where r.table_name = c.relname)),
  null,
  'every table in public has an ownership rule (sync.ownership_rules)'
);

select is(
  (select array_agg(r.table_name order by 1)
   from sync.ownership_rules r
   where r.rule = 'site'
     and (not exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = r.table_name and column_name = 'owner_site_id')
          or not exists (select 1 from information_schema.columns
                         where table_schema = 'public' and table_name = r.table_name and column_name = 'origin')
          or not exists (select 1 from pg_trigger t
                         where t.tgrelid = ('public.' || r.table_name)::regclass
                           and t.tgfoid = 'private.assert_owner'::regproc))),
  null,
  'every site-owned table has owner_site_id, origin and the row guard'
);

select is(
  (select array_agg(r.table_name order by 1)
   from sync.ownership_rules r
   where r.rule in ('cloud', 'cloud_only')
     and not exists (select 1 from pg_trigger t
                     where t.tgrelid = ('public.' || r.table_name)::regclass
                       and t.tgfoid = 'private.assert_cloud_owner'::regproc)),
  null,
  'every cloud-owned table has the statement guard'
);

select * from finish();
rollback;
