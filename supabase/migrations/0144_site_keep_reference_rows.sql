-- Phase L (ADR-133): preparing a fresh site truncates the synced tables with cascade,
-- which also emptied tables outside the sync that the migrations fill, such as
-- private.fulfillment_transitions (it references permissions): the site then
-- allowed no order status change. prepare_fresh_site now sets those rows aside
-- and become_site puts them back after the first pull, when what they reference
-- has arrived again.

create table sync.fresh_site_rows (
  table_name text primary key,
  rows jsonb not null
);
alter table sync.fresh_site_rows enable row level security;
revoke all on sync.fresh_site_rows from public, anon, authenticated;

-- The tables a truncate of the synced tables reaches that are not synced themselves.
create function sync.cascade_reach()
returns setof regclass
language sql
stable
security definer
set search_path = ''
as $$
  with recursive synced as (
    select to_regclass('public.' || table_name)::oid as r from sync.ownership_rules
    where rule in ('cloud', 'site') and to_regclass('public.' || table_name) is not null
  ), reach as (
    select c.conrelid::oid as r from pg_catalog.pg_constraint c
    where c.contype = 'f' and c.confrelid in (select r from synced) and c.conrelid not in (select r from synced)
    union
    select c.conrelid::oid from pg_catalog.pg_constraint c join reach on c.confrelid = reach.r where c.contype = 'f'
  )
  select r::regclass from reach;
$$;

create or replace function sync.prepare_fresh_site()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tables text;
  v_table regclass;
begin
  if private.deployment_site_id() is not null then
    raise exception 'MAKOLA_FORBIDDEN: this server is already a site' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.orders) then
    raise exception 'MAKOLA_FORBIDDEN: this database already holds orders; use a fresh one' using errcode = 'P0001';
  end if;
  delete from sync.fresh_site_rows;
  for v_table in select * from sync.cascade_reach() loop
    continue when v_table in ('private.deployment'::regclass, 'sync.fresh_site_rows'::regclass);
    execute format('insert into sync.fresh_site_rows select %L, jsonb_agg(to_jsonb(t)) from %s t having count(*) > 0',
                   v_table::text, v_table);
  end loop;
  select string_agg(format('public.%I', table_name), ', ') into v_tables
  from sync.ownership_rules where rule in ('cloud', 'site') and to_regclass('public.' || table_name) is not null;
  execute 'truncate ' || v_tables || ' cascade';
  truncate public.inventory_levels, sync.applied_movements;
  delete from sync.cursor;
  insert into private.deployment default values on conflict do nothing;
end;
$$;

create or replace function sync.become_site(p_site_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if not exists (select 1 from public.sites where id = p_site_id) then
    raise exception 'MAKOLA_NOT_FOUND: pull from the cloud first; the site row is not here yet' using errcode = 'P0001';
  end if;
  for r in select * from sync.fresh_site_rows loop
    execute format('insert into %s overriding system value select * from jsonb_populate_recordset(null::%s, $1)
                    on conflict do nothing', r.table_name, r.table_name) using r.rows;
  end loop;
  delete from sync.fresh_site_rows;
  insert into private.deployment (site_id) values (p_site_id)
  on conflict (singleton) do update set site_id = excluded.site_id, updated_at = now();
  insert into public.inventory_levels as l (inventory_location_id, variant_id, on_hand)
  select inventory_location_id, variant_id, sum(quantity) from public.inventory_movements
  group by inventory_location_id, variant_id
  on conflict (inventory_location_id, variant_id) do update set on_hand = excluded.on_hand, updated_at = now();
  insert into sync.applied_movements (movement_id)
  select id from public.inventory_movements
  on conflict do nothing;
end;
$$;

select sync.guard_triggers();
