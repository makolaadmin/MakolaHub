-- Sales tax in Admin (0060): only the admin (platform-wide platform.manage, two-step
-- verification) sees and changes rates. A new rate ends the current row and starts a new
-- one (history is kept, and pricing uses the new rate at once); "confirmed" and the note
-- change in place; a category without a rate is listed; every change is audited.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(43);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text, p_staff boolean default true) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't32-' || p_name || '@test.invalid',
          case when p_staff then '{"account_type":"staff"}'::jsonb else '{}'::jsonb end, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  if p_staff then
    insert into public.staff_members (auth_user_id, username, display_name, status)
    values (v_auth, 't32-' || p_name, initcap(p_name), 'active') returning id into v_staff;
    with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
               returning id)
    insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  end if;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.assign(p_name text, p_role text, p_division text) returns void language sql as $$
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id)
  select u.staff_id, r.id, (select d.id from public.divisions d where d.code = p_division)
  from t_users u, public.roles r where u.name = p_name and r.key = p_role;
$$;
create function pg_temp.as_user(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', p_aal,
           'app_metadata', case when u.staff_id is null then '{}'::jsonb
                                else '{"account_type":"staff"}'::jsonb end)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.headers', '{}', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;
create function pg_temp.cat(p_code text) returns uuid language sql security definer as $$
  select id from public.tax_categories where code = p_code;
$$;
-- The rows of one category at the location, oldest first.
create function pg_temp.rates(p_code text) returns setof public.tax_rates language sql security definer as $$
  select tr.* from public.tax_rates tr
  where tr.location_id = pg_temp.id('1') and tr.tax_category_id = pg_temp.cat(p_code)
  order by lower(tr.effective);
$$;
create function pg_temp.audits(p_action text) returns integer language sql security definer as $$
  select count(*)::int from public.audit_logs where action = p_action and occurred_at >= now();
$$;
create function pg_temp.last_audit(p_action text) returns public.audit_logs language sql security definer as $$
  select a.* from public.audit_logs a where a.action = p_action and a.occurred_at >= now() order by a.id desc limit 1;
$$;
-- What the admin's list says about one category.
create function pg_temp.listed(p_code text) returns jsonb language sql as $$
  select c from jsonb_array_elements(api.tax_rates_admin() -> 'categories') c where c ->> 'code' = p_code;
$$;
-- One bottled water (prepared food) as a guest prices it at the Kitchen.
create function pg_temp.quote() returns jsonb language sql as $$
  select api.quote_cart(jsonb_build_object(
    'channel', 'online', 'origin_app', 'kitchen', 'location_id', pg_temp.id('1'),
    'groups', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'method', 'pickup')),
    'lines', jsonb_build_array(jsonb_build_object('division_id', pg_temp.id('d1'), 'offering_id', pg_temp.id('d0002'),
                                                  'variant_id', pg_temp.id('c0021'), 'quantity', 1))));
$$;

-- Known rates, whatever the local database holds: prepared food 8.25% and general
-- merchandise 8.25% until a scheduled 9% in a year, both unconfirmed; a category with none.
delete from public.tax_rates
where location_id = pg_temp.id('1')
  and tax_category_id in (pg_temp.cat('prepared_food'), pg_temp.cat('general_merchandise'));
insert into public.tax_rates (location_id, tax_category_id, rate_bps, effective, is_confirmed, note) values
  (pg_temp.id('1'), pg_temp.cat('prepared_food'), 825, tstzrange('2026-01-01 00:00+00', null, '[)'), false, 'Placeholder'),
  (pg_temp.id('1'), pg_temp.cat('general_merchandise'), 825,
   tstzrange('2026-01-01 00:00+00', date_trunc('day', now()) + interval '365 days', '[)'), false, null),
  (pg_temp.id('1'), pg_temp.cat('general_merchandise'), 900,
   tstzrange(date_trunc('day', now()) + interval '365 days', null, '[)'), false, 'Scheduled');
insert into public.tax_categories (code, name) values ('t32_no_rate', 'T32 no rate yet');

-- The Kitchen takes online orders around the clock for the quote.
delete from public.division_location_special_hours where division_location_id = pg_temp.id('a0c1');
delete from public.division_location_hours where division_location_id = pg_temp.id('a0c1');
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select pg_temp.id('a0c1'), d, '00:00', '24:00' from generate_series(0, 6) d;
update public.division_locations
set online_ordering_enabled = true, pickup_enabled = true, allow_guest_checkout = true, ordering_paused_until = null
where id = pg_temp.id('a0c1');
delete from public.outlet_availability where division_location_id = pg_temp.id('a0c1');
update public.division_offerings set tax_category_id = pg_temp.cat('prepared_food') where id = pg_temp.id('d0002');

select pg_temp.add_user('admin');
select pg_temp.add_user('lmgr');
select pg_temp.add_user('kstaff');
select pg_temp.add_user('ama', false);
select pg_temp.assign('admin', 'platform_admin', null);
-- Manages both outlets of the location: may change the business details (0045), not tax.
select pg_temp.assign('lmgr', 'division_manager', 'kitchen');
select pg_temp.assign('lmgr', 'division_manager', 'store');
select pg_temp.assign('kstaff', 'division_staff', 'kitchen');
grant select on t_users to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Grants ──────────────────────────────────────────────────────────────────
select ok(not has_function_privilege('anon', 'api.tax_rates_admin()', 'EXECUTE')
          and not has_function_privilege('anon', 'api.set_tax_rate(uuid, integer, boolean, text)', 'EXECUTE'),
          'anonymous visitors hold no grant on the tax functions');
select ok(has_function_privilege('authenticated', 'api.tax_rates_admin()', 'EXECUTE')
          and has_function_privilege('authenticated', 'api.set_tax_rate(uuid, integer, boolean, text)', 'EXECUTE'),
          'signed-in sessions may call them (the functions check who)');
select ok(not has_function_privilege('authenticated', 'private.require_tax_admin()', 'EXECUTE')
          and not has_function_privilege('authenticated', 'private.tax_location_id()', 'EXECUTE'),
          'the private helpers are closed');

-- ── Who may call ────────────────────────────────────────────────────────────
select pg_temp.as_anon();
set local role anon;
select throws_ok($$ select api.tax_rates_admin() $$, '42501', null, 'a visitor cannot list the rates in Admin');
select throws_ok(format($$ select api.set_tax_rate(%L, 0, true, null) $$, pg_temp.cat('prepared_food')), '42501', null,
                 '... nor change one');
reset role;
select pg_temp.as_user('ama');
set local role authenticated;
select throws_like($$ select api.tax_rates_admin() $$, '%MAKOLA_FORBIDDEN%', 'a customer cannot list them');
select throws_like(format($$ select api.set_tax_rate(%L, 0, true, null) $$, pg_temp.cat('prepared_food')),
                   '%MAKOLA_FORBIDDEN%', '... nor change one');
reset role;
select pg_temp.as_user('kstaff');
set local role authenticated;
select throws_like(format($$ select api.set_tax_rate(%L, 0, true, null) $$, pg_temp.cat('prepared_food')),
                   '%MAKOLA_FORBIDDEN%', 'Kitchen staff cannot change a rate');
reset role;
select pg_temp.as_user('lmgr', 'aal2');
set local role authenticated;
select throws_like($$ select api.tax_rates_admin() $$, '%MAKOLA_FORBIDDEN%',
                   'a manager of every outlet does not see the tax section');
select throws_like(format($$ select api.set_tax_rate(%L, 0, true, null) $$, pg_temp.cat('prepared_food')),
                   '%MAKOLA_FORBIDDEN%', '... and cannot change a rate, even with two-step verification');
reset role;
select pg_temp.as_user('admin', 'aal1');
set local role authenticated;
select throws_like(format($$ select api.set_tax_rate(%L, 0, true, null) $$, pg_temp.cat('prepared_food')),
                   '%MAKOLA_FORBIDDEN%', 'the admin cannot change a rate without two-step verification');
reset role;
select is((select count(*)::int from pg_temp.rates('prepared_food')), 1, 'nothing was written by the refused calls');

-- ── The admin's list ────────────────────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select is(api.tax_rates_admin() ->> 'timezone', 'America/Chicago', 'the list names the location''s time zone');
select is((pg_temp.listed('prepared_food') ->> 'rate_bps')::int, 825, 'prepared food is at 8.25%');
select is((pg_temp.listed('prepared_food') ->> 'is_confirmed')::boolean, false, '... not confirmed yet');
select is((pg_temp.listed('prepared_food') ->> 'since')::timestamptz, '2026-01-01 00:00+00'::timestamptz,
          '... since the start of its row');
select ok(pg_temp.listed('t32_no_rate') is not null and pg_temp.listed('t32_no_rate') -> 'rate_bps' = 'null'::jsonb,
          'a category without a rate is listed, with no rate');
select is((pg_temp.listed('general_merchandise') ->> 'rate_bps')::int, 825,
          'a rate scheduled for later is not the rate in effect');

-- ── Confirming changes the row in place ─────────────────────────────────────
select lives_ok(format($$ select api.set_tax_rate(%L, 825, true, '  Confirmed by the accountant  ') $$,
                       pg_temp.cat('prepared_food')), 'the admin confirms the rate');
reset role;
select is((select count(*)::int from pg_temp.rates('prepared_food')), 1, 'confirming adds no row');
select ok((select r.is_confirmed and r.note = 'Confirmed by the accountant' and r.rate_bps = 825
                  and lower(r.effective) = '2026-01-01 00:00+00' and upper(r.effective) is null
           from pg_temp.rates('prepared_food') r), 'the row is marked confirmed, with the trimmed note, and nothing else moved');
select is(pg_temp.audits('tax.rate_confirmed'), 1, 'the confirmation is audited');
select ok((select (a.before ->> 'is_confirmed')::boolean = false and (a.after ->> 'is_confirmed')::boolean
                  and a.after ->> 'tax_category' = 'prepared_food' and a.actor_kind = 'staff'
           from pg_temp.last_audit('tax.rate_confirmed') a), '... with the old and new values and the admin as actor');
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.set_tax_rate(%L, 825, true, 'Confirmed by the accountant') $$,
                       pg_temp.cat('prepared_food')), 'saving the same values again is accepted');
reset role;
select is(pg_temp.audits('tax.rate_confirmed') + pg_temp.audits('tax.rate_changed'), 1, '... and writes nothing');

-- ── A new rate keeps the history ────────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.set_tax_rate(%L, 1000, false, null) $$, pg_temp.cat('prepared_food')),
                'the admin changes the rate to 10%');
select is((pg_temp.listed('prepared_food') ->> 'rate_bps')::int, 1000, 'the list shows the new rate');
select is((pg_temp.listed('prepared_food') ->> 'is_confirmed')::boolean, false, '... as not confirmed');
reset role;
select is((select count(*)::int from pg_temp.rates('prepared_food')), 2, 'the old rate stays on record');
select ok((select r.rate_bps = 825 and r.is_confirmed and upper(r.effective) = now()
           from pg_temp.rates('prepared_food') r limit 1), 'the old row ends now, otherwise untouched');
select ok((select r.rate_bps = 1000 and lower(r.effective) = now() and upper(r.effective) is null and r.note is null
           from pg_temp.rates('prepared_food') r offset 1), 'the new row starts now');
select is(pg_temp.audits('tax.rate_changed'), 1, 'the change is audited');
select ok((select (a.before ->> 'rate_bps')::int = 825 and (a.after ->> 'rate_bps')::int = 1000
                  and a.entity_type = 'tax_rate' and a.location_id = pg_temp.id('1')
           from pg_temp.last_audit('tax.rate_changed') a), '... with the old and the new rate');
select pg_temp.as_anon();
set local role anon;
select is((pg_temp.quote() ->> 'tax_cents')::int,
          round((pg_temp.quote() ->> 'subtotal_cents')::numeric * 0.10)::int,
          'the next order is priced with the new rate');
reset role;

-- ── A category gets its first rate; a scheduled rate is left alone ──────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select lives_ok(format($$ select api.set_tax_rate(%L, 0, true, 'Never taxed') $$, pg_temp.cat('t32_no_rate')),
                'a category without a rate gets one');
select is((pg_temp.listed('t32_no_rate') ->> 'rate_bps')::int, 0, '... and the list shows it');
select lives_ok(format($$ select api.set_tax_rate(%L, 850, false, null) $$, pg_temp.cat('general_merchandise')),
                'changing a rate that has a scheduled successor is accepted');
reset role;
select ok((select count(*) = 3 and bool_or(r.rate_bps = 850 and lower(r.effective) = now()
                                           and upper(r.effective) = date_trunc('day', now()) + interval '365 days')
                  and bool_or(r.rate_bps = 900 and r.note = 'Scheduled')
           from pg_temp.rates('general_merchandise') r),
          'the new rate runs until the scheduled one, which is kept');

-- ── Validation ──────────────────────────────────────────────────────────────
select pg_temp.as_user('admin', 'aal2');
set local role authenticated;
select throws_like(format($$ select api.set_tax_rate(%L, -1, true, null) $$, pg_temp.cat('prepared_food')),
                   '%MAKOLA_INVALID_INPUT: enter a rate from 0% to 100%', 'a rate below 0% is refused');
select throws_like(format($$ select api.set_tax_rate(%L, 10001, true, null) $$, pg_temp.cat('prepared_food')),
                   '%MAKOLA_INVALID_INPUT%', 'a rate above 100% is refused');
select throws_like(format($$ select api.set_tax_rate(%L, null, null, null) $$, pg_temp.cat('prepared_food')),
                   '%MAKOLA_INVALID_INPUT%', 'a missing rate is refused');
select throws_like(format($$ select api.set_tax_rate(%L, 825, true, %L) $$, pg_temp.cat('prepared_food'), repeat('x', 301)),
                   '%MAKOLA_INVALID_INPUT: keep the note to 300 characters%', 'a note over 300 characters is refused');
select throws_like(format($$ select api.set_tax_rate(%L, 825, true, null) $$, gen_random_uuid()),
                   '%MAKOLA_NOT_FOUND%', 'an unknown category is refused');
reset role;

select * from finish();
rollback;
