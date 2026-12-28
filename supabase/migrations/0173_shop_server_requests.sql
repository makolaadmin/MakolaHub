-- What was left between a shop server and the online system (ADR-157, on ADR-045 and ADR-133).
--
-- 1. Requests: each side may ask the other to change a row that other side owns. The shop asks
--    for a pause of its online orders; the online Admin (or a customer cancelling) asks for a
--    change to an order the shop holds. The owner carries it out and answers.
-- 2. After 72 hours without contact, a shop server stops the actions that need two-step
--    sign-in: someone let go since then must not keep them.
-- 3. The cloud flags sales at an old price, and work by someone no longer allowed at the shop.
-- 4. Pictures go down to the shop server and its private files come up.

-- ---------------------------------------------------------------------------
-- 1. Requests and their answers
-- ---------------------------------------------------------------------------
create table public.site_requests (
  id uuid primary key default public.uuid_v7(),
  site_id uuid not null references public.sites (id),
  location_id uuid not null references public.locations (id),
  division_location_id uuid not null references public.division_locations (id),
  kind text not null check (kind in ('pause_online', 'resume_online', 'transition', 'resolve_unknown', 'remove_item',
                                     'release_now', 'update_pickup', 'customer_cancel', 'set_pin')),
  order_id uuid references public.orders (id),
  fulfillment_group_id uuid references public.fulfillment_groups (id),
  args jsonb not null default '{}'::jsonb,
  -- Who asked, and what they may do at the outlet, checked where they signed in. Null: the customer.
  staff_id uuid references public.staff_members (id),
  permissions text[] not null default '{}',
  created_at timestamptz not null default now(),
  owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  origin public.record_origin not null default private.deployment_origin(),
  unique (id, site_id),
  -- The shop asks about its online ordering and its people's PINs; everything else is asked of it.
  check ((owner_site_id is not null) = (kind in ('pause_online', 'resume_online', 'set_pin')))
);
create index site_requests_site_idx on public.site_requests (site_id);
create index site_requests_location_idx on public.site_requests (location_id);
create index site_requests_outlet_idx on public.site_requests (division_location_id);
create index site_requests_order_idx on public.site_requests (order_id, created_at desc);
create index site_requests_group_idx on public.site_requests (fulfillment_group_id);
create index site_requests_staff_idx on public.site_requests (staff_id);
create index site_requests_owner_site_idx on public.site_requests (owner_site_id);

create table public.site_request_results (
  request_id uuid primary key,
  site_id uuid not null references public.sites (id),
  location_id uuid not null references public.locations (id),
  ok boolean not null,
  -- The owner's own refusal, a MAKOLA_ message like any other.
  error text,
  created_at timestamptz not null default now(),
  owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  origin public.record_origin not null default private.deployment_origin(),
  foreign key (request_id, site_id) references public.site_requests (id, site_id)
);
create index site_request_results_site_idx on public.site_request_results (site_id);
create index site_request_results_location_idx on public.site_request_results (location_id);
create index site_request_results_request_idx on public.site_request_results (request_id, site_id);
create index site_request_results_owner_site_idx on public.site_request_results (owner_site_id);

alter table public.site_requests enable row level security;
alter table public.site_request_results enable row level security;
revoke all on public.site_requests, public.site_request_results from anon, authenticated;

-- The older, never used place for this (0140).
drop table sync.requests;

insert into sync.ownership_rules (table_name, rule, note, down) values
  ('site_requests', 'site', 'Asked of the other side; never changed', 'handover'),
  ('site_request_results', 'site', 'The other side''s answer; never changed', 'handover');
create trigger site_requests_no_change before update or delete on public.site_requests
  for each row execute function private.reject_change();
create trigger site_request_results_no_change before update or delete on public.site_request_results
  for each row execute function private.reject_change();
create trigger site_requests_owner before insert or update or delete on public.site_requests
  for each row execute function private.assert_owner();
create trigger site_request_results_owner before insert or update or delete on public.site_request_results
  for each row execute function private.assert_owner();
create trigger site_requests_sync_up after insert or update or delete on public.site_requests
  for each row execute function sync.capture_up();
create trigger site_request_results_sync_up after insert or update or delete on public.site_request_results
  for each row execute function sync.capture_up();
create trigger site_requests_sync_down after insert or update or delete on public.site_requests
  for each row execute function sync.capture_down();
create trigger site_request_results_sync_down after insert or update or delete on public.site_request_results
  for each row execute function sync.capture_down();
select sync.guard_triggers();

create or replace function sync.down_sites(p_table text, p_row jsonb)
returns uuid[]
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  v_rule sync.ownership_rules;
  v_all uuid[];
begin
  select * into v_rule from sync.ownership_rules where table_name = p_table;
  if v_rule.down is null or v_rule.down = 'none' then
    return '{}';
  end if;
  select coalesce(array_agg(id), '{}') into v_all from public.sites where status in ('provisioning', 'active');
  if v_rule.rule = 'cloud' then
    return v_all;
  end if;
  -- The cloud's requests and answers go to the shop they name.
  if p_table in ('site_requests', 'site_request_results') then
    return case when p_row ->> 'owner_site_id' is null then array[(p_row ->> 'site_id')::uuid] else '{}'::uuid[] end;
  end if;
  -- A site-owned table: a row the cloud handed over goes to its site.
  if p_row ->> 'owner_site_id' is not null then
    return array[(p_row ->> 'owner_site_id')::uuid];
  end if;
  if v_rule.down = 'all' then
    return v_all;
  end if;
  -- The cloud's own stock movements at a site's stock rooms: the site's ledger.
  if p_table = 'inventory_movements' then
    return (select coalesce(array_agg(s.id), '{}')
            from public.inventory_locations i
            join public.sites s on s.location_id = i.location_id and s.status in ('provisioning', 'active')
            where i.id = (p_row ->> 'inventory_location_id')::uuid);
  end if;
  -- The cloud's own rows of an order a site holds (card payments, their refunds).
  if p_row ? 'order_id' then
    return (select coalesce(array_agg(o.owner_site_id), '{}') from public.orders o
            where o.id = (p_row ->> 'order_id')::uuid and o.owner_site_id is not null);
  end if;
  return '{}';
end;
$$;

create or replace function sync.ingest_verdict(p_site sites, p_table text, p_op text, p_row jsonb)
returns text
language plpgsql
stable security definer
set search_path = ''
as $$
declare
  v_rel regclass;
  v_cols text[];
  v_key text[];
  v_found boolean;
  v_owner uuid;
begin
  if p_table = 'notification_outbox' then
    return sync.outbox_verdict(p_site, p_op, p_row);
  end if;
  v_rel := ('public.' || quote_ident(p_table))::regclass;
  v_cols := sync.columns_of(v_rel);
  v_key := sync.key_of(v_rel);

  if p_row ->> 'owner_site_id' is distinct from p_site.id::text then
    return 'the row does not belong to this site';
  end if;
  if cardinality(v_key) = 0 or exists (select 1 from unnest(v_key) k where p_row ->> k is null) then
    return 'the row has no key';
  end if;

  -- Where the row is: the site's location only, and said, not left out.
  if 'location_id' = any (v_cols) then
    if not p_row ? 'location_id' then
      return 'the row does not name its location';
    end if;
    if p_row ->> 'location_id' is distinct from p_site.location_id::text
       and not (p_table = 'audit_logs' and p_row ->> 'location_id' is null) then
      return 'the row belongs to another location';
    end if;
  end if;
  if p_row ->> 'division_location_id' is not null and not exists (
       select 1 from public.division_locations
       where id = (p_row ->> 'division_location_id')::uuid and location_id = p_site.location_id) then
    return 'the row belongs to another location';
  end if;
  if p_row ->> 'inventory_location_id' is not null and not exists (
       select 1 from public.inventory_locations
       where id = (p_row ->> 'inventory_location_id')::uuid and location_id = p_site.location_id) then
    return 'the row belongs to another location';
  end if;

  -- An order's rows: the order must be the site's (it may have arrived earlier in the batch).
  if p_table <> 'orders' and p_row ->> 'order_id' is not null and not exists (
       select 1 from public.orders where id = (p_row ->> 'order_id')::uuid and owner_site_id = p_site.id) then
    return 'the order is not this site''s';
  end if;
  if p_row ->> 'fulfillment_group_id' is not null and not exists (
       select 1 from public.fulfillment_groups where id = (p_row ->> 'fulfillment_group_id')::uuid
       and owner_site_id = p_site.id) then
    return 'the order part is not this site''s';
  end if;
  if p_table = 'reward_ledger' and p_row ->> 'order_id' is null then
    return 'a site gives or takes points only on its own orders';
  end if;
  if p_table = 'customers' and (p_row ->> 'auth_user_id' is not null or p_row ->> 'merged_into_id' is not null) then
    return 'a site does not link or merge customer accounts';
  end if;

  if p_table = 'site_requests' and p_row ->> 'site_id' is distinct from p_site.id::text then
    return 'a site asks only for itself';
  end if;
  if p_table = 'site_request_results' and not exists (
       select 1 from public.site_requests r
       where r.id = (p_row ->> 'request_id')::uuid and r.site_id = p_site.id and r.owner_site_id is null) then
    return 'no such request to this site';
  end if;

  -- The row as the cloud holds it: a site changes or removes only its own.
  execute format('select true, t.owner_site_id from %s t where (%s) = (select %s from jsonb_populate_record(null::%s, $1))',
                 v_rel, (select string_agg(format('t.%I', k), ', ') from unnest(v_key) k),
                 (select string_agg(format('%I', k), ', ') from unnest(v_key) k), v_rel)
  into v_found, v_owner using p_row;
  v_found := coalesce(v_found, false);
  if v_found and v_owner is distinct from p_site.id then
    return 'the row the cloud holds is not this site''s';
  end if;

  -- What the table's own triggers forbid outside sync stays forbidden.
  if p_op in ('update', 'delete') and exists (
       select 1 from pg_trigger tr
       where tr.tgrelid = v_rel and not tr.tgisinternal
         and tr.tgfoid in ('private.reject_change'::regproc, 'private.reject_delete'::regproc)
         and tr.tgtype & (case p_op when 'update' then 16 else 8 end) <> 0) then
    return 'this kind of row is never ' || case p_op when 'update' then 'changed' else 'removed' end;
  end if;
  -- An insert of a row already here, in a table whose rows never change: nothing to do.
  if p_op = 'insert' and v_found and exists (
       select 1 from pg_trigger tr
       where tr.tgrelid = v_rel and not tr.tgisinternal
         and tr.tgfoid = 'private.reject_change'::regproc and tr.tgtype & 16 <> 0) then
    return 'duplicate';
  end if;
  return null;
end;
$$;

-- While the owner carries a request out, the work is done by the person who asked. The setting
-- names the request; it counts only for a request the other side made.
create function private.site_request()
returns public.site_requests
language sql
stable
security definer
set search_path = ''
as $$
  select r.* from public.site_requests r
  where r.id = nullif(current_setting('makola.request_id', true), '')::uuid
    and r.owner_site_id is distinct from private.deployment_site_id();
$$;

create function private.request_staff_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case when nullif(current_setting('makola.request_id', true), '') is not null
              then (private.site_request()).staff_id end;
$$;

-- At the shop: what the online system found they may do there. Online: what they may do now, so
-- a request from someone let go in the meantime is refused.
create function private.request_grants()
returns table (permission_key text, division_location_id uuid, division_id uuid, location_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select k.key, dl.id, dl.division_id, dl.location_id
  from private.site_request() r
  join public.division_locations dl on dl.id = r.division_location_id
  cross join lateral (
    select unnest(r.permissions) as key where private.deployment_site_id() is not null
    union
    select g.permission_key
    from public.staff_members sm
    cross join lateral private.staff_member_grants(sm.id) g
    where private.deployment_site_id() is null and sm.id = r.staff_id and sm.status = 'active'
      and g.division_location_id = dl.id and g.permission_key in ('orders.pause_online', 'settings.edit')
  ) k;
$$;

create or replace function private.my_staff_id()
returns uuid
language sql
stable security definer
set search_path = ''
as $$
  select coalesce(
    (select sm.id from public.staff_members sm
     where sm.auth_user_id = (select auth.uid()) and private.is_staff_jwt()),
    private.tablet_staff_id(), private.request_staff_id());
$$;

create or replace function private.actor_uid()
returns uuid
language sql
stable security definer
set search_path = ''
as $$
  select coalesce((select auth.uid()),
                  (select sm.auth_user_id from public.staff_members sm where sm.id = coalesce(private.tablet_staff_id(), private.request_staff_id())));
$$;

create or replace function private.event_actor()
returns TABLE(actor_kind event_actor_kind, actor_id uuid, device_id uuid)
language sql
stable security definer
set search_path = ''
as $$
  select
    case when nullif(current_setting('makola.device_id', true), '') is not null then 'device'
         when coalesce(private.tablet_staff_id(), private.request_staff_id()) is not null then 'staff'
         when auth.uid() is null then 'system'
         when private.is_staff_jwt() then 'staff'
         else 'customer' end::public.event_actor_kind,
    coalesce(private.my_staff_id(), auth.uid()),
    coalesce(nullif(current_setting('makola.device_id', true), ''),
             nullif(current_setting('makola.pos_terminal_id', true), ''),
             nullif(current_setting('makola.tablet_id', true), ''))::uuid;
$$;

create or replace function private.audit(p_action text, p_entity_type text, p_entity_id uuid, p_before jsonb DEFAULT NULL::jsonb, p_after jsonb DEFAULT NULL::jsonb, p_division_id uuid DEFAULT NULL::uuid, p_location_id uuid DEFAULT NULL::uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_device uuid := nullif(current_setting('makola.device_id', true), '')::uuid;
  v_uid uuid := private.actor_uid();
  v_kind public.audit_actor_kind;
  v_ip text := btrim(split_part(coalesce(private.request_header('x-forwarded-for'), ''), ',', 1));
begin
  v_kind := case
    when v_device is not null then 'device'
    when coalesce(private.tablet_staff_id(), private.request_staff_id()) is not null then 'staff'
    when v_uid is null then 'system'
    when auth.jwt() -> 'app_metadata' ->> 'account_type' = 'staff' then 'staff'
    else 'customer'
  end::public.audit_actor_kind;

  insert into public.audit_logs (
    actor_kind, actor_id, device_id, division_id, location_id,
    action, entity_type, entity_id, before, after, request_id, ip_hash
  ) values (
    v_kind,
    case when v_kind = 'device' then v_device else v_uid end,
    coalesce(v_device, private.tablet_id()), p_division_id, p_location_id,
    p_action, p_entity_type, p_entity_id, p_before, p_after,
    left(private.request_header('x-request-id'), 120),
    case when v_ip <> '' then encode(extensions.digest(v_ip, 'sha256'), 'hex') end
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. 72 hours without contact (R-143)
-- ---------------------------------------------------------------------------
create function private.site_out_of_touch()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- No contact noted yet: the server has only just been set up.
  select private.deployment_site_id() is not null and exists (
    select 1 from sync.agent_state a
    where a.key = 'last_success_at' and a.value::timestamptz < now() - interval '72 hours');
$$;

create or replace function private.my_grants()
returns TABLE(permission_key text, division_location_id uuid, division_id uuid, location_id uuid, all_divisions boolean, all_locations boolean)
language sql
stable security definer
set search_path = ''
as $$
  with me as (
    select sm.id, private.staff_mfa_ok() as mfa_ok
    from public.staff_members sm
    where sm.auth_user_id = (select auth.uid())
      and private.is_staff_jwt()
      and sm.status = 'active'
      and not sm.must_change_password
      and private.staff_session_is_fresh()
  ), here as (
    select s.location_id from public.sites s where s.id = private.deployment_site_id()
  )
  select distinct g.permission_key, g.division_location_id, g.division_id, g.location_id,
         g.all_divisions, g.all_locations
  from me
  cross join lateral private.staff_member_grants(me.id) g
  where (not g.requires_mfa or (me.mfa_ok and not (select private.site_out_of_touch())))
    and (not exists (select 1 from here) or g.location_id = (select location_id from here))
  union all
  -- At the tablet (ADR-156): never more than its three tasks.
  select t.permission_key, t.division_location_id, t.division_id, t.location_id, false, false
  from private.tablet_grants() t
  where (select private.tablet_staff_id()) is not null
  union all
  -- Carrying out a request from the other side (ADR-157).
  select r.permission_key, r.division_location_id, r.division_id, r.location_id, false, false
  from private.request_grants() r
  where (select nullif(current_setting('makola.request_id', true), '')) is not null;
$$;

create or replace function api.site_sync_status()
returns jsonb
language sql
stable security definer
set search_path = ''
as $$
  with s as (
    select
      (select count(*) from sync.outbox o left join sync.outbox_delivery d on d.event_id = o.event_id
       where d.acked_at is null and coalesce(d.result, '') <> 'rejected') as waiting,
      (select min(o.occurred_at) from sync.outbox o left join sync.outbox_delivery d on d.event_id = o.event_id
       where d.acked_at is null and coalesce(d.result, '') <> 'rejected') as oldest_waiting_at,
      (select updated_at from sync.cursor where source = 'cloud') as last_pull_at,
      (select max(acked_at) from sync.outbox_delivery) as last_upload_at,
      (select count(*) from sync.failures where resolved_at is null) as failures,
      (select value::timestamptz from sync.agent_state where key = 'last_success_at') as last_success_at,
      (select value from sync.agent_state where key = 'last_error') as last_error,
      (select value::timestamptz from sync.agent_state where key = 'last_error_at') as last_error_at
  )
  select case when private.deployment_site_id() is null then null else jsonb_build_object(
    'site_id', private.deployment_site_id(),
    'state', case
      when s.last_success_at is null or s.last_success_at < now() - interval '2 minutes' then 'offline'
      when s.oldest_waiting_at < now() - interval '2 minutes' or s.failures > 0 then 'catching_up'
      else 'synced' end,
    -- Actions that need two-step sign-in are off (ADR-157).
    'restricted', private.site_out_of_touch(),
    'waiting', s.waiting, 'oldest_waiting_at', s.oldest_waiting_at, 'last_pull_at', s.last_pull_at,
    'last_upload_at', s.last_upload_at, 'failures', s.failures, 'last_success_at', s.last_success_at,
    'last_error', case when s.last_error_at > coalesce(s.last_success_at, '-infinity') then s.last_error end,
    'last_error_at', s.last_error_at) end
  from s
  where private.is_staff_jwt() or auth.uid() is null;
$$;

-- ---------------------------------------------------------------------------
-- 3. Asking, and carrying out
-- ---------------------------------------------------------------------------
create function private.ask_other_side(p_site uuid, p_kind text, p_outlet uuid, p_order uuid, p_group uuid, p_args jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_dl public.division_locations;
begin
  select * into v_dl from public.division_locations where id = p_outlet;
  insert into public.site_requests (site_id, location_id, division_location_id, kind, order_id, fulfillment_group_id,
                                    args, staff_id, permissions)
  values (p_site, v_dl.location_id, v_dl.id, p_kind, p_order, p_group, jsonb_strip_nulls(p_args), private.my_staff_id(),
          (select coalesce(array_agg(distinct g.permission_key order by g.permission_key), '{}')
           from private.my_grants() g
           where g.division_location_id = v_dl.id and g.permission_key like any (array['orders.%', 'settings.edit'])))
  returning id into v_id;
  perform private.audit('site_request.made', 'site_request', v_id, null,
                        jsonb_build_object('kind', p_kind, 'order_id', p_order) || jsonb_strip_nulls(p_args),
                        v_dl.division_id, v_dl.location_id);
  return v_id;
end;
$$;

-- The online side of a pause, whoever asks for it. Null: open again.
create function private.set_online_pause(p public.division_locations, p_until timestamptz, p_minutes integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_until is null and coalesce(p.ordering_paused_until, '-infinity') <= now() then
    update public.division_locations set ordering_paused_until = null
    where id = p.id and ordering_paused_until is not null;
    return;
  end if;
  update public.division_locations set ordering_paused_until = p_until where id = p.id;
  perform private.audit(case when p_until is null then 'outlet.ordering_resumed' else 'outlet.ordering_paused' end,
                        'division_location', p.id, jsonb_build_object('paused_until', p.ordering_paused_until),
                        case when p_until is not null
                             then jsonb_build_object('paused_until', p_until, 'minutes', p_minutes) end,
                        p.division_id, p.location_id);
end;
$$;

create or replace function api.pause_online_ordering(p_division_location_id uuid, p_minutes integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_online_pauser(p_division_location_id);
  v_site uuid := private.deployment_site_id();
  v_until timestamptz;
  v_request uuid;
begin
  if not v.online_ordering_enabled then
    raise exception 'MAKOLA_INVALID_INPUT: online ordering is off' using errcode = 'P0001';
  end if;
  if p_minutes is not null and p_minutes not between 5 and 720 then
    raise exception 'MAKOLA_INVALID_INPUT: pause for 5 minutes to 12 hours, or until you reopen' using errcode = 'P0001';
  end if;
  v_until := case when p_minutes is null then 'infinity'::timestamptz
                  else now() + make_interval(mins => p_minutes) end;
  if v_site is null then
    perform private.set_online_pause(v, v_until, p_minutes);
  else
    v_request := private.ask_other_side(v_site, 'pause_online', v.id, null, null,
                                        jsonb_build_object('until', v_until, 'minutes', p_minutes));
  end if;
  return jsonb_strip_nulls(jsonb_build_object(
    'paused_until', case when p_minutes is not null then v_until end, 'request_id', v_request));
end;
$$;

-- It answers now (the request's id at a shop server), so it is made again.
-- compat: the same name and argument; the app before this one reads only its error.
drop function api.resume_online_ordering(uuid);
create function api.resume_online_ordering(p_division_location_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations := private.require_online_pauser(p_division_location_id);
  v_site uuid := private.deployment_site_id();
begin
  if v_site is null then
    perform private.set_online_pause(v, null, null);
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('request_id',
    private.ask_other_side(v_site, 'resume_online', v.id, null, null, '{}'::jsonb));
end;
$$;

-- Online Admin asks the shop to change an order it holds. The same functions as at the shop do
-- the work there, with the version the page showed, so nothing is checked here but the asking.
create function api.request_shop_change(p_group_id uuid, p_kind text, p_args jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.fulfillment_groups;
begin
  select * into v_group from public.fulfillment_groups where id = p_group_id;
  if v_group.id is null or private.my_staff_id() is null
     or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if not private.has_permission('orders.fulfill', v_group.division_location_id)
     and not private.has_permission('orders.cancel', v_group.division_location_id)
     and not private.has_permission('orders.cancel.after_accept', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot change this order' using errcode = 'P0001';
  end if;
  if private.deployment_site_id() is not null or v_group.owner_site_id is null then
    raise exception 'MAKOLA_INVALID_INPUT: this order is changed here, not at a shop server' using errcode = 'P0001';
  end if;
  if p_kind is null or p_kind not in ('transition', 'resolve_unknown', 'remove_item', 'release_now', 'update_pickup')
     or jsonb_typeof(p_args) is distinct from 'object' or pg_column_size(p_args) > 4000 then
    raise exception 'MAKOLA_INVALID_INPUT: not a change a shop can be asked for' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.site_requests r
             where r.fulfillment_group_id = v_group.id and r.created_at > now() - interval '10 minutes'
               and not exists (select 1 from public.site_request_results a where a.request_id = r.id)) then
    raise exception 'MAKOLA_CONFLICT: the shop has not answered the last change yet' using errcode = 'P0001';
  end if;
  return jsonb_build_object('request_id',
    private.ask_other_side(v_group.owner_site_id, p_kind, v_group.division_location_id, v_group.order_id, v_group.id,
                           p_args));
end;
$$;

-- What became of a request, for the person who made it.
create function api.site_request(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('answered', a.request_id is not null, 'ok', a.ok, 'error', a.error)
  from public.site_requests r
  left join public.site_request_results a on a.request_id = r.id
  where r.id = p_id and r.staff_id = private.my_staff_id();
$$;

-- An order's changes the shop has not made: still waiting, or refused in the last hour.
create function api.order_requests(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'to', r.args ->> 'to', 'by', private.staff_name(r.staff_id), 'created_at', r.created_at,
    'state', case when a.request_id is not null then 'refused'
                  when r.created_at > now() - interval '10 minutes' then 'waiting' else 'unanswered' end,
    'error', a.error) order by r.created_at desc), '[]')
  from public.site_requests r
  left join public.site_request_results a on a.request_id = r.id
  where r.order_id = p_order_id and r.owner_site_id is null
    and r.created_at > now() - interval '1 hour' and not coalesce(a.ok, false)
    and r.division_location_id = any (private.my_outlets('orders.view'));
$$;

-- The owner's side: carry the request out as the person who asked, and answer. A shop that was
-- out of touch does not act on an old request: whoever asked has moved on.
-- A PIN chosen at the shop's tablet, kept online with the person's account. A newer one stays.
create function private.keep_pin(r public.site_requests)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(r.args ->> 'pin_hash', '') !~ '^\$2[aby]\$[0-9]{2}\$[./A-Za-z0-9]{53}$' or not exists (
       select 1 from public.staff_members sm join private.site_staff_users(r.location_id) u on u.auth_user_id = sm.auth_user_id
       where sm.id = r.staff_id) then
    raise exception 'MAKOLA_FORBIDDEN: only an active employee of the shop has a PIN' using errcode = 'P0001';
  end if;
  insert into private.staff_pins as k (staff_member_id, pin_hash, set_at)
  values (r.staff_id, r.args ->> 'pin_hash', r.created_at)
  on conflict (staff_member_id) do update set pin_hash = excluded.pin_hash, set_at = excluded.set_at
    where k.set_at < excluded.set_at;
  if found then
    delete from private.staff_pin_tries where staff_member_id = r.staff_id;
    delete from private.tablet_sessions where staff_member_id = r.staff_id;
  end if;
end;
$$;

-- For the server alone, which has just checked the person's password. At a shop it works there
-- at once, without internet too, and goes to the online system, which keeps it (ADR-157).
create or replace function api.set_tablet_pin(p_auth_user_id uuid, p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
  v_site uuid := private.deployment_site_id();
  v_applying text := coalesce(current_setting('makola.sync_apply', true), '');
  v_hash text;
begin
  select id into v_staff from public.staff_members
  where auth_user_id = p_auth_user_id and status = 'active' and not must_change_password;
  if v_staff is null then
    raise exception 'MAKOLA_FORBIDDEN: only an active employee has a PIN' using errcode = 'P0001';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'MAKOLA_INVALID_INPUT: a PIN has 4 digits' using errcode = 'P0001';
  end if;
  if p_pin ~ '^(.)\1{3}$' or strpos('01234567890', p_pin) > 0 or strpos('09876543210', p_pin) > 0 then
    raise exception 'MAKOLA_INVALID_INPUT: this PIN is too easy to guess' using errcode = 'P0001';
  end if;
  v_hash := extensions.crypt(p_pin, extensions.gen_salt('bf', 8));
  if v_site is not null then
    insert into public.site_requests (site_id, location_id, division_location_id, kind, args, staff_id)
    select s.id, s.location_id, dl.id, 'set_pin', jsonb_build_object('pin_hash', v_hash), v_staff
    from public.sites s join public.division_locations dl on dl.location_id = s.location_id
    where s.id = v_site order by dl.id limit 1;
    perform set_config('makola.sync_apply', 'on', true);
  end if;
  insert into private.staff_pins (staff_member_id, pin_hash) values (v_staff, v_hash)
  on conflict (staff_member_id) do update set pin_hash = excluded.pin_hash, set_at = now();
  perform set_config('makola.sync_apply', v_applying, true);
  delete from private.staff_pin_tries where staff_member_id = v_staff;
  delete from private.tablet_sessions where staff_member_id = v_staff;
  perform private.audit('staff.tablet_pin_set', 'staff_member', v_staff);
end;
$$;

create function sync.run_request(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.site_requests;
  v_device text := coalesce(current_setting('makola.device_id', true), '');
  v_until timestamptz;
  v_ok boolean := true;
  v_error text;
begin
  select * into r from public.site_requests where id = p_id;
  if r.id is null or r.owner_site_id is not distinct from private.deployment_site_id()
     or exists (select 1 from public.site_request_results where request_id = r.id) then
    return;
  end if;
  begin
    -- The work is the person's, not the sync agent's.
    perform set_config('makola.device_id', '', true), set_config('makola.request_id', r.id::text, true);
    if r.owner_site_id is null and r.created_at < now() - interval '10 minutes' then
      raise exception 'MAKOLA_STALE: the shop was out of touch, so nothing was changed' using errcode = 'P0001';
    end if;
    case r.kind
      when 'pause_online' then
        v_until := (r.args ->> 'until')::timestamptz;
        if v_until is null or v_until > r.created_at + interval '12 hours' and v_until <> 'infinity' then
          raise exception 'MAKOLA_INVALID_INPUT: pause for 5 minutes to 12 hours, or until you reopen'
            using errcode = 'P0001';
        end if;
        if v_until > now() then
          perform private.set_online_pause(private.require_online_pauser(r.division_location_id), v_until,
                                           (r.args ->> 'minutes')::integer);
        end if;
      when 'resume_online' then
        perform private.set_online_pause(private.require_online_pauser(r.division_location_id), null, null);
      when 'set_pin' then
        perform private.keep_pin(r);
      when 'transition' then
        perform private.transition_fulfillment(r.fulfillment_group_id, (r.args ->> 'to')::public.fulfillment_status,
                                               (r.args ->> 'version')::integer, r.args ->> 'reason');
      when 'resolve_unknown' then
        perform api.resolve_unknown_order(r.fulfillment_group_id, r.args ->> 'outcome', (r.args ->> 'version')::integer);
      when 'remove_item' then
        if not exists (select 1 from public.order_items i where i.id = (r.args ->> 'item_id')::uuid
                       and i.fulfillment_group_id = r.fulfillment_group_id) then
          raise exception 'MAKOLA_FORBIDDEN: no such item' using errcode = 'P0001';
        end if;
        perform api.remove_order_item((r.args ->> 'item_id')::uuid, (r.args ->> 'quantity')::numeric,
                                      r.args ->> 'reason', (r.args ->> 'version')::integer);
      when 'release_now' then
        perform api.release_group_now(r.fulfillment_group_id, (r.args ->> 'version')::integer);
      when 'update_pickup' then
        perform api.update_group_pickup(r.fulfillment_group_id, (r.args ->> 'version')::integer,
                                        (r.args ->> 'scheduled_for')::timestamptz, r.args ->> 'phone');
      when 'customer_cancel' then
        perform private.customer_cancel(r.order_id);
    end case;
  exception when others then
    v_ok := false;
    v_error := left(sqlerrm, 300);
  end;
  perform set_config('makola.request_id', '', true), set_config('makola.device_id', v_device, true);
  insert into public.site_request_results (request_id, site_id, location_id, ok, error)
  values (r.id, r.site_id, r.location_id, v_ok, v_error);
end;
$$;

create or replace function private.customer_cancel(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.fulfillment_groups;
  v_actor record;
begin
  perform 1 from public.orders where id = p_order_id for update;
  perform 1 from public.fulfillment_groups where order_id = p_order_id order by id for update;
  if not private.customer_can_cancel(p_order_id) then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order can no longer be cancelled online' using errcode = 'P0001';
  end if;

  -- The shop holds the order: it is asked, and answers within seconds (ADR-157).
  if private.deployment_site_id() is null
     and (select o.owner_site_id from public.orders o where o.id = p_order_id) is not null then
    if not exists (select 1 from public.site_requests r where r.order_id = p_order_id and r.kind = 'customer_cancel'
                   and r.created_at > now() - interval '10 minutes') then
      perform private.ask_other_side(o.owner_site_id, 'customer_cancel', g.division_location_id, o.id, null, '{}'::jsonb)
      from public.orders o
      join lateral (select f.division_location_id from public.fulfillment_groups f
                    where f.order_id = o.id order by f.label limit 1) g on true
      where o.id = p_order_id;
    end if;
    return private.customer_order_view(p_order_id) || jsonb_build_object('cancel_asked', true);
  end if;

  -- Only customers reach this function: a guest has no auth user, but is still the customer.
  select 'customer'::public.event_actor_kind as actor_kind, auth.uid() as actor_id, null::uuid as device_id
  into v_actor;
  for v_group in
    select * from public.fulfillment_groups where order_id = p_order_id and status <> 'cancelled' order by label
  loop
    update public.fulfillment_groups set
      status = 'cancelled', hold_reason = null, version = version + 1,
      cancelled_at = now(), cancel_reason = 'Cancelled by the customer'
    where id = v_group.id;

    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                     actor_id, device_id, note)
    values (p_order_id, v_group.id, 'status_changed', v_group.status::text, 'cancelled', v_actor.actor_kind,
            v_actor.actor_id, v_actor.device_id, 'Cancelled by the customer');

    -- What was sold, less what was taken out as missing (MAK-011).
    perform private.return_sold_stock(v_group.id, 'cancelled');
    perform private.route_print_jobs('on_cancel', p_order_id, v_group.id);
  end loop;

  update public.payments set status = 'cancelled', updated_at = now()
  where order_id = p_order_id and status = 'pending';
  perform private.refresh_payment_status(p_order_id);
  perform private.refresh_order_status(p_order_id);
  for v_group in select * from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group.id);
  end loop;
  return private.customer_order_view(p_order_id);
end;
$$;

create or replace function sync.after_apply(p_entries jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry jsonb;
  v_row jsonb;
  v_order uuid;
begin
  if private.deployment_site_id() is null then
    return;
  end if;
  for v_entry in select value from jsonb_array_elements(p_entries) order by (value ->> 'pos')::bigint loop
    v_row := v_entry -> 'payload';
    if v_entry ->> 'entity' = 'inventory_movements' and v_entry ->> 'op' = 'upsert'
       and not exists (select 1 from sync.applied_movements where movement_id = (v_row ->> 'id')::uuid) then
      insert into sync.applied_movements (movement_id) values ((v_row ->> 'id')::uuid);
      insert into public.inventory_levels as l (inventory_location_id, variant_id, on_hand)
      values ((v_row ->> 'inventory_location_id')::uuid, (v_row ->> 'variant_id')::uuid, (v_row ->> 'quantity')::numeric)
      on conflict (inventory_location_id, variant_id)
      do update set on_hand = l.on_hand + excluded.on_hand, updated_at = now();
    elsif v_entry ->> 'entity' = 'site_requests' and v_entry ->> 'op' = 'upsert' then
      perform sync.run_request((v_row ->> 'id')::uuid);
    elsif v_entry ->> 'entity' = 'fulfillment_groups' then
      perform private.signal_group((v_row ->> 'id')::uuid);
    elsif v_entry ->> 'entity' in ('payments', 'refunds') and v_row ->> 'owner_site_id' is null then
      v_order := (v_row ->> 'order_id')::uuid;
      perform private.refresh_payment_status(v_order);
      perform private.signal_order(v_order);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. What the cloud asks a person to look at (ADR-045)
-- ---------------------------------------------------------------------------
create function sync.flag_once(p_site uuid, p_kind text, p_entity text, p_entity_id uuid, p_detail jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.review_flags (site_id, entity, entity_id, kind, detail)
  select p_site, p_entity, p_entity_id, p_kind, jsonb_strip_nulls(p_detail)
  where not exists (select 1 from public.review_flags f
                    where f.entity = p_entity and f.entity_id = p_entity_id and f.kind = p_kind
                      and f.resolved_at is null);
$$;

-- Five minutes for a change to reach the shop: within them nobody did anything wrong.
create function sync.flag_person(p_site public.sites, p_person uuid, p_at timestamptz, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff public.staff_members;
  v_ended timestamptz;
begin
  select * into v_staff from public.staff_members where id = p_person or auth_user_id = p_person;
  if v_staff.id is null then
    return;
  end if;
  if v_staff.status <> 'active' then
    v_ended := v_staff.updated_at;
  elsif not exists (select 1 from public.staff_role_assignments a
                    where a.staff_member_id = v_staff.id and a.revoked_at is null
                      and (a.location_id is null or a.location_id = p_site.location_id)) then
    select max(a.revoked_at) into v_ended from public.staff_role_assignments a
    where a.staff_member_id = v_staff.id and (a.location_id is null or a.location_id = p_site.location_id);
  end if;
  if p_at > v_ended + interval '5 minutes' then
    perform sync.flag_once(p_site.id, 'permission_revoked', 'staff_members', v_staff.id,
                           jsonb_build_object('at', p_at, 'action', p_action, 'ended_at', v_ended));
  end if;
end;
$$;

create function sync.flag_old_price(p_site public.sites, p_item public.order_items)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_price public.offering_prices;
begin
  select o.* into v_order from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.id = p_item.fulfillment_group_id;
  select * into v_price from public.offering_prices where id = p_item.offering_price_id;
  if v_order.origin = 'site' and upper(v_price.effective) < v_order.placed_at - interval '5 minutes' then
    perform sync.flag_once(p_site.id, 'stale_price', 'orders', v_order.id,
                           jsonb_build_object('order', v_order.display_number, 'at', v_order.placed_at,
                                              'item', p_item.product_name, 'price_cents', p_item.unit_price_cents,
                                              'changed_at', upper(v_price.effective)));
  end if;
end;
$$;

create or replace function sync.after_ingest(p_site sites, p_table text, p_op text, p_row jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_on_hand numeric;
begin
  if p_table = 'inventory_movements' and p_op = 'insert' then
    insert into public.inventory_levels as l (inventory_location_id, variant_id, on_hand)
    values ((p_row ->> 'inventory_location_id')::uuid, (p_row ->> 'variant_id')::uuid,
            (p_row ->> 'quantity')::numeric)
    on conflict (inventory_location_id, variant_id)
    do update set on_hand = l.on_hand + excluded.on_hand, updated_at = now()
    returning on_hand into v_on_hand;
    if v_on_hand < 0 and (p_row ->> 'quantity')::numeric < 0 then
      insert into public.review_flags (site_id, entity, entity_id, kind, detail)
      values (p_site.id, 'inventory_movements', (p_row ->> 'id')::uuid, 'oversell',
              jsonb_build_object('variant_id', p_row -> 'variant_id', 'on_hand', v_on_hand));
    end if;
  elsif p_table = 'site_requests' then
    perform sync.run_request((p_row ->> 'id')::uuid);
  elsif p_table = 'site_request_results' then
    -- The order's page shows the answer.
    perform private.signal_order(r.order_id) from public.site_requests r
    where r.id = (p_row ->> 'request_id')::uuid and r.order_id is not null;
  elsif p_table = 'order_items' and p_op = 'insert' then
    perform sync.flag_old_price(p_site, i) from public.order_items i where i.id = (p_row ->> 'id')::uuid;
  elsif p_table = 'audit_logs' and p_op = 'insert' and p_row ->> 'actor_kind' = 'staff' then
    perform sync.flag_person(p_site, (p_row ->> 'actor_id')::uuid, (p_row ->> 'occurred_at')::timestamptz,
                             p_row ->> 'action');
  elsif p_table = 'order_events' and p_op = 'insert' and p_row ->> 'actor_kind' = 'staff' then
    perform sync.flag_person(p_site, (p_row ->> 'actor_id')::uuid, (p_row ->> 'created_at')::timestamptz,
                             'order.' || (p_row ->> 'event_type'));
  elsif p_table = 'approvals' and p_op = 'insert' then
    perform sync.flag_person(p_site, (p_row ->> 'approver_staff_id')::uuid, (p_row ->> 'created_at')::timestamptz,
                             'approval.' || (p_row ->> 'action_key'));
  elsif p_table = 'fulfillment_groups' then
    perform private.signal_group((p_row ->> 'id')::uuid);
  elsif p_table = 'notification_outbox' then
    if p_op = 'insert' then
      insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id, fulfillment_group_id,
                                              send_after)
      values (p_row ->> 'kind', p_row ->> 'recipient', coalesce(p_row -> 'payload', '{}'), p_row ->> 'dedupe_key',
              (p_row ->> 'order_id')::uuid, (p_row ->> 'fulfillment_group_id')::uuid,
              coalesce((p_row ->> 'send_after')::timestamptz, now()))
      on conflict (dedupe_key) do nothing;
    elsif p_row ->> 'status' = 'withdrawn' then
      update public.notification_outbox set status = 'withdrawn'
      where dedupe_key = p_row ->> 'dedupe_key' and status = 'queued'
        and order_id is not distinct from (p_row ->> 'order_id')::uuid;
    end if;
  end if;
end;
$$;

create function api.site_flags(p_site_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', f.id, 'kind', f.kind, 'created_at', f.created_at, 'detail', f.detail,
    'name', case f.kind
      when 'oversell' then (select p.name || case when v.name <> 'Regular' then ' (' || v.name || ')' else '' end
                            from public.product_variants v join public.products p on p.id = v.product_id
                            where v.id = (f.detail ->> 'variant_id')::uuid)
      when 'permission_revoked' then private.staff_name(f.entity_id) end) order by f.created_at desc), '[]')
  from (select f.* from public.review_flags f join public.sites s on s.id = f.site_id
        where f.site_id = p_site_id and f.resolved_at is null
          and s.location_id = any (private.my_locations('devices.manage'))
        order by f.created_at desc limit 100) f;
$$;

create function api.resolve_site_flags(p_site_id uuid, p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_site public.sites;
  v_count integer;
begin
  select * into v_site from public.sites where id = p_site_id;
  if v_site.id is null or not (v_site.location_id = any (private.my_locations('devices.manage'))) then
    raise exception 'MAKOLA_FORBIDDEN: this needs devices.manage at the shop' using errcode = 'P0001';
  end if;
  update public.review_flags
  set resolved_at = now(), resolved_by_staff_id = private.my_staff_id(), resolution = 'checked'
  where site_id = v_site.id and id = any (p_ids) and resolved_at is null;
  get diagnostics v_count = row_count;
  if v_count > 0 then
    perform private.audit('site.flags_checked', 'site', v_site.id, null, jsonb_build_object('count', v_count), null,
                          v_site.location_id);
  end if;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Files: pictures down, private files up
-- ---------------------------------------------------------------------------
-- Every picture this shop's copy of the catalogue names (bucket product-images, public).
create function sync.picture_paths()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select storage_path from public.product_images where storage_path is not null
  union select image_path from public.brands where image_path is not null
  union select image_path from public.categories where image_path is not null
  union select image_path from public.promo_banners where image_path is not null;
$$;

create table sync.sent_files (
  bucket_id text not null,
  name text not null,
  tried_at timestamptz not null default now(),
  sent_at timestamptz,
  error text,
  primary key (bucket_id, name)
);

-- Invoices and asset files kept here that the online system has not received.
create function sync.files_to_send(p_limit integer)
returns table (bucket_id text, name text, content_type text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name, o.metadata ->> 'mimetype'
  from storage.objects o
  left join sync.sent_files f on f.bucket_id = o.bucket_id and f.name = o.name
  where private.deployment_site_id() is not null and o.bucket_id in ('asset-files', 'stock-invoices')
    and f.sent_at is null and coalesce(f.tried_at, '-infinity') < now() - interval '10 minutes'
  order by o.created_at
  limit p_limit;
$$;

-- On the shop server, its own sync agent reads those files with a key it makes at each start;
-- only the key's hash is kept.
create function private.sync_agent_reads()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.deployment_site_id() is not null and exists (
    select 1 from sync.agent_state a
    where a.key = 'files_key_hash'
      and a.value = encode(extensions.digest(private.request_header('x-makola-agent-key'), 'sha256'), 'hex'));
$$;
create policy sync_agent_files_read on storage.objects for select to anon
  using (bucket_id in ('asset-files', 'stock-invoices') and (select private.sync_agent_reads()));

-- Online, a shop server adds files for its own location only, with its device token. It never
-- reads, replaces or removes one.
create function private.site_may_store(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.deployment_site_id() is null and exists (
    select 1
    from public.devices d
    join public.sites s on s.device_id = d.id and s.status in ('provisioning', 'active')
    where d.kind = 'site_server' and d.status = 'active'
      and d.token_hash = extensions.digest(private.request_device_token(), 'sha256')
      and case p_bucket
        when 'asset-files' then exists (select 1 from public.assets a
                                        where a.id = private.asset_of_path(p_name) and a.location_id = s.location_id)
        when 'stock-invoices' then exists (select 1 from public.division_locations dl
                                           where dl.id = private.outlet_of_invoice(p_name)
                                             and dl.location_id = s.location_id)
        else false end);
$$;
create policy site_files_insert on storage.objects for insert to anon
  with check (private.site_may_store(bucket_id, name));

-- ---------------------------------------------------------------------------
-- 6. Who may call what
-- ---------------------------------------------------------------------------
revoke all on function
  private.site_request(), private.request_staff_id(), private.request_grants(), private.site_out_of_touch(),
  private.ask_other_side(uuid, text, uuid, uuid, uuid, jsonb), private.keep_pin(public.site_requests),
  private.set_online_pause(public.division_locations, timestamptz, integer),
  sync.run_request(uuid), sync.flag_once(uuid, text, text, uuid, jsonb),
  sync.flag_person(public.sites, uuid, timestamptz, text), sync.flag_old_price(public.sites, public.order_items),
  sync.picture_paths(), sync.files_to_send(integer),
  private.sync_agent_reads(), private.site_may_store(text, text)
  from public, anon, authenticated;
revoke all on sync.sent_files from public, anon, authenticated;
revoke all on function
  api.resume_online_ordering(uuid), api.request_shop_change(uuid, text, jsonb), api.site_request(uuid),
  api.order_requests(uuid), api.site_flags(uuid), api.resolve_site_flags(uuid, uuid[])
  from public, anon, authenticated;
grant execute on function
  api.resume_online_ordering(uuid), api.request_shop_change(uuid, text, jsonb), api.site_request(uuid),
  api.order_requests(uuid), api.site_flags(uuid), api.resolve_site_flags(uuid, uuid[])
  to authenticated;
-- Storage's policies call these as anon; without the right header both answer no.
grant execute on function private.sync_agent_reads(), private.site_may_store(text, text) to anon;

-- A new shop's first copy is thousands of rows the planner has no statistics for yet. It then
-- numbered them by nested loop (15 s for 5,000 rows) and the server's first call timed out.
alter function sync.position(uuid) set enable_nestloop = off;
