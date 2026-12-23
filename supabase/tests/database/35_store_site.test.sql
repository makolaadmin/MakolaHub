-- The Store site's catalogue (0068; roadmap M5.2; ADR-084): how many are left shows only
-- when a tracked item runs low, and never more than that.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create temp table t_item on commit drop as
select o.id as offering_id, v.id as variant_id, ol.inventory_location_id
from public.division_offerings o
join public.divisions d on d.id = o.division_id and d.code = 'store'
join public.products p on p.id = o.product_id and p.name = 'Evasda Tom Brown'
join public.product_variants v on v.product_id = p.id and v.archived_at is null
join public.offering_locations ol on ol.offering_id = o.id
limit 1;
grant select on t_item to anon;

create function pg_temp.stock(p_on_hand numeric, p_line numeric, p_mode public.inventory_mode default 'tracked')
returns void language sql as $$
  update public.division_offerings set inventory_mode = p_mode where id = (select offering_id from t_item);
  insert into public.inventory_levels (inventory_location_id, variant_id, on_hand, low_stock_at)
  select inventory_location_id, variant_id, p_on_hand, p_line from t_item
  on conflict (inventory_location_id, variant_id)
  do update set on_hand = excluded.on_hand, low_stock_at = excluded.low_stock_at;
$$;
-- What a visitor reads, with no session.
create function pg_temp.seen() returns text language sql as $$
  select coalesce(s.low_stock_left::text, '-') || ' ' || s.is_available
  from public.sellable_items s join t_item i on i.variant_id = s.variant_id and i.offering_id = s.offering_id;
$$;

grant execute on function pg_temp.seen() to anon;

select is((select count(*)::int from t_item where inventory_location_id is not null), 1, 'the demo item tracks stock');

select pg_temp.stock(24, null);
set local role anon;
select is(pg_temp.seen(), '- true', 'plenty left: no number');
reset role;
select pg_temp.stock(6, null);
set local role anon;
select is(pg_temp.seen(), '- true', 'six left without a line: no number');
reset role;
select pg_temp.stock(5, null);
set local role anon;
select is(pg_temp.seen(), '5 true', 'five left without a line: shown');
reset role;
select pg_temp.stock(9, 10);
set local role anon;
select is(pg_temp.seen(), '9 true', 'at or under the line staff set: shown');
reset role;
select pg_temp.stock(4, 3);
set local role anon;
select is(pg_temp.seen(), '- true', 'above the line staff set: no number');
reset role;
select pg_temp.stock(0, 10);
set local role anon;
select is(pg_temp.seen(), '- false', 'none left: sold out, no number');
reset role;
select pg_temp.stock(2, null, 'untracked');
set local role anon;
select is(pg_temp.seen(), '- true', 'an item that does not track stock never shows a number');
select throws_ok($$ select on_hand from public.inventory_levels $$, '42501', null, 'visitors cannot read the stock itself');
reset role;

select ok(not has_function_privilege('public', 'private.low_stock_left(public.inventory_mode, uuid, uuid)', 'execute'),
  'the helper is granted by name only');
select is((select option_value from pg_options_to_table(
             (select reloptions from pg_class where oid = 'public.sellable_items'::regclass))
           where option_name = 'security_invoker'), 'true', 'the catalogue still runs with the visitor''s own rights');

select * from finish();
rollback;
