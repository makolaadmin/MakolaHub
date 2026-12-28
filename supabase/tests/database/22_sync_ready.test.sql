-- The sync-ready schema (0046; Phase L milestone L2; ADR-044 to ADR-046, ADR-076):
-- time-ordered ids made at the origin, order numbers that two disconnected writers
-- can never both issue, single-writer guards (row and statement), the handover of a
-- group, the site-owned 86 switch, and the sync tables closed to the API roles.
-- The schema-wide rules (every table classified and guarded) are in 00_schema_rules.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(56);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create function pg_temp.is_v7(p uuid) returns boolean language sql immutable as $$
  select substr(p::text, 15, 1) = '7' and substr(p::text, 20, 1) in ('8', '9', 'a', 'b');
$$;
create function pg_temp.apply(p_on boolean) returns void language sql as $$
  select set_config('makola.sync_apply', case when p_on then 'on' else '' end, true);
$$;

-- The Kitchen outlet: open around the clock, online, pickup.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations
set online_ordering_enabled = true, pickup_enabled = true, allow_guest_checkout = true, ordering_paused_until = null
where id = pg_temp.id('a0c1');
delete from public.outlet_availability where division_location_id in (pg_temp.id('a0c1'), pg_temp.id('a0c2'));
select set_config('request.jwt.claims', '', true), set_config('request.headers', '{}', true);

create function pg_temp.place() returns jsonb language sql volatile as $$
  select api.place_order(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', '{"name":"Ama Guest","email":"ama@test.invalid","phone":"+17135550100"}'::jsonb,
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', pg_temp.id('c0021'), 'quantity', 1))));
$$;

-- ---------------------------------------------------------------------------
-- 1. UUIDv7, made where the record is made
-- ---------------------------------------------------------------------------
select ok(pg_temp.is_v7(public.uuid_v7()), 'uuid_v7 gives version 7 with the RFC variant');
select ok(abs(('x' || left(replace(public.uuid_v7()::text, '-', ''), 12))::bit(48)::bigint
              - (extract(epoch from clock_timestamp()) * 1000)::bigint) < 5000,
          'its first 48 bits are the time in milliseconds');
select public.uuid_v7() as early \gset
select pg_sleep(0.003);
select ok(:'early'::uuid < public.uuid_v7(), 'later ids sort after earlier ones');
select is((select count(distinct public.uuid_v7()) from generate_series(1, 10000)), 10000::bigint,
          '10,000 ids made at once are all different');
select is(
  (select array_agg(n.nspname || '.' || c.relname order by 1)
   from pg_index i
   join pg_class c on c.oid = i.indrelid
   join pg_namespace n on n.oid = c.relnamespace
   join pg_attribute a on a.attrelid = c.oid and a.attnum = i.indkey[0]
   join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
   where i.indisprimary and i.indnatts = 1 and n.nspname in ('public', 'private', 'sync')
     and a.atttypid = 'uuid'::regtype and pg_get_expr(d.adbin, d.adrelid) <> 'uuid_v7()'),
  null, 'every uuid primary key with a default defaults to uuid_v7');

select pg_temp.place() ->> 'order_id' as order1 \gset
select ok(pg_temp.is_v7(:'order1'::uuid), 'a new order''s id is version 7');
select ok((select bool_and(pg_temp.is_v7(id)) from public.fulfillment_groups where order_id = :'order1'),
          'its groups'' ids are version 7');
select ok((select bool_and(pg_temp.is_v7(id)) from public.order_items where fulfillment_group_id in (select id from public.fulfillment_groups where order_id = :'order1')),
          'its items'' ids are version 7');

-- ---------------------------------------------------------------------------
-- 2. Order numbers by origin (amends ADR-025)
-- ---------------------------------------------------------------------------
select ok((select daily_number between 5001 and 8999 from public.orders where id = :'order1'),
          'an order placed in the cloud is numbered in the cloud range');
select is((select (origin, owner_site_id)::text from public.orders where id = :'order1'), '(cloud,)',
          'it is made in the cloud and owned by the cloud');
select is((select count(*) from (
             select owner_site_id, origin from public.fulfillment_groups where order_id = :'order1'
             union all select owner_site_id, origin from public.order_items where fulfillment_group_id in (select id from public.fulfillment_groups where order_id = :'order1')
             union all select owner_site_id, origin from public.order_events where order_id = :'order1'
             union all select owner_site_id, origin from public.payments where order_id = :'order1') x
           where x.owner_site_id is not null or x.origin <> 'cloud'), 0::bigint,
          'its groups, items, events and payments too');

select is(private.daily_number('site', 1), 1001, 'a site''s first order of the day is 1001');
select is(private.daily_number('cloud', 1), 5001, 'the cloud''s first is 5001');
select is(private.daily_number('site', 3999), 4999, 'the site range ends at 4999');
select is(private.daily_number('cloud', 3999), 8999, 'the cloud range ends at 8999');
select is(array[private.daily_number('site', 4000), private.daily_number('cloud', 4000)], array[10001, 50001],
          'past 3,999 orders, each continues in a five-digit range of its own');
select throws_like($$ select private.daily_number('cloud', 44000) $$, '%MAKOLA_RATE_LIMITED%',
                   'and refuses only past 43,998 orders in one day');
select is((select count(*) from generate_series(1, 43998) k
           join generate_series(1, 43998) j on private.daily_number('site', k) = private.daily_number('cloud', j)),
          0::bigint, 'counters cannot collide: no site number is ever a cloud number');
select is((select count(distinct private.daily_number('site', k)) + count(distinct private.daily_number('cloud', k))
           from generate_series(1, 43998) k), 87996::bigint, 'and neither repeats itself');

-- The two counters are separate even in one database.
select is(private.next_daily_number(pg_temp.id('1'), date '2030-01-01'), 5001, 'cloud counter: 5001');
select is(private.next_daily_number(pg_temp.id('1'), date '2030-01-01'), 5002, 'then 5002');

-- ---------------------------------------------------------------------------
-- 3. Single writer, in the cloud
-- ---------------------------------------------------------------------------
insert into public.sites (location_id, code) values (pg_temp.id('1'), 'bellfort') returning id as site \gset
select ok(pg_temp.is_v7(:'site'::uuid), 'a site is registered (ids are version 7 here too)');

select throws_like(format($$ insert into public.outlet_availability (division_location_id, offering_id, is_available,
                                owner_site_id, origin) values (%L, %L, false, %L, 'site') $$,
                          pg_temp.id('a0c1'), pg_temp.id('d0005'), :'site'),
                   '%MAKOLA_NOT_OWNER%', 'the cloud cannot create a row owned by a site');

select pg_temp.apply(true);
select lives_ok(format($$ insert into public.outlet_availability (division_location_id, offering_id, is_available,
                             owner_site_id, origin) values (%L, %L, false, %L, 'site') $$,
                       pg_temp.id('a0c1'), pg_temp.id('d0005'), :'site'),
                'the sync agent''s apply step replicates a site''s row');
select pg_temp.apply(false);
select throws_like(format($$ update public.outlet_availability set is_available = true
                             where offering_id = %L $$, pg_temp.id('d0005')),
                   '%MAKOLA_NOT_OWNER%', 'the cloud cannot change a site''s row');
select throws_like(format($$ delete from public.outlet_availability where offering_id = %L $$, pg_temp.id('d0005')),
                   '%MAKOLA_NOT_OWNER%', 'nor delete it');

insert into public.outlet_availability (division_location_id, offering_id, is_available)
values (pg_temp.id('a0c1'), pg_temp.id('d0006'), false);
select is((select (origin, owner_site_id)::text from public.outlet_availability where offering_id = pg_temp.id('d0006')),
          '(cloud,)', 'a row made in the cloud is the cloud''s');
select lives_ok(format($$ update public.outlet_availability set is_available = true where offering_id = %L $$,
                       pg_temp.id('d0006')), 'the cloud changes its own row');
select throws_like(format($$ update public.outlet_availability set owner_site_id = %L where offering_id = %L $$,
                          :'site', pg_temp.id('d0006')),
                   '%MAKOLA_NOT_OWNER%', 'and cannot give it away');
select throws_like(format($$ update public.outlet_availability set origin = 'site' where offering_id = %L $$,
                          pg_temp.id('d0006')),
                   '%MAKOLA_IMMUTABLE%', 'where a row was made never changes');
select lives_ok($$ update public.products set name = name where false $$,
                'cloud-owned tables are written in the cloud');

-- Handover (OFFLINE_FIRST §5): the site acknowledges the online group; from then on its status is the site's.
select throws_like(format($$ update public.fulfillment_groups set owner_site_id = %L where order_id = %L $$,
                          :'site', :'order1'),
                   '%MAKOLA_NOT_OWNER%', 'only the sync agent hands a group over');
select pg_temp.apply(true);
select lives_ok(format($$ update public.fulfillment_groups set owner_site_id = %L where order_id = %L $$,
                       :'site', :'order1'), 'the sync agent hands the group over');
-- ADR-133 (amends OFFLINE_FIRST §5): the whole released order goes to the site, header included.
select lives_ok(format($$ update public.orders set owner_site_id = %L where id = %L $$, :'site', :'order1'),
                'the sync agent hands the order header over too (ADR-133)');
select pg_temp.apply(false);
select throws_like(format($$ update public.fulfillment_groups set status = 'accepted' where order_id = %L $$, :'order1'),
                   '%MAKOLA_NOT_OWNER%', 'the cloud can no longer move a handed-over group');
select is((select origin::text from public.fulfillment_groups where order_id = :'order1'), 'cloud',
          'it still shows where it was made');

-- ---------------------------------------------------------------------------
-- 4. The same database as a site's Local Operations Server
-- ---------------------------------------------------------------------------
update private.deployment set site_id = :'site';
select is(private.deployment_origin()::text, 'site', 'a deployment set to a site is a site');

select is(private.next_daily_number(pg_temp.id('1'), date '2030-01-01'), 1001, 'site counter: 1001');
select is(private.next_daily_number(pg_temp.id('1'), date '2030-01-01'), 1002, 'then 1002');

insert into public.outlet_availability (division_location_id, offering_id, is_available)
values (pg_temp.id('a0c1'), pg_temp.id('d0007'), false);
select is((select (origin, owner_site_id = :'site')::text from public.outlet_availability
           where offering_id = pg_temp.id('d0007')), '(site,t)', 'rows made at the site are the site''s');
select lives_ok(format($$ update public.outlet_availability set is_available = true where offering_id = %L $$,
                       pg_temp.id('d0005')), 'the site changes its own rows');
select throws_like(format($$ update public.outlet_availability set is_available = false where offering_id = %L $$,
                          pg_temp.id('d0006')),
                   '%MAKOLA_NOT_OWNER%', 'but not the cloud''s');
select lives_ok(format($$ update public.fulfillment_groups set owner_site_id = owner_site_id where order_id = %L $$,
                       :'order1'), 'a handed-over group is the site''s to change');
select throws_like($$ update public.products set name = name where false $$, '%MAKOLA_NOT_OWNER%',
                   'a site never writes a cloud-owned table, even zero rows');
select throws_like($$ delete from public.payment_events where false $$, '%MAKOLA_NOT_OWNER%',
                   'nor a cloud-only one');
-- (A site does queue customer emails: they are forwarded to the cloud, which sends them; ADR-133.)
select pg_temp.apply(true);
select lives_ok($$ update public.products set name = name where false $$,
                'the sync agent applies the cloud''s changes at the site');
select pg_temp.apply(false);
update private.deployment set site_id = null;

-- ---------------------------------------------------------------------------
-- 5. The 86 switch, now site-owned
-- ---------------------------------------------------------------------------
select hasnt_column('public', 'offering_locations', 'is_available', 'the switch left offering_locations');
insert into public.outlet_availability (division_location_id, offering_id, variant_id, is_available)
values (pg_temp.id('a0c1'), pg_temp.id('d0001'), pg_temp.id('c0012'), false);
select ok(not (select is_available from public.sellable_items
               where division_location_id = pg_temp.id('a0c1') and variant_id = pg_temp.id('c0012')),
          'one size can be 86''d');
select ok((select is_available from public.sellable_items
           where division_location_id = pg_temp.id('a0c1') and variant_id = pg_temp.id('c0011')),
          'the other size stays on sale');
select ok(not private.offering_available(pg_temp.id('d0001'), pg_temp.id('a0c1'), pg_temp.id('c0012'))
          and private.offering_available(pg_temp.id('d0001'), pg_temp.id('a0c1'), pg_temp.id('c0011')),
          'the order core sees the same');
update public.outlet_availability set unavailable_until = now() - interval '1 minute'
where offering_id = pg_temp.id('d0001');
select ok((select is_available from public.sellable_items
           where division_location_id = pg_temp.id('a0c1') and variant_id = pg_temp.id('c0012')),
          'a switch whose restore time has passed is back on sale');
select private.restore_availability() as restored \gset
select ok(:restored >= 1 and (select is_available from public.outlet_availability where offering_id = pg_temp.id('d0001')),
          'and the job switches it back on');

-- ---------------------------------------------------------------------------
-- 6. Closed to the API roles
-- ---------------------------------------------------------------------------
select ok(not has_schema_privilege('anon', 'sync', 'usage') and not has_schema_privilege('authenticated', 'sync', 'usage'),
          'the sync schema is closed to anon and authenticated');
select ok(not has_table_privilege('authenticated', 'public.sites', 'select')
          and not has_table_privilege('authenticated', 'public.review_flags', 'select')
          and not has_table_privilege('authenticated', 'public.stock_allocations', 'select'),
          'sites, review flags and allocations are not readable directly');
select ok(has_table_privilege('anon', 'public.outlet_availability', 'select'),
          'the 86 switch is readable where the listing is (the storefront reads it)');
select is((select count(*)::int from information_schema.tables where table_schema = 'sync'), 13,
          'the sync tables exist (0140 applied_movements, 0142 agent_state, 0144 fresh_site_rows)');

select * from finish();
rollback;
