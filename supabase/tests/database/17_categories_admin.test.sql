-- Categories in Admin (0039, ADR-068): create, rename, reorder, archive.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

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
create temp table t_kitchen as select id from public.divisions where code = 'kitchen';
grant select on t_kitchen to authenticated;

select pg_temp.as_user('t_kstaff');
set local role authenticated;
select throws_like(format($$ select api.save_category('{"division_id": "%s", "name": "Pastries"}') $$, (select id from t_kitchen)),
  'MAKOLA_FORBIDDEN:%', 'division staff cannot create categories');
reset role;

select pg_temp.as_user('t_kmgr');
set local role authenticated;
insert into t_ids select 'c', api.save_category(jsonb_build_object('division_id', (select id from t_kitchen),
  'name', ' Small Chops & Pastries ', 'icon', 'croissant'));
select is((select slug || '/' || name from public.categories where id = (select id from t_ids where k = 'c')),
  'small-chops-pastries/Small Chops & Pastries', 'a new category gets a slug from its name');
select is((select sort_order from public.categories where id = (select id from t_ids where k = 'c')),
  (select max(sort_order) from public.categories where division_id = (select id from t_kitchen)),
  'and goes last on the menu');
select throws_like(format($$ select api.save_category('{"division_id": "%s", "name": "small chops & pastries"}') $$, (select id from t_kitchen)),
  'MAKOLA_INVALID_INPUT: there is already a category with that name', 'names are unique in a division');
select lives_ok(format($$ select api.save_category('{"id": "%s", "name": "Pastries", "icon": "croissant", "is_visible": false}') $$,
  (select id from t_ids where k = 'c')), 'the manager renames and hides it');
select is((select slug || '/' || name || '/' || is_visible from public.categories where id = (select id from t_ids where k = 'c')),
  'small-chops-pastries/Pastries/false', 'renaming keeps the slug, so links keep working');
select throws_like(format($$ select api.save_category('{"id": "%s", "name": "Pastries", "icon": "Bad Icon!"}') $$,
  (select id from t_ids where k = 'c')), 'MAKOLA_INVALID_INPUT: unknown icon', 'icons are names, nothing else');
select lives_ok(format($$ select api.reorder_categories('%s', array['%s']::uuid[]) $$, (select id from t_kitchen),
  (select id from t_ids where k = 'c')), 'the manager moves it to the top');
reset role;
select is((select sort_order from public.categories where id = (select id from t_ids where k = 'c')), 0, 'and it is first');

insert into public.category_assignments (category_id, offering_id)
select (select id from t_ids where k = 'c'), o.id from public.division_offerings o
where o.division_id = (select id from t_kitchen) limit 1;
select pg_temp.as_user('t_kmgr', 'aal2');
set local role authenticated;
select api.archive_category((select id from t_ids where k = 'c'));
reset role;
select is((select count(*)::int from public.category_assignments where category_id = (select id from t_ids where k = 'c')), 0,
  'archiving takes it off its products');

select * from finish();
rollback;
