-- Staff sign-in accounts never become customers (0048). The sign-in service inserts the
-- auth user, then sets account_type: both orders are covered, and customers are not.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create function pg_temp.customers_of(p uuid) returns integer language sql as $$
  select count(*)::int from public.customers where auth_user_id = p;
$$;

-- 1. As the sign-in service does it: insert with the staff address, mark as staff after.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, email_confirmed_at, created_at, updated_at)
values ('00000000-0000-4000-8000-0000000c2401', '00000000-0000-0000-0000-000000000000', 'authenticated',
        'authenticated', '00000000-0000-4000-8000-0000000c24a1@staff-login.localtest.me',
        '{"provider":"email","providers":["email"]}', now(), now(), now());
select is(pg_temp.customers_of('00000000-0000-4000-8000-0000000c2401'), 0,
          'a staff address gets no customer row, even before it is marked as staff');
select is((select count(*)::int from public.customers where email::text like '%c24a1@staff-login.%'), 0,
          'and no row with its address');
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"account_type":"staff"}'
where id = '00000000-0000-4000-8000-0000000c2401';
select is(pg_temp.customers_of('00000000-0000-4000-8000-0000000c2401'), 0, 'still none once marked');

-- 2. Marked as staff at insert, any address.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
values ('00000000-0000-4000-8000-0000000c2402', '00000000-0000-0000-0000-000000000000', 'authenticated',
        'authenticated', 'c24-staff@test.invalid', '{"account_type":"staff"}', now(), now());
select is(pg_temp.customers_of('00000000-0000-4000-8000-0000000c2402'), 0, 'account_type staff gets none');

-- 3. A customer row made before the mark (an address outside the staff domain) is removed.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
values ('00000000-0000-4000-8000-0000000c2403', '00000000-0000-0000-0000-000000000000', 'authenticated',
        'authenticated', 'c24-later@test.invalid', '{}', now(), now());
select is(pg_temp.customers_of('00000000-0000-4000-8000-0000000c2403'), 1, 'an unmarked account is a customer');
update auth.users set raw_app_meta_data = '{"account_type":"staff"}' where id = '00000000-0000-4000-8000-0000000c2403';
select is(pg_temp.customers_of('00000000-0000-4000-8000-0000000c2403'), 0,
          'its empty customer row goes when it becomes staff');

-- 4. Customers still sign up as before.
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-4000-8000-0000000c2404', '00000000-0000-0000-0000-000000000000', 'authenticated',
        'authenticated', 'c24-customer@test.invalid', '{"provider":"email"}', '{"full_name":"Ama C24"}', now(), now());
select is((select full_name from public.customers where auth_user_id = '00000000-0000-4000-8000-0000000c2404'),
          'Ama C24', 'a customer sign-up still makes their customer row');

select * from finish();
rollback;
