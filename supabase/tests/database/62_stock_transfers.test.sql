-- Transfers (0128, ADR-119): stock moves between the Kitchen and the Store at once, is added where
-- the item is counted, keeps its cost from the last price paid, and is undone whole.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(44);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_role text, p_division text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't62-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't62-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division), pg_temp.id('1')
  from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.as_staff(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_staff('kmgr', 'division_manager', 'kitchen');
select pg_temp.add_staff('smgr', 'division_manager', 'store');
select pg_temp.add_staff('both', 'division_manager', 'store');
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, pg_temp.id('d1'), pg_temp.id('1') from t_users u, public.roles r where u.name = 'both' and r.key = 'division_manager';
select pg_temp.add_staff('taker', 'cashier', 'store');
insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, location_id, reason)
select u.staff_id, k, pg_temp.id('d2'), pg_temp.id('1'), 'Takes in deliveries'
from t_users u, unnest(array['admin.access', 'inventory.view', 'inventory.receive']) k where u.name = 'taker';
select pg_temp.add_staff('count', 'cashier', 'store');
insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, location_id, reason)
select u.staff_id, k, pg_temp.id('d2'), pg_temp.id('1'), 'Counts stock'
from t_users u, unnest(array['admin.access', 'inventory.view', 'inventory.adjust']) k where u.name = 'count';

-- Bottled water (c0021) is sold by both, and here both count it; goat meat (c0031) only the Store.
update public.division_offerings set inventory_mode = 'tracked' where id = pg_temp.id('d0002');
create function pg_temp.set_level(p_place text, p_variant text, p_n numeric) returns void language sql as $$
  insert into public.inventory_levels (inventory_location_id, variant_id, on_hand)
  values (pg_temp.id(p_place), pg_temp.id(p_variant), p_n)
  on conflict (inventory_location_id, variant_id) do update set on_hand = excluded.on_hand;
$$;
select pg_temp.set_level('1c1', 'c0021', 10), pg_temp.set_level('1c2', 'c0021', 48), pg_temp.set_level('1c2', 'c0031', 20.5);
create function pg_temp.level(p_place text, p_variant text) returns numeric language sql security definer as $$
  select on_hand from public.inventory_levels
  where inventory_location_id = pg_temp.id(p_place) and variant_id = pg_temp.id(p_variant);
$$;

-- 12 water and 2.5 lb of goat, from the Store to the Kitchen.
create function pg_temp.move(p_id text, p jsonb default '{}') returns jsonb language sql as $$
  select api.transfer_stock(jsonb_build_object('id', pg_temp.id(p_id), 'from_outlet_id', pg_temp.id('a0c2'),
    'to_outlet_id', pg_temp.id('a0c1'), 'items', jsonb_build_array(
      jsonb_build_object('variant_id', pg_temp.id('c0031'), 'quantity', 2.5),
      jsonb_build_object('variant_id', pg_temp.id('c0021'), 'quantity', 12))) || p);
$$;
create function pg_temp.one(p_variant text, p_n numeric) returns jsonb language sql as $$
  select jsonb_build_object('items', jsonb_build_array(jsonb_build_object('variant_id', pg_temp.id(p_variant), 'quantity', p_n)));
$$;
create function pg_temp.row(p_id text) returns jsonb language sql as $$
  select r from jsonb_array_elements(api.stock_transfers('{}') -> 'rows') r where r ->> 'id' = pg_temp.id(p_id)::text;
$$;

-- ── Who may ───────────────────────────────────────────────────────────────────────────────
select ok(not has_table_privilege('authenticated', 'public.stock_transfers', 'select')
          and not has_table_privilege('authenticated', 'public.stock_transfer_lines', 'select'), 'nobody reads the tables');
grant execute on all functions in schema pg_temp to anon, authenticated;
grant select on t_users to anon, authenticated;
set local role authenticated;
select pg_temp.as_staff('taker');
select throws_like($$ select pg_temp.move('6211') $$, 'MAKOLA_FORBIDDEN%', 'whoever only receives does not transfer');
select pg_temp.as_staff('kmgr');
select throws_like($$ select pg_temp.move('6211') $$, 'MAKOLA_FORBIDDEN%', 'nor the Kitchen''s manager from the Store''s shelf');
select is(api.stock_transfers('{}') -> 'from', jsonb_build_array(jsonb_build_object('outlet_id', pg_temp.id('a0c1'), 'division', 'kitchen',
          'to', jsonb_build_array(jsonb_build_object('outlet_id', pg_temp.id('a0c2'), 'division', 'store')))), 'they move from the Kitchen');
select pg_temp.as_staff('both');
select is(jsonb_array_length(api.stock_transfers('{}') -> 'from'), 2, 'whoever manages both moves either way');

-- ── What is refused ───────────────────────────────────────────────────────────────────────
select pg_temp.as_staff('smgr');
select throws_like($$ select pg_temp.move('6211', '{"items":[]}') $$, '%items: add what moves%', 'it moves something');
select throws_like($$ select pg_temp.move('6211', pg_temp.one('c0021', 0)) $$, '%more than 0%', 'and some of it');
select throws_like($$ select pg_temp.move('6211', pg_temp.one('c0021', -3)) $$, '%more than 0%', 'not backwards');
select throws_like($$ select pg_temp.move('6211', pg_temp.one('c0021', 1.5)) $$, 'MAKOLA_INVALID_INPUT%', 'whole bottles');
select throws_like($$ select pg_temp.move('6211', pg_temp.one('c0021', 49)) $$, '%items: only 48 of Bottled Water on hand%', 'no more than there is');
select throws_like($$ select pg_temp.move('6211', jsonb_build_object('items', (pg_temp.one('c0021', 1) -> 'items') || (pg_temp.one('c0021', 2) -> 'items'))) $$,
                   '%listed twice%', 'each item once');
select throws_like($$ select pg_temp.move('6211', pg_temp.one('c0151', 1)) $$, 'MAKOLA_INVALID_INPUT%', 'nothing the Store does not count');
select throws_like($$ select pg_temp.move('6211', jsonb_build_object('to_outlet_id', pg_temp.id('a0c2'))) $$, '%choose where it goes%', 'not to itself');
select throws_like($$ select pg_temp.move('6211', '{"price":1}') $$, 'MAKOLA_INVALID_INPUT%', 'unknown fields are refused');
select is(pg_temp.level('1c2', 'c0021') || '/' || pg_temp.level('1c2', 'c0031'), '48.000/20.500', 'a refused one moves nothing');

-- ── One transfer ──────────────────────────────────────────────────────────────────────────
select lives_ok($$ select pg_temp.move('6211', '{"note":"Friday stew"}') $$, 'the Store''s manager moves stock to the Kitchen');
select is(pg_temp.level('1c2', 'c0021'), 36.000, 'it leaves the Store');
select is(pg_temp.level('1c1', 'c0021'), 22.000, 'and is added where the Kitchen counts it');
select is(pg_temp.level('1c2', 'c0031'), 18.000, 'what is sold by weight leaves by weight');
select is(pg_temp.level('1c1', 'c0031'), null, 'and is not added where it is not counted');
select lives_ok($$ select pg_temp.move('6211', '{"note":"Friday stew"}') $$, 'saved twice');
select is(pg_temp.level('1c2', 'c0021'), 36.000, 'it moved once');
select is((select jsonb_agg(l -> 'added') from jsonb_array_elements(api.stock_transfer(pg_temp.id('6211')) -> 'lines') l),
          '[false, true]'::jsonb, 'its lines say which were added there, in the order written');
select is(api.stock_transfer(pg_temp.id('6211')) #>> '{lines,1,quantity}', '12.000', 'with how many');
select is(pg_temp.row('6211') - array['id', 'at', 'first', 'total_cents'],
          '{"from":"store","to":"kitchen","items":2,"who":"Smgr","undone":false}'::jsonb, 'the list says what moved and who moved it');
select is(pg_temp.row('6211') #>> '{first,name}', 'Goat Meat', 'by its first item');
select is(jsonb_array_length(api.stock_transfers('{"q":"goat"}') -> 'rows') > 0
          and pg_temp.id('6211')::text in (select r ->> 'id' from jsonb_array_elements(api.stock_transfers('{"q":"bottled"}') -> 'rows') r),
          true, 'and is found by any item');
select is(api.stock_transfers('{"q":"goat","from":"kitchen"}') ->> 'total', '0', 'none left the Kitchen');

-- ── The history ───────────────────────────────────────────────────────────────────────────
select is((select r ->> 'reason' || ' ' || (r ->> 'quantity') || ' ' || (r ->> 'note')
           from jsonb_array_elements(api.stock_activity(jsonb_build_object('outlet_id', pg_temp.id('a0c2'), 'kind', 'transfer',
                  'variant_id', pg_temp.id('c0021'))) -> 'rows') r limit 1),
          'transfer_out -12.000 To the Kitchen: Friday stew', 'the Store''s history says where it went');
select is(jsonb_array_length(api.stock_activity(jsonb_build_object('outlet_id', pg_temp.id('a0c2'), 'kind', 'adjustment',
                  'variant_id', pg_temp.id('c0031'))) -> 'rows'), 0, 'it is not waste');

-- ── Its cost ──────────────────────────────────────────────────────────────────────────────
select is(pg_temp.row('6211') -> 'total_cents', 'null'::jsonb, 'without a price paid there is no cost');
reset role;
insert into public.inventory_movements (inventory_location_id, variant_id, quantity, reason, unit_cost_cents, actor_kind, created_at)
values (pg_temp.id('1c2'), pg_temp.id('c0021'), 1, 'receipt', 40, 'system', now() - interval '2 days'),
       (pg_temp.id('1c2'), pg_temp.id('c0021'), 1, 'receipt', 50, 'system', now() - interval '1 day'),
       (pg_temp.id('1c2'), pg_temp.id('c0021'), 1, 'receipt', 99, 'system', now() + interval '1 day'),
       (pg_temp.id('1c2'), pg_temp.id('c0031'), 1, 'receipt', 799, 'system', now() - interval '1 day');
set local role authenticated;
select is(pg_temp.row('6211') ->> 'total_cents', '2598', 'the last price paid before it, times how many');
select pg_temp.as_staff('count');
select is(pg_temp.row('6211') -> 'total_cents', 'null'::jsonb, 'costs are for those who order or pay');
select is(api.stock_transfer(pg_temp.id('6211')) #> '{lines,0,unit_cost_cents}', 'null'::jsonb, 'on each line too');
select pg_temp.as_staff('kmgr');
select is(pg_temp.row('6211') ->> 'who', 'Smgr', 'the Kitchen''s manager sees what came');
select is(pg_temp.row('6211') -> 'total_cents', 'null'::jsonb, 'without the Store''s costs');
select is(api.stock_transfer(pg_temp.id('6211')) ->> 'can_undo', 'false', 'and cannot undo it');

-- ── Undoing ───────────────────────────────────────────────────────────────────────────────
select throws_like($$ select api.undo_transfer(jsonb_build_object('id', pg_temp.id('6211'))) $$, 'MAKOLA_FORBIDDEN%', 'nor by asking');
select pg_temp.as_staff('smgr');
select throws_like($$ select api.undo_transfer(jsonb_build_object('id', pg_temp.id('6299'))) $$, 'MAKOLA_NOT_FOUND%', 'one that is there');
select lives_ok($$ select api.undo_transfer(jsonb_build_object('id', pg_temp.id('6211'))) $$, 'whoever may write it may undo it');
select lives_ok($$ select api.undo_transfer(jsonb_build_object('id', pg_temp.id('6211'))) $$, 'pressed twice');
select is(pg_temp.level('1c2', 'c0021') || '/' || pg_temp.level('1c1', 'c0021') || '/' || pg_temp.level('1c2', 'c0031'),
          '48.000/10.000/20.500', 'everything is back, once');
select is(pg_temp.row('6211') ->> 'undone', 'true', 'and it stays in the list, undone');

reset role;
select is((select count(*)::int from public.audit_logs where action in ('inventory.transferred', 'inventory.transfer_undone')
           and entity_id::text = pg_temp.id('6211')::text), 2, 'both are in the audit log');
select * from finish();
rollback;
