-- The landing page set in Admin (0164, ADR-149): who may save it, what each part accepts, that a
-- save never overwrites someone else's, and that its pictures come and go with it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;
create temp table t_users (name text primary key, auth_id uuid not null, session_id uuid not null);
create function pg_temp.add_staff(p_name text, p_role text, p_division text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't87-' || p_name || '@test.invalid', '{"account_type":"staff"}', now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't87-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
  select v_staff, r.id, (select d.id from public.divisions d where d.code = p_division),
         case when p_division is not null then pg_temp.id('1') end
  from public.roles r where r.key = p_role;
  insert into t_users values (p_name, v_auth, v_session);
end $$;
create function pg_temp.as_staff(p_name text) returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = p_name;
$$;
select pg_temp.add_staff('kmgr', 'division_manager', 'kitchen');
select pg_temp.add_staff('boss', 'platform_admin', null);
-- What the database holds may already have been saved by hand: start from nothing.
delete from public.landing_sections;
-- A category of its own: the menu's may be archived.
insert into public.categories (division_id, slug, name)
select id, 'pgtap-shown', 'pgTAP shown' from public.divisions where code = 'kitchen';

create function pg_temp.pic(n text) returns text language sql immutable as $$
  select 'landing/' || pg_temp.id(n)::text || '.webp';
$$;
create function pg_temp.remove(p text) returns integer language plpgsql as $$
declare v integer;
begin
  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects where bucket_id = 'product-images' and name = p;
  get diagnostics v = row_count;
  return v;
end $$;
create function pg_temp.save(p_key text, p jsonb, v integer default 0) returns jsonb language sql as $$
  select api.save_landing_section(p_key, p, v);
$$;
create function pg_temp.hero(p jsonb default '{}') returns jsonb language sql immutable as $$
  select '{"background": "video", "photos": [], "transition": "fade", "seconds": 6, "label": "Hi", "title": "Fresh food", "accent": null, "line": null, "buttons": []}'::jsonb || p;
$$;
create function pg_temp.cards(variadic c text[]) returns jsonb language sql immutable as $$
  select jsonb_build_object('title', 'Shop', 'items', (select jsonb_agg(jsonb_build_object('category', x)) from unnest(c) x));
$$;
grant select on t_users to authenticated;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- ── Who ───────────────────────────────────────────────────────────────────────────────────
set local role anon;
select is(api.landing_page() -> 'sections', '{}'::jsonb, 'a visitor reads the page; nothing is saved yet');
select ok(api.landing_page() -> 'categories' ? 'kitchen/pgtap-shown', 'and which categories are on show');
select throws_ok($$ select api.save_landing_section('hero', '{}', 0) $$, '42501', null, 'a visitor saves nothing');
select throws_ok($$ select * from public.landing_sections $$, '42501', null, 'nor reads the table itself');
reset role;
set local role authenticated;
select pg_temp.as_staff('kmgr');
select throws_like($$ select pg_temp.save('hero', pg_temp.hero()) $$, 'MAKOLA_FORBIDDEN%', 'a manager neither');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('product-images', pg_temp.pic('871')) $$,
                 '42501', null, 'nor uploads its pictures');
select pg_temp.as_staff('boss');
select set_config('request.jwt.claims', (current_setting('request.jwt.claims')::jsonb || '{"aal": "aal1"}')::text, true);
select throws_like($$ select pg_temp.save('hero', pg_temp.hero()) $$, 'MAKOLA_FORBIDDEN%', 'the admin needs two-step sign-in');
select pg_temp.as_staff('boss');

-- ── Saving ────────────────────────────────────────────────────────────────────────────────
select is(pg_temp.save('hero', pg_temp.hero('{"title": "  Fresh food  "}')), '{"version": 1, "removed": []}'::jsonb, 'the admin saves a part');
select is(api.landing_page() #> '{sections,hero}',
          jsonb_build_object('version', 1, 'content', pg_temp.hero()), 'as it is kept: trimmed, every field there');
select is(pg_temp.save('hero', pg_temp.hero(), 1) ->> 'version', '1', 'saving the same again changes nothing');
select throws_like($$ select pg_temp.save('hero', pg_temp.hero('{"title": "Mine"}'), 0) $$, 'MAKOLA_STALE%', 'an older version is refused');
select throws_like($$ select pg_temp.save('hero', pg_temp.hero('{"title": "Mine"}'), null) $$, 'MAKOLA_STALE%', 'and so is none');
select is(pg_temp.save('hero', pg_temp.hero('{"title": "New"}'), 1) ->> 'version', '2', 'the current one is saved over');

-- ── What each part accepts ────────────────────────────────────────────────────────────────
select throws_like($$ select pg_temp.save('nope', '{}') $$, 'MAKOLA_INVALID_INPUT%', 'no such part');
select throws_like($$ select pg_temp.save('hero', pg_temp.hero('{"color": "red"}'), 2) $$, 'MAKOLA_INVALID_INPUT%', 'no unknown field');
select throws_like($$ select pg_temp.save('hero', pg_temp.hero('{"title": " "}'), 2) $$, '%enter the heading', 'the heading is needed');
select throws_like($$ select pg_temp.save('hero', pg_temp.hero(jsonb_build_object('title', repeat('x', 61))), 2) $$, '%longer than 60%', 'and has a length');
select throws_like(format('select pg_temp.save(%L, pg_temp.hero(%L), 2)', 'hero', jsonb_build_object('buttons', jsonb_build_array(jsonb_build_object('label', 'Go', 'to', x)))),
                   'MAKOLA_INVALID_INPUT%', 'a link cannot be ' || x)
from unnest(array['javascript:alert(1)', 'http://example.com', 'https://nodot', '/admin', 'category:kitchen/../x', 'page:pos']) x;
select is(jsonb_array_length(pg_temp.save('header', '{"tagline": null, "links": [{"label": "A", "to": "page:store"},
  {"label": "B", "to": "section:visit"}, {"label": "C", "to": "category:kitchen/beef"}, {"label": "D", "to": "https://example.com/x?y=1"}]}') -> 'removed'), 0,
  'a page, a part, a category and a web address are links');
select throws_like($$ select pg_temp.save('header', '{"links": [{"to": "page:store"}]}', 1) $$, '%its words', 'a link has words');
select throws_like($$ select pg_temp.save('categories', pg_temp.cards('kitchen/nope')) $$, '%choose a category%', 'a card names a category we have');
select throws_like($$ select pg_temp.save('categories', pg_temp.cards('kitchen/beef', 'kitchen/beef')) $$, '%once', 'and only once');
select throws_like($$ select pg_temp.save('categories', '{"title": "Shop", "items": []}') $$, '%1 to 12%', 'at least one');
select is(pg_temp.save('categories', pg_temp.cards('kitchen/beef', 'store/snacks')) ->> 'version', '1', 'cards from both sides');
select throws_like($$ select pg_temp.save('layout', '{"order": ["banner", "banner", "favorites"], "off": []}') $$, 'MAKOLA_INVALID_INPUT%', 'the order names each part once');
select throws_like($$ select pg_temp.save('layout', '{"order": ["banner", "categories", "favorites"], "off": ["hero"]}') $$, 'MAKOLA_INVALID_INPUT%', 'the top cannot be switched off');
select is(pg_temp.save('layout', '{"order": ["banner", "categories", "favorites"], "off": ["favorites"]}') ->> 'version', '1', 'an order, with one part off');

-- ── Pictures ──────────────────────────────────────────────────────────────────────────────
select throws_like($$ select pg_temp.save('hero', pg_temp.hero('{"background": "photos"}'), 2) $$, '%choose 1 to 5 photos', 'photos in place of the video need one');
select throws_like($$ select pg_temp.save('hero', pg_temp.hero('{"photos": ["media:a.jpg", "media:a.jpg"]}'), 2) $$, '%in the list once', 'each photo once');
select throws_like($$ select pg_temp.save('hero', pg_temp.hero('{"transition": "spin"}'), 2) $$, '%how the photos change', 'a transition we have');
select throws_like($$ select pg_temp.save('hero', pg_temp.hero('{"seconds": 1}'), 2) $$, '%how long each photo stays', 'and a time that can be read');
select throws_like($$ select pg_temp.save('hero', pg_temp.hero(jsonb_build_object('photos', jsonb_build_array(pg_temp.pic('871')))), 2) $$, '%upload the picture again', 'a picture must be stored');
select throws_like($$ select pg_temp.save('hero', pg_temp.hero('{"photos": ["products/x.webp"]}'), 2) $$, '%upload the picture again', 'in this page''s folder');
insert into storage.objects (bucket_id, name) values ('product-images', pg_temp.pic('871')), ('product-images', pg_temp.pic('872'));
select is(pg_temp.save('hero', pg_temp.hero(jsonb_build_object('photos', jsonb_build_array(pg_temp.pic('871')))), 2) -> 'removed', '[]'::jsonb, 'the admin adds one');
select is(pg_temp.remove(pg_temp.pic('871')), 0, 'one on the page cannot be removed');
select is(pg_temp.save('hero', pg_temp.hero(jsonb_build_object('photos', jsonb_build_array(pg_temp.pic('872')))), 3) -> 'removed',
          jsonb_build_array(pg_temp.pic('871')), 'a replaced one is named');
select is(pg_temp.remove(pg_temp.pic('871')), 1, 'and can then go');
reset role;
select is((select count(*)::integer from public.audit_logs where action like 'landing.%' and occurred_at = now()), 7, 'each change is audited');

select * from finish();
rollback;
