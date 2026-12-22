-- Options & extras (0036 to 0038, ADR-067): managing choice groups and their options.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

create temp table t_users (name text primary key, auth_id uuid not null, session_id uuid not null);

create function pg_temp.add_user(p_name text, p_type text, p_role text default null, p_division text default null)
returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_session uuid := gen_random_uuid();
  v_staff uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '@test.invalid',
          case when p_type = 'staff' then '{"account_type":"staff"}'::jsonb else '{}'::jsonb end,
          jsonb_build_object('full_name', initcap(p_name)), now(), now());
  if p_type = 'staff' then
    insert into public.staff_members (auth_user_id, username, display_name, status)
    values (v_auth, p_name, p_name, 'active') returning id into v_staff;
    insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
    select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division)
    from public.roles r where r.key = p_role;
  end if;
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  if v_staff is not null then
    with f as (insert into private.staff_session_families (staff_member_id, started_at)
               values (v_staff, now() - interval '0') returning id)
    insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  end if;
  insert into t_users values (p_name, v_auth, v_session);
end $$;

create function pg_temp.as_user(p_name text, p_aal text default 'aal1', p_type text default 'staff') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
    'app_metadata', case when p_type is null then '{}'::jsonb else jsonb_build_object('account_type', p_type) end)::text, true)
  from t_users u where u.name = p_name;
$$;

select pg_temp.add_user('t_kmgr', 'staff', 'division_manager', 'kitchen');
select pg_temp.add_user('t_kstaff', 'staff', 'division_staff', 'kitchen');
create temp table t_ids (k text primary key, id uuid);
grant all on t_ids to authenticated;

-- Staff without catalogue.edit cannot create a group.
select pg_temp.as_user('t_kstaff');
set local role authenticated;
select throws_like(format($$ select api.save_modifier_group('{"division_id": "%s", "name": "Extras", "max_select": 3,
  "options": [{"name": "Plantain"}]}') $$, (select id from public.divisions where code = 'kitchen')),
  'MAKOLA_FORBIDDEN:%', 'division staff cannot create option groups');
reset role;

-- A manager creates one with free options; a price needs catalogue.price (with MFA).
select pg_temp.as_user('t_kmgr');
set local role authenticated;
insert into t_ids select 'g', api.save_modifier_group(jsonb_build_object(
  'division_id', (select id from public.divisions where code = 'kitchen'), 'name', ' Extras ', 'max_select', 3,
  'options', jsonb_build_array(jsonb_build_object('name', 'Plantain'), jsonb_build_object('name', 'Egg'))));
select is((select name || '/' || selection || '/' || min_select || '-' || max_select from public.modifier_groups
           where id = (select id from t_ids where k = 'g')), 'Extras/multiple/0-3', 'the group is saved, trimmed, as several-choice');
select is((select string_agg(name, ',' order by sort_order) from public.modifier_options
           where group_id = (select id from t_ids where k = 'g')), 'Plantain,Egg', 'its options keep their order');
select throws_like(format($$ select api.save_modifier_group('{"id": "%s", "name": "Extras", "max_select": 3,
  "options": [{"name": "Plantain", "price_delta_cents": 150}, {"name": "Egg"}]}') $$, (select id from t_ids where k = 'g')),
  'MAKOLA_FORBIDDEN: catalogue.price%', 'an extra price needs catalogue.price (two-step verification)');
reset role;
select pg_temp.as_user('t_kmgr', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.save_modifier_group('{"id": "%s", "name": "Extras", "max_select": 2,
  "options": [{"id": "%s", "name": "Plantain", "price_delta_cents": 150}, {"name": "Avocado", "price_delta_cents": 200}]}') $$,
  (select id from t_ids where k = 'g'),
  (select id from public.modifier_options where group_id = (select id from t_ids where k = 'g') and name = 'Plantain')),
  'with two-step verification the manager sets extra prices');
select is((select string_agg(name || ':' || price_delta_cents, ',' order by sort_order) from public.modifier_options
           where group_id = (select id from t_ids where k = 'g') and archived_at is null),
          'Plantain:150,Avocado:200', 'the list replaces the options');
select isnt((select archived_at from public.modifier_options
             where group_id = (select id from t_ids where k = 'g') and name = 'Egg'), null,
            'an option left out is archived, not deleted');
select throws_like(format($$ select api.save_modifier_group('{"id": "%s", "name": "Extras", "min_select": 3, "max_select": 3,
  "options": [{"name": "Plantain"}, {"name": "Avocado"}]}') $$, (select id from t_ids where k = 'g')),
  'MAKOLA_INVALID_INPUT: the group asks for more choices%', 'a group cannot ask for more choices than it has');
select throws_like(format($$ select api.save_modifier_group('{"id": "%s", "name": "Extras", "max_select": 3,
  "options": [{"name": "Egg"}, {"name": "egg "}]}') $$, (select id from t_ids where k = 'g')),
  'MAKOLA_INVALID_INPUT: option names must differ', 'option names must differ');
reset role;

-- Staff switch one option off when it runs out.
select pg_temp.as_user('t_kstaff');
set local role authenticated;
select lives_ok(format($$ select api.set_modifier_option_available('%s', false) $$,
  (select id from public.modifier_options where group_id = (select id from t_ids where k = 'g') and name = 'Avocado')),
  'division staff switch an option off');
reset role;
select is((select is_available from public.modifier_options
           where group_id = (select id from t_ids where k = 'g') and name = 'Avocado'), false, 'and it is off');

-- Archiving takes the group off every dish.
insert into public.offering_modifier_groups (offering_id, group_id)
select o.id, (select id from t_ids where k = 'g') from public.division_offerings o
where o.division_id = (select id from public.divisions where code = 'kitchen') limit 1;
select pg_temp.as_user('t_kmgr', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.archive_modifier_group('%s') $$, (select id from t_ids where k = 'g')),
  'the manager archives the group');
reset role;
select is((select count(*)::int from public.offering_modifier_groups where group_id = (select id from t_ids where k = 'g')), 0,
  'and it leaves every dish');

select * from finish();
rollback;
