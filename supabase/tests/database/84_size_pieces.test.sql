-- Pieces (0161, ADR-146): a size can say how many pieces it holds. Saving a size keeps, changes
-- or clears the number; an order line keeps the number it was placed with; the price never moves.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(19);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create temp table t as
select v.id as variant_id, v.product_id from public.product_variants v
join public.division_offerings o on o.product_id = v.product_id
where o.id = pg_temp.id('d0002') and v.archived_at is null order by v.id limit 1;
grant select on t to anon, service_role;
create function pg_temp.save(p jsonb) returns void language sql as $$
  select private.save_variants((select product_id from t),
                               jsonb_build_array(jsonb_build_object('id', (select variant_id from t)) || p));
$$;
create function pg_temp.pieces() returns integer language sql stable as $$
  select pieces from public.product_variants where id = (select variant_id from t);
$$;

-- Saving a size
select pg_temp.save('{"name": "Plate", "pieces": 2}');
select is(pg_temp.pieces(), 2, 'a size is saved with its pieces');
select pg_temp.save('{"name": "Plate"}');
select is(pg_temp.pieces(), 2, 'a save that does not mention pieces (the Store, an import) keeps them');
select pg_temp.save('{"name": "Plate", "pieces": null}');
select is(pg_temp.pieces(), null, 'an empty box clears them');
select throws_ok($$select pg_temp.save('{"name": "Plate", "pieces": 0}')$$, '23514', null, 'zero is refused');
select throws_ok($$select pg_temp.save('{"name": "Plate", "pieces": 1000}')$$, '23514', null, 'over 999 is refused');
select private.save_variants((select product_id from t), '[{"name": "Tray", "pieces": 12}]');
select is((select pieces from public.product_variants where product_id = (select product_id from t) and name = 'Tray'),
          12, 'a new size is saved with its pieces');
update public.product_variants set archived_at = now() where product_id = (select product_id from t) and name = 'Tray';
select pg_temp.save('{"name": "Plate", "pieces": 2}');

-- Two plates, ordered online by a guest
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations set ordering_paused_until = null, allow_guest_checkout = true where id = pg_temp.id('a0c1');
delete from private.guest_orders;
update private.order_limits set online_per_contact_per_hour = 1000;
create function pg_temp.cart(p_extra jsonb default '{}') returns jsonb language sql volatile as $$
  select jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'customer', jsonb_build_object('name', 'Ama Guest', 'email', 'g-' || gen_random_uuid() || '@test.invalid'),
    'idempotency_key', gen_random_uuid(),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', (select variant_id from t), 'quantity', 2) || p_extra));
$$;
grant execute on all functions in schema pg_temp to anon, service_role;

set local role anon;
select is((select distinct pieces from public.sellable_items where variant_id = (select variant_id from t)), 2,
          'the online menu reads the pieces');
reset role;
update public.product_variants set pieces = null where id = (select variant_id from t);
select (api.quote_cart(pg_temp.cart()) ->> 'total_cents') as uncounted \gset
select pg_temp.save('{"name": "Plate", "pieces": 2}');
select is(api.quote_cart(pg_temp.cart()) ->> 'total_cents', :'uncounted', 'pieces do not change the price');

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select api.place_guest_order(pg_temp.cart(), null) ->> 'order_ref' as ref \gset
reset role;
select o.id as order_id, g.id as group_id from public.orders o
join public.fulfillment_groups g on g.order_id = o.id where o.order_ref = :'ref' \gset
create function pg_temp.line_pieces(p_order uuid) returns integer language sql stable as $$
  select i.variant_pieces from public.order_items i
  join public.fulfillment_groups g on g.id = i.fulfillment_group_id where g.order_id = p_order;
$$;
select is(pg_temp.line_pieces(:'order_id'), 2, 'the line keeps the pieces of its size');

-- The menu changes: the order does not
select pg_temp.save('{"name": "Plate", "pieces": 5}');
select is(pg_temp.line_pieces(:'order_id'), 2, 'an order keeps its number when the menu changes');
select is(private.group_json(:'group_id', true) -> 'items' -> 0 ->> 'pieces', '2', 'the order in Admin');
select is(private.customer_order_view(:'order_id') -> 'groups' -> 0 -> 'items' -> 0 ->> 'pieces', '2',
          'the customer''s order page');
select is(private.pos_order_json(:'order_id') -> 'groups' -> 0 -> 'items' -> 0 ->> 'pieces', '2', 'the till''s orders');
select is((select private.kds_ticket(g, '{}') -> 'items' -> 0 ->> 'pieces'
           from public.fulfillment_groups g where g.id = :'group_id'), '2', 'the kitchen screen');
select is((select private.notification_view(n) -> 'groups' -> 0 -> 'items' -> 0 ->> 'pieces'
           from public.notification_outbox n where n.order_id = :'order_id' order by n.created_at limit 1), '2',
          'the order email');

-- What a client sends for pieces is never used
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create temp table t_forged (ref text);
grant insert on t_forged to service_role;
set local role service_role;
do $$
begin
  insert into t_forged select api.place_guest_order(pg_temp.cart('{"pieces": 99, "variant_pieces": 99}'), null) ->> 'order_ref';
exception when others then
  null; -- refused as an unknown key: just as good
end $$;
reset role;
select is((select count(*) from public.order_items where variant_pieces = 99), 0::bigint,
          'a number sent with the cart never reaches an order');

-- A size not counted in pieces
update public.product_variants set pieces = null where id = (select variant_id from t);
set local role service_role;
select api.place_guest_order(pg_temp.cart(), null) ->> 'order_ref' as plain \gset
reset role;
select is(pg_temp.line_pieces((select id from public.orders where order_ref = :'plain')), null,
          'a size not counted in pieces leaves the line without');

select trigger_is('public', 'order_items', 'order_items_pieces', 'private', 'set_item_pieces',
                  'the database takes the number itself');
select matches((select pg_get_triggerdef(oid) from pg_trigger where tgname = 'order_items_pieces'),
               'WHEN \(\(NOT private\.sync_applying\(\)\)\)', 'and leaves a line that arrives by sync as it was placed');

select * from finish();
rollback;
