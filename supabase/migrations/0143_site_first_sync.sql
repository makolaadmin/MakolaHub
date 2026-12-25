-- Phase L (ADR-133): two fixes found by the first end-to-end run of a site.
--
-- 1. sync.prepare_fresh_site truncated public.sites with cascade, which also emptied
--    private.deployment (it references sites), so become_site had no row to set.
--    The singleton row is put back, and become_site makes sure it is there.
-- 2. A site counts its stock from the movement ledger, but it only received the
--    movements of orders handed to it. The cloud's own movements at the site's stock
--    rooms (opening stock, deliveries booked online) now go down too, read-only.
--    During the first pull the database is not yet a site, so after_apply does not
--    count them: become_site rebuilds the levels from the ledger once.

create or replace function sync.down_sites(p_table text, p_row jsonb)
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rule sync.ownership_rules;
  v_all uuid[];
begin
  select * into v_rule from sync.ownership_rules where table_name = p_table;
  if v_rule.down is null or v_rule.down = 'none' then
    return '{}';
  end if;
  select coalesce(array_agg(id), '{}') into v_all from public.sites where status in ('provisioning', 'active');
  if v_rule.rule = 'cloud' then
    return v_all;
  end if;
  -- A site-owned table: a row the cloud handed over goes to its site.
  if p_row ->> 'owner_site_id' is not null then
    return array[(p_row ->> 'owner_site_id')::uuid];
  end if;
  if v_rule.down = 'all' then
    return v_all;
  end if;
  -- The cloud's own stock movements at a site's stock rooms: the site's ledger.
  if p_table = 'inventory_movements' then
    return (select coalesce(array_agg(s.id), '{}')
            from public.inventory_locations i
            join public.sites s on s.location_id = i.location_id and s.status in ('provisioning', 'active')
            where i.id = (p_row ->> 'inventory_location_id')::uuid);
  end if;
  -- The cloud's own rows of an order a site holds (card payments, their refunds).
  if p_row ? 'order_id' then
    return (select coalesce(array_agg(o.owner_site_id), '{}') from public.orders o
            where o.id = (p_row ->> 'order_id')::uuid and o.owner_site_id is not null);
  end if;
  return '{}';
end;
$$;

create or replace function sync.prepare_fresh_site()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tables text;
begin
  if private.deployment_site_id() is not null then
    raise exception 'MAKOLA_FORBIDDEN: this server is already a site' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.orders) then
    raise exception 'MAKOLA_FORBIDDEN: this database already holds orders; use a fresh one' using errcode = 'P0001';
  end if;
  select string_agg(format('public.%I', table_name), ', ') into v_tables
  from sync.ownership_rules where rule in ('cloud', 'site') and to_regclass('public.' || table_name) is not null;
  execute 'truncate ' || v_tables || ' cascade';
  truncate public.inventory_levels, sync.applied_movements;
  delete from sync.cursor;
  insert into private.deployment default values on conflict do nothing;
end;
$$;

-- After the first pull: this database is the site from now on, and its stock levels
-- are the sum of the ledger it received.
create or replace function sync.become_site(p_site_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.sites where id = p_site_id) then
    raise exception 'MAKOLA_NOT_FOUND: pull from the cloud first; the site row is not here yet' using errcode = 'P0001';
  end if;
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
