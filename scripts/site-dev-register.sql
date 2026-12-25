-- Development only (scripts/site-dev.mjs register): a second, test location in the
-- local "cloud" database, copied from West Bellfort, and a site registered for it.
-- The site stack (makola-site) then plays that location's Local Operations Server,
-- without touching the main location other sessions and tests use. Never run in
-- staging or production. Prints the pairing code.
\set ON_ERROR_STOP on
begin;

create temp table m (old uuid primary key, new uuid not null) on commit drop;

-- old id -> new id for the location and everything at it.
create function pg_temp.remap(p jsonb) returns jsonb language sql stable as $$
  select jsonb_object_agg(e.key, coalesce(to_jsonb(m.new), e.value))
  from jsonb_each(p) e left join m on m.old::text = e.value #>> '{}' and jsonb_typeof(e.value) = 'string';
$$;
create function pg_temp.new_id(p uuid) returns uuid language sql immutable as $$
  select md5(p::text || ':site-dev')::uuid;
$$;

do $$
declare
  v_src uuid := '00000000-0000-4000-8000-000000000001';
  v_dst uuid := '00000000-0000-4000-8000-0000000005e1';
  r record;
begin
  if not exists (select 1 from public.locations where id = v_dst) then
    insert into m values (v_src, v_dst);
    insert into m select id, pg_temp.new_id(id) from public.division_locations where location_id = v_src;
    insert into m select id, pg_temp.new_id(id) from public.inventory_locations
      where division_location_id in (select old from m);
    insert into m select id, pg_temp.new_id(id) from public.prep_stations where division_location_id in (select old from m)
      on conflict do nothing;

    perform sync.apply_row('public.locations', 'upsert', to_jsonb(l) || jsonb_build_object(
      'id', v_dst, 'code', 'site-dev', 'name', 'Test site', 'order_prefix', 'TS',
      'require_registered_pos_terminal', false))
    from public.locations l where l.id = v_src;
    perform sync.apply_row('public.division_locations', 'upsert', pg_temp.remap(to_jsonb(d)))
    from public.division_locations d where d.location_id = v_src;
    perform sync.apply_row('public.division_location_hours', 'upsert',
                           pg_temp.remap(to_jsonb(h)) || jsonb_build_object('id', pg_temp.new_id(h.id)))
    from public.division_location_hours h where h.division_location_id in (select old from m);
    perform sync.apply_row('public.inventory_locations', 'upsert', pg_temp.remap(to_jsonb(i)))
    from public.inventory_locations i where i.id in (select old from m);
    perform sync.apply_row('public.prep_stations', 'upsert', pg_temp.remap(to_jsonb(p)))
    from public.prep_stations p where p.id in (select old from m);
    perform sync.apply_row('public.offering_locations', 'upsert', pg_temp.remap(to_jsonb(o)))
    from public.offering_locations o where o.division_location_id in (select old from m);
    perform sync.apply_row('public.tax_rates', 'upsert',
                           pg_temp.remap(to_jsonb(t)) || jsonb_build_object('id', pg_temp.new_id(t.id)))
    from public.tax_rates t where t.location_id = v_src;
    perform sync.apply_row('public.delivery_fee_tiers', 'upsert',
                           pg_temp.remap(to_jsonb(t)) || jsonb_build_object('id', pg_temp.new_id(t.id)))
    from public.delivery_fee_tiers t where t.division_location_id in (select old from m);
    perform sync.apply_row('public.offering_prices', 'upsert',
                           pg_temp.remap(to_jsonb(p)) || jsonb_build_object('id', pg_temp.new_id(p.id)))
    from public.offering_prices p where p.location_id = v_src;
    -- Opening stock for tracked items, as movements (the site counts its own levels from them).
    for r in
      select l.inventory_location_id, l.variant_id, l.on_hand from public.inventory_levels l
      where l.inventory_location_id in (select old from m) and l.on_hand > 0
    loop
      perform private.apply_movement(pg_temp.new_id(r.inventory_location_id), r.variant_id, r.on_hand, 'adjustment',
                                     false, null, 'Opening stock (site-dev)');
    end loop;
    raise notice 'site-dev: created the test location';
  end if;
end;
$$;

-- The site and its server's device, as api.create_site makes them.
do $$
declare
  v_dst uuid := '00000000-0000-4000-8000-0000000005e1';
  v_device uuid;
  v_site uuid;
  v_code jsonb;
begin
  select id, device_id into v_site, v_device from public.sites where location_id = v_dst;
  if v_site is null then
    insert into public.devices (kind, location_id, name, capabilities)
    values ('site_server', v_dst, 'Site server site-dev', '{}') returning id into v_device;
    insert into public.sites (location_id, code, status, device_id)
    values (v_dst, 'site-dev', 'provisioning', v_device) returning id into v_site;
  else
    -- A fresh site database: unpair the old server and send everything again.
    update public.devices
    set status = 'pending_pairing', token_hash = null, token_hash_previous = null, previous_valid_until = null
    where id = v_device;
    delete from sync.change_log where site_id = v_site;
    update public.sites set pulled_pos = 0, last_pull_at = null, last_upload_at = null where id = v_site;
  end if;
  perform sync.seed_site(v_site);
  v_code := private.issue_pairing_code(v_device);
  raise notice 'site-dev: site % pairing code %', v_site, v_code ->> 'pairing_code';
end;
$$;

commit;
