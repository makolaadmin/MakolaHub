-- Adverts (0152; ADR-136): pop-ups and flyers on the main site and the Kitchen menu, who may
-- change them, one pop-up and three flyers per page, links that vanish with their dish, and
-- the pictures' storage rule.
begin;
\ir demo_data.psql
create extension if not exists pgtap with schema extensions;
select plan(29);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_role text, p_divisions text[]) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_name || '-r75@test.invalid',
          '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 'r75-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, d.id, pg_temp.id('1')
  from public.roles r, public.divisions d where r.key = p_role and d.code = any (p_divisions);
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.as_staff(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('makola.pos_terminal_id', '', true),
         set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
create function pg_temp.as_anon() returns void language sql as $$
  select set_config('request.headers', '{}', true), set_config('request.jwt.claims', '{"role":"anon"}', true);
$$;
-- An advert as the panel sends it.
create function pg_temp.ad(p_name text, p_style text, p_placement text, p_extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('name', p_name, 'style', p_style, 'placement', p_placement,
                            'alt_text', p_name || ': 20% off on Fridays',
                            'wide_path', 'adverts/' || gen_random_uuid() || '.webp', 'wide_width', 1600, 'wide_height', 900,
                            'link_kind', 'none', 'is_active', true) || p_extra;
$$;

delete from public.adverts;
select pg_temp.add_staff('kmgr', 'division_manager', array['kitchen']);
select pg_temp.add_staff('boss', 'division_manager', array['kitchen', 'store']);
select pg_temp.add_staff('kstaff', 'division_staff', array['kitchen']);
grant select on t_users to anon, authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;
create temp table t (name text primary key, id uuid);
grant all on t to authenticated;

-- ── Who may change them ─────────────────────────────────────────────────────
select pg_temp.as_staff('kmgr');
set local role authenticated;
select is((api.adverts() ->> 'can_manage_kitchen') || ' ' || (api.adverts() ->> 'can_manage_all'), 'true false',
          'a Kitchen manager manages the Kitchen menu''s adverts, not the main site''s');
insert into t select 'k1', api.save_advert(pg_temp.ad('Kitchen flyer 1', 'flyer', 'kitchen'));
select ok((select id from t where name = 'k1') is not null, 'a Kitchen manager puts a flyer on the Kitchen menu');
select throws_like($$ select api.save_advert(pg_temp.ad('Site pop-up', 'popup', 'landing')) $$,
                   '%MAKOLA_FORBIDDEN%every division%', 'but not on the main site, which is the whole business''s');
select throws_like($$ select api.save_advert(pg_temp.ad('Both', 'flyer', 'both')) $$,
                   '%MAKOLA_FORBIDDEN%', 'nor on both');
reset role;

select pg_temp.as_staff('kstaff');
set local role authenticated;
select is(jsonb_array_length(api.adverts() -> 'adverts'), 1, 'Kitchen staff see the adverts');
select throws_like($$ select api.save_advert(pg_temp.ad('Nope', 'flyer', 'kitchen')) $$, '%MAKOLA_FORBIDDEN%',
                   'and cannot change them');
select throws_like(format('select api.set_advert_active(%L, false)', (select id from t where name = 'k1')),
                   '%MAKOLA_FORBIDDEN%', 'nor switch one off');
select is(private.can_write_advert_image('adverts/' || gen_random_uuid() || '.webp'), false,
          'nor upload a picture');
reset role;

-- ── Checks ───────────────────────────────────────────────────────────────────
select pg_temp.as_staff('boss');
set local role authenticated;
select is(private.can_write_advert_image('adverts/' || gen_random_uuid() || '.webp'), true,
          'a manager uploads advert pictures');
select is(private.can_write_advert_image('banners/x.webp'), false, 'only under adverts/');
select throws_like($$ select api.save_advert(pg_temp.ad('No words', 'flyer', 'landing', '{"alt_text":null}')) $$,
                   '%MAKOLA_INVALID_INPUT: alt_text:%', 'a picture needs its words for screen readers');
select throws_like($$ select api.save_advert(pg_temp.ad('No picture', 'flyer', 'landing', '{"wide_path":null}')) $$,
                   '%MAKOLA_INVALID_INPUT: wide:%', 'and a wide picture');
select throws_like($$ select api.save_advert(pg_temp.ad('Odd path', 'flyer', 'landing',
                       '{"wide_path":"banners/00000000-0000-4000-8000-000000000001.webp"}')) $$,
                   '%MAKOLA_INVALID_INPUT: wide:%', 'stored under adverts/');
select throws_like($$ select api.save_advert(pg_temp.ad('Plain link', 'flyer', 'landing',
                       '{"link_kind":"url","link_url":"http://example.com"}')) $$,
                   '%MAKOLA_INVALID_INPUT: link:%https%', 'a web address must be https');
select throws_like($$ select api.save_advert(pg_temp.ad('Colour', 'flyer', 'landing', '{"colour":"red"}')) $$,
                   '%MAKOLA_INVALID_INPUT%', 'there are no colour or size settings');

-- ── One pop-up at a time on each page ────────────────────────────────────────
insert into t select 'p1', api.save_advert(pg_temp.ad('March pop-up', 'popup', 'both',
  jsonb_build_object('link_kind', 'dish', 'link_offering_id', pg_temp.id('d0006'))));
select throws_like($$ select api.save_advert(pg_temp.ad('Second pop-up', 'popup', 'kitchen')) $$,
                   '%MAKOLA_INVALID_INPUT%another pop-up is on for the Kitchen menu%',
                   'a second pop-up on the same page at the same time is refused');
reset role;
-- The first one ends tomorrow, so another may start the day after.
update public.adverts set ends_at = now() + interval '1 day' where id = (select id from t where name = 'p1');
select pg_temp.as_staff('boss');
set local role authenticated;
select lives_ok(format('select api.save_advert(%L)', pg_temp.ad('April pop-up', 'popup', 'landing',
                  jsonb_build_object('starts_at', now() + interval '2 days'))),
                'one that starts after it ends is fine');

-- ── Three flyers on each page ───────────────────────────────────────────────
select api.save_advert(pg_temp.ad('Kitchen flyer 2', 'flyer', 'kitchen'));
insert into t select 'k3', api.save_advert(pg_temp.ad('Kitchen flyer 3', 'flyer', 'both',
  '{"link_kind":"page","link_page":"faq"}'));
select throws_like($$ select api.save_advert(pg_temp.ad('Kitchen flyer 4', 'flyer', 'kitchen')) $$,
                   '%MAKOLA_INVALID_INPUT%Kitchen menu already has three flyers%', 'a fourth flyer on a page is refused');
insert into t select 'k4', api.save_advert(pg_temp.ad('Kitchen flyer 4', 'flyer', 'kitchen', '{"is_active":false}'));
select ok((select id from t where name = 'k4') is not null, 'it can wait switched off');
select throws_like(format('select api.set_advert_active(%L, true)', (select id from t where name = 'k4')),
                   '%three flyers%', 'and goes on only when another goes off');
reset role;

-- ── What visitors see ────────────────────────────────────────────────────────
-- Made in one transaction, they share a time: spread them out as days would.
update public.adverts set created_at = now() - (interval '1 hour' * (10 - right(name, 1)::int))
where name like 'Kitchen flyer _';
select pg_temp.as_anon();
set local role anon;
select is(api.live_adverts('landing') #>> '{popup,link,slug}',
          (select p.slug from public.division_offerings o join public.products p on p.id = o.product_id
           where o.id = pg_temp.id('d0006')),
          'the main site shows its pop-up, linked to the dish by its address');
select is(api.live_adverts('landing') #>> '{popup,link,division}', 'kitchen', 'on the Kitchen''s site');
select is((select array_agg(f ->> 'alt_text') from jsonb_array_elements(api.live_adverts('kitchen') -> 'flyers') f),
          array['Kitchen flyer 3: 20% off on Fridays', 'Kitchen flyer 2: 20% off on Fridays',
                'Kitchen flyer 1: 20% off on Fridays'],
          'the Kitchen menu shows three flyers, newest first');
select is(jsonb_array_length(api.live_adverts('landing') -> 'flyers'), 1, 'a flyer for both is on the main site too');
select is(api.live_adverts('nowhere'), '{"popup": null, "flyers": []}'::jsonb, 'an unknown page shows nothing');
select throws_like($$ select count(*) from public.adverts $$, '%permission denied%', 'the table is not read directly');
reset role;

-- A dish taken off the menu leaves the picture without a link.
update public.division_offerings set available_online = false where id = pg_temp.id('d0006');
select pg_temp.as_anon();
set local role anon;
select is(api.live_adverts('landing') #> '{popup,link}', null, 'a dish no longer for sale leaves no link');
reset role;

-- ── Off and archived ─────────────────────────────────────────────────────────
select pg_temp.as_staff('boss');
set local role authenticated;
select api.archive_advert((select id from t where name = 'p1'));
reset role;
select pg_temp.as_anon();
set local role anon;
select is(api.live_adverts('landing') -> 'popup', 'null'::jsonb, 'an archived pop-up leaves the page');
reset role;
select is((select count(*)::int from public.audit_logs where entity_type = 'advert' and occurred_at = now()), 7,
          'every change is audited');

select * from finish();
rollback;
