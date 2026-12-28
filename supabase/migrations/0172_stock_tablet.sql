-- The stock tablet (ADR-156): one shared tablet where employees take in deliveries, count the
-- stock and check rooms, each with their name and a 4-digit PIN.
--
-- * The tablet is a device like a till: paired in Admin, bound to its location, revoked there.
-- * A PIN opens nothing but the tablet's three tasks. private.my_grants() gives a person at the
--   tablet a fixed, short list of rights at that location, whatever else their role holds, and
--   the tablet reaches the database only through api.tablet_call().
-- * What is written there is written by the person, with the tablet beside it.
-- * A count is blind: the tablet never receives the number the system expects. Whether a
--   finished count waits for a manager is a switch in Admin -> Settings.

-- ---------------------------------------------------------------------------
-- 1. The two rights
-- ---------------------------------------------------------------------------
-- On a shop server these rows arrive from the cloud, which owns them.
do $$
begin
  if private.deployment_site_id() is null then
    insert into public.permissions (key, module, description, scope, label, needs, apps) values
      ('inventory.tablet_receive', 'inventory', 'Take in deliveries on the stock tablet, with their own PIN', 'outlet',
       'Receive on the tablet', '{}', '{}'),
      ('inventory.tablet_count', 'inventory', 'Count stock on the stock tablet, with their own PIN', 'outlet',
       'Count on the tablet', '{}', '{}');
    insert into public.role_permissions (role_id, permission_key)
    select r.id, p.key
    from public.roles r
    cross join (values ('inventory.tablet_receive'), ('inventory.tablet_count')) p (key)
    where r.is_system and r.key in ('platform_admin', 'division_manager', 'division_staff');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. PINs and who is at the tablet
-- ---------------------------------------------------------------------------
-- Set in the cloud, and copied to a shop server with the staff accounts.
create table private.staff_pins (
  staff_member_id uuid primary key references public.staff_members (id) on delete cascade,
  pin_hash text not null,
  set_at timestamptz not null default now()
);
create trigger staff_pins_cloud_owner before insert or update or delete on private.staff_pins
  for each statement execute function private.assert_cloud_owner();

-- Wrong tries since the last right one, kept where they happen.
create table private.staff_pin_tries (
  staff_member_id uuid primary key references public.staff_members (id) on delete cascade,
  failed integer not null default 0 check (failed >= 0),
  last_failed_at timestamptz not null default now()
);

-- One person at a time. The secret lives in the tablet's own HttpOnly cookie.
create table private.tablet_sessions (
  device_id uuid primary key references public.devices (id) on delete cascade,
  staff_member_id uuid not null references public.staff_members (id) on delete cascade,
  secret_hash bytea not null,
  started_at timestamptz not null default now(),
  active_at timestamptz not null default now()
);
create index tablet_sessions_staff_idx on private.tablet_sessions (staff_member_id);

alter table private.staff_pins enable row level security;
alter table private.staff_pin_tries enable row level security;
alter table private.tablet_sessions enable row level security;
revoke all on private.staff_pins, private.staff_pin_tries, private.tablet_sessions from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Who acts
-- ---------------------------------------------------------------------------
-- Set only by private.require_tablet_person(), for its transaction.
create function private.tablet_staff_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(current_setting('makola.tablet_staff_id', true), '')::uuid;
$$;

create function private.tablet_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(current_setting('makola.tablet_id', true), '')::uuid;
$$;

create or replace function private.my_staff_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select sm.id from public.staff_members sm
     where sm.auth_user_id = (select auth.uid()) and private.is_staff_jwt()),
    private.tablet_staff_id());
$$;

-- The account behind the actor: the signed-in one, or the person at the tablet.
create function private.actor_uid()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.uid()),
                  (select sm.auth_user_id from public.staff_members sm where sm.id = private.tablet_staff_id()));
$$;

-- What a person may do at the tablet: the right they hold, and what it gives there.
create function private.tablet_grants()
returns table (permission_key text, division_location_id uuid, division_id uuid, location_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct m.gives, g.division_location_id, g.division_id, g.location_id
  from public.staff_members sm
  join public.devices d on d.id = private.tablet_id()
  cross join lateral private.staff_member_grants(sm.id) g
  join (values ('inventory.tablet_receive', 'inventory.view'),
               ('inventory.tablet_receive', 'inventory.receive'),
               ('inventory.tablet_count', 'inventory.tablet_count'),
               ('assets.check', 'assets.view'),
               ('assets.check', 'assets.check')) m (held, gives) on m.held = g.permission_key
  where sm.id = private.tablet_staff_id()
    and sm.status = 'active' and not sm.must_change_password
    and g.location_id = d.location_id;
$$;

create or replace function private.my_grants()
returns table (permission_key text, division_location_id uuid, division_id uuid, location_id uuid,
               all_divisions boolean, all_locations boolean)
language sql
stable
security definer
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
  where (not g.requires_mfa or me.mfa_ok)
    and (not exists (select 1 from here) or g.location_id = (select location_id from here))
  union all
  -- At the tablet (ADR-156): never more than its three tasks.
  select t.permission_key, t.division_location_id, t.division_id, t.location_id, false, false
  from private.tablet_grants() t
  where (select private.tablet_staff_id()) is not null;
$$;

create or replace function private.event_actor()
returns table (actor_kind public.event_actor_kind, actor_id uuid, device_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case when nullif(current_setting('makola.device_id', true), '') is not null then 'device'
         when private.tablet_staff_id() is not null then 'staff'
         when auth.uid() is null then 'system'
         when private.is_staff_jwt() then 'staff'
         else 'customer' end::public.event_actor_kind,
    coalesce(private.my_staff_id(), auth.uid()),
    coalesce(nullif(current_setting('makola.device_id', true), ''),
             nullif(current_setting('makola.pos_terminal_id', true), ''),
             nullif(current_setting('makola.tablet_id', true), ''))::uuid;
$$;

create or replace function private.audit(p_action text, p_entity_type text, p_entity_id uuid,
                                         p_before jsonb default null, p_after jsonb default null,
                                         p_division_id uuid default null, p_location_id uuid default null)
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
    when private.tablet_staff_id() is not null then 'staff'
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

create or replace function private.apply_movement(
  p_inventory_location_id uuid, p_variant_id uuid, p_quantity numeric, p_reason public.movement_reason,
  p_allow_negative boolean, p_order_item_id uuid, p_note text, p_unit_cost_cents bigint, p_supplier_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_on_hand numeric;
  v_device uuid := nullif(current_setting('makola.device_id', true), '')::uuid;
  v_uid uuid := private.actor_uid();
begin
  perform private.check_quantity(p_variant_id, abs(p_quantity));

  insert into public.inventory_movements (
    inventory_location_id, variant_id, quantity, reason, order_item_id, note, unit_cost_cents, supplier_id,
    actor_kind, actor_id
  ) values (
    p_inventory_location_id, p_variant_id, p_quantity, p_reason, p_order_item_id, p_note, p_unit_cost_cents,
    p_supplier_id,
    case when v_device is not null then 'device'
         when private.tablet_staff_id() is not null then 'staff'
         when v_uid is null then 'system'
         when private.is_staff_jwt() then 'staff'
         else 'customer' end::public.audit_actor_kind,
    coalesce(v_device, v_uid)
  )
  returning id into v_id;

  insert into public.inventory_levels as l (inventory_location_id, variant_id, on_hand)
  values (p_inventory_location_id, p_variant_id, p_quantity)
  on conflict (inventory_location_id, variant_id)
  do update set on_hand = l.on_hand + excluded.on_hand, updated_at = now()
  returning on_hand into v_on_hand;

  if v_on_hand < 0 and not p_allow_negative then
    raise exception 'MAKOLA_OUT_OF_STOCK: variant % has % left', p_variant_id, v_on_hand - p_quantity
      using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. The switch: does a finished count wait for a manager?
-- ---------------------------------------------------------------------------
alter table public.locations add column stock_counts_need_approval boolean not null default true;
grant select (stock_counts_need_approval) on public.locations to authenticated;

create function api.save_stock_count_approval(p_location_id uuid, p_required boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.locations;
begin
  if not private.can_edit_location(p_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: this setting needs settings.edit at every outlet of the location'
      using errcode = 'P0001';
  end if;
  if p_required is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose whether counts wait for a manager' using errcode = 'P0001';
  end if;
  select * into v from public.locations where id = p_location_id for update;
  if v.stock_counts_need_approval = p_required then
    return;
  end if;
  update public.locations set stock_counts_need_approval = p_required where id = v.id;
  perform private.audit('location.stock_count_approval_saved', 'location', v.id,
    jsonb_build_object('stock_counts_need_approval', v.stock_counts_need_approval),
    jsonb_build_object('stock_counts_need_approval', p_required), null, v.id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Counts
-- ---------------------------------------------------------------------------
create type public.stock_count_state as enum ('open', 'waiting', 'applied', 'discarded', 'given_up');

create table public.stock_counts (
  id uuid primary key default public.uuid_v7(),
  division_location_id uuid not null references public.division_locations (id),
  state public.stock_count_state not null default 'open',
  started_by uuid references public.staff_members (id),
  started_at timestamptz not null default now(),
  finished_by uuid references public.staff_members (id),
  finished_at timestamptz,
  -- The manager who approved or discarded it; none when counts apply at once.
  decided_by uuid references public.staff_members (id),
  decided_at timestamptz,
  owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  origin public.record_origin not null default private.deployment_origin(),
  check ((state = 'open') = (finished_at is null)),
  check (decided_at is null or state in ('applied', 'discarded'))
);
-- One open count at an outlet: everyone counting joins it.
create unique index stock_counts_open_key on public.stock_counts (division_location_id) where state = 'open';
create index stock_counts_outlet_idx on public.stock_counts (division_location_id, started_at desc);
create index stock_counts_waiting_idx on public.stock_counts (division_location_id) where state = 'waiting';
create index stock_counts_started_by_idx on public.stock_counts (started_by);
create index stock_counts_finished_by_idx on public.stock_counts (finished_by);
create index stock_counts_decided_by_idx on public.stock_counts (decided_by);
create index stock_counts_owner_site_idx on public.stock_counts (owner_site_id);

create table public.stock_count_lines (
  count_id uuid not null references public.stock_counts (id),
  variant_id uuid not null references public.product_variants (id),
  inventory_location_id uuid not null references public.inventory_locations (id),
  -- Null: counted by mistake and taken out again.
  counted numeric(12, 3) check (counted >= 0 and counted <= 99999),
  -- What the system had at that moment, so sales made before the count is approved stay right.
  on_hand numeric(12, 3) not null,
  counted_by uuid references public.staff_members (id),
  counted_at timestamptz not null default now(),
  -- What the count changed, once applied; null when a newer count of the item already stood.
  difference numeric(12, 3),
  movement_id uuid references public.inventory_movements (id),
  owner_site_id uuid default private.deployment_site_id() references public.sites (id),
  origin public.record_origin not null default private.deployment_origin(),
  primary key (count_id, variant_id)
);
create index stock_count_lines_variant_idx on public.stock_count_lines (variant_id, counted_at desc);
create index stock_count_lines_inventory_location_idx on public.stock_count_lines (inventory_location_id);
create index stock_count_lines_counted_by_idx on public.stock_count_lines (counted_by);
create index stock_count_lines_movement_idx on public.stock_count_lines (movement_id);
create index stock_count_lines_owner_site_idx on public.stock_count_lines (owner_site_id);

-- Reached only through the functions below.
alter table public.stock_counts enable row level security;
alter table public.stock_count_lines enable row level security;
revoke all on public.stock_counts, public.stock_count_lines from anon, authenticated;

create trigger stock_counts_no_delete before delete on public.stock_counts
  for each row execute function private.reject_delete();
create trigger stock_counts_owner before insert or update or delete on public.stock_counts
  for each row execute function private.assert_owner();
create trigger stock_count_lines_no_delete before delete on public.stock_count_lines
  for each row execute function private.reject_delete();
create trigger stock_count_lines_owner before insert or update or delete on public.stock_count_lines
  for each row execute function private.assert_owner();

insert into sync.ownership_rules (table_name, rule, note, down) values
  ('stock_counts', 'site', 'Counted where the stock is', 'handover'),
  ('stock_count_lines', 'site', 'Written with its count', 'handover');
create trigger stock_counts_sync_up after insert or update or delete on public.stock_counts
  for each row execute function sync.capture_up();
create trigger stock_counts_sync_down after insert or update or delete on public.stock_counts
  for each row execute function sync.capture_down();
create trigger stock_count_lines_sync_up after insert or update or delete on public.stock_count_lines
  for each row execute function sync.capture_up();
create trigger stock_count_lines_sync_down after insert or update or delete on public.stock_count_lines
  for each row execute function sync.capture_down();
select sync.guard_triggers();

-- What a count of an item changes: what was found less what the system had then. Another count
-- applied in between has already moved the stock, so its part is taken off; and when something
-- counted later already stands, this older one changes nothing (null).
create function private.stock_count_change(p public.stock_count_lines)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p.counted is null then null
    when exists (select 1 from public.stock_count_lines n
                 where n.variant_id = p.variant_id and n.inventory_location_id = p.inventory_location_id
                   and n.count_id <> p.count_id and n.counted_at > p.counted_at and n.difference is not null)
      or exists (select 1 from public.inventory_movements m
                 where m.inventory_location_id = p.inventory_location_id and m.variant_id = p.variant_id
                   and m.reason = 'count' and m.created_at > p.counted_at
                   and not exists (select 1 from public.stock_count_lines x where x.movement_id = m.id))
      then null
    else p.counted - p.on_hand - coalesce((
      select sum(m.quantity) from public.inventory_movements m
      where m.inventory_location_id = p.inventory_location_id and m.variant_id = p.variant_id
        and m.reason = 'count' and m.created_at > p.counted_at), 0)
  end;
$$;

create function private.stock_count_head(p public.stock_counts)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id, 'state', p.state, 'outlet_id', p.division_location_id, 'division', dv.code,
    'started_at', p.started_at, 'started_by', private.staff_name(p.started_by),
    'finished_at', p.finished_at, 'finished_by', private.staff_name(p.finished_by),
    'decided_at', p.decided_at, 'decided_by', private.staff_name(p.decided_by),
    'items', (select count(*) from public.stock_count_lines l where l.count_id = p.id and l.counted is not null))
  from public.division_locations dl join public.divisions dv on dv.id = dl.division_id
  where dl.id = p.division_location_id;
$$;

create function private.audit_count(p_action text, p public.stock_counts)
returns void
language sql
security definer
set search_path = ''
as $$
  select private.audit(p_action, 'stock_count', p.id, null,
                       jsonb_build_object(
                         'items', (select count(*) from public.stock_count_lines l
                                   where l.count_id = p.id and l.counted is not null),
                         'different', (select count(*) from public.stock_count_lines l
                                       where l.count_id = p.id and l.difference <> 0)),
                       dl.division_id, dl.location_id)
  from public.division_locations dl where dl.id = p.division_location_id;
$$;

-- Puts a count on the stock. Items are locked in one order, so two at once never wait for each other.
create function private.apply_stock_count(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line public.stock_count_lines;
  v_change numeric;
  v_movement uuid;
begin
  for v_line in select * from public.stock_count_lines where count_id = p_id and counted is not null order by variant_id loop
    perform private.lock_level(v_line.inventory_location_id, v_line.variant_id);
    v_change := private.stock_count_change(v_line);
    v_movement := null;
    if v_change <> 0 then
      v_movement := private.apply_movement(v_line.inventory_location_id, v_line.variant_id, v_change, 'count', true,
                                           null, 'Counted ' || trim_scale(v_line.counted));
    end if;
    update public.stock_count_lines set difference = v_change, movement_id = v_movement
    where count_id = p_id and variant_id = v_line.variant_id;
  end loop;
end;
$$;

-- The open or ended count a person may work on.
create function private.stock_count_for(p_id uuid, p_permission text, p_lock boolean default false)
returns public.stock_counts
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_counts;
begin
  if p_lock then
    select * into v from public.stock_counts where id = p_id for update;
  else
    select * into v from public.stock_counts where id = p_id;
  end if;
  if v.id is null or not (v.division_location_id = any (private.my_outlets(p_permission))) then
    raise exception 'MAKOLA_NOT_FOUND: there is no such count' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- What has been counted so far. Never the number the system expects.
create function private.stock_count_progress(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_counts := private.stock_count_for(p_id, 'inventory.tablet_count');
begin
  return private.stock_count_head(v) || jsonb_build_object('lines', coalesce((
    select jsonb_agg(jsonb_build_object('variant_id', l.variant_id, 'counted', l.counted,
                                        'counted_by', private.staff_name(l.counted_by), 'counted_at', l.counted_at)
                     order by l.counted_at desc)
    from public.stock_count_lines l where l.count_id = v.id and l.counted is not null), '[]'::jsonb));
end;
$$;

create function private.start_stock_count(p_outlet_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_counts;
begin
  if p_outlet_id is null or not (p_outlet_id = any (private.my_outlets('inventory.tablet_count'))) then
    raise exception 'MAKOLA_FORBIDDEN: counting needs inventory.tablet_count at this outlet' using errcode = 'P0001';
  end if;
  insert into public.stock_counts (division_location_id, started_by) values (p_outlet_id, private.my_staff_id())
  on conflict (division_location_id) where state = 'open' do nothing
  returning * into v;
  if v.id is not null then
    perform private.audit_count('inventory.count_started', v);
  else
    select * into v from public.stock_counts where division_location_id = p_outlet_id and state = 'open';
  end if;
  return private.stock_count_progress(v.id) || jsonb_build_object('stock', private.tablet_items(p_outlet_id));
end;
$$;

-- The items an outlet tracks, to choose from, without how many there are.
create function private.tablet_items(p_outlet_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'variant_id', v.id, 'offering_id', o.id, 'name', coalesce(o.display_name, p.name),
      'size', case when (select count(*) from public.product_variants x
                         where x.product_id = p.id and x.archived_at is null) > 1 then v.name end,
      'barcode', v.barcode, 'sku', v.sku, 'mode', o.inventory_mode, 'unit', v.unit_of_measure)
      order by coalesce(o.display_name, p.name), v.sort_order), '[]'::jsonb)
  from public.division_offerings o
  join public.products p on p.id = o.product_id and p.archived_at is null
  join public.product_variants v on v.product_id = p.id and v.archived_at is null
  join public.offering_locations ol on ol.offering_id = o.id and ol.division_location_id = p_outlet_id
  where o.inventory_mode <> 'untracked' and o.status <> 'archived' and ol.inventory_location_id is not null;
$$;

create function private.count_stock_line(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_counts;
  v_variant uuid := private.juuid(p, 'variant_id');
  v_item record;
  v_counted numeric;
  v_on_hand numeric;
begin
  perform private.assert_keys(p, array['count_id', 'variant_id', 'counted'], 'a counted item');
  v := private.stock_count_for(private.juuid(p, 'count_id'), 'inventory.tablet_count', true);
  if v.state <> 'open' then
    raise exception 'MAKOLA_INVALID_INPUT: this count has ended' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_typeof(p -> 'counted'), 'null') = 'null' then
    update public.stock_count_lines set counted = null, counted_by = private.my_staff_id(), counted_at = now()
    where count_id = v.id and variant_id = v_variant;
    return private.stock_count_progress(v.id);
  end if;
  select * into v_item from private.stock_item(v.division_location_id, v_variant, 'inventory.tablet_count');
  v_counted := private.stock_quantity(p, 'counted', 'the count');
  if v_counted < 0 or v_counted > 99999 then
    raise exception 'MAKOLA_INVALID_INPUT: a count is between 0 and 99,999' using errcode = 'P0001';
  end if;
  if v_counted > 0 then
    perform private.check_quantity(v_variant, v_counted);
  end if;
  v_on_hand := (private.lock_level(v_item.inventory_location_id, v_variant)).on_hand;
  insert into public.stock_count_lines as l (count_id, variant_id, inventory_location_id, counted, on_hand, counted_by)
  values (v.id, v_variant, v_item.inventory_location_id, v_counted, v_on_hand, private.my_staff_id())
  on conflict (count_id, variant_id) do update
  set counted = excluded.counted, on_hand = excluded.on_hand, counted_by = excluded.counted_by, counted_at = now();
  return private.stock_count_progress(v.id);
end;
$$;

create function private.end_stock_count(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_counts;
  v_how text := private.jtext(p, 'how', 20);
  v_waits boolean;
begin
  perform private.assert_keys(p, array['id', 'how'], 'ending a count');
  if v_how is null or v_how not in ('finished', 'given_up') then
    raise exception 'MAKOLA_INVALID_INPUT: how: finished or given_up' using errcode = 'P0001';
  end if;
  v := private.stock_count_for(private.juuid(p, 'id'), 'inventory.tablet_count', true);
  if v.state <> 'open' then
    raise exception 'MAKOLA_INVALID_INPUT: this count has ended' using errcode = 'P0001';
  end if;
  if v_how = 'finished' and not exists (
    select 1 from public.stock_count_lines l where l.count_id = v.id and l.counted is not null) then
    raise exception 'MAKOLA_INVALID_INPUT: nothing is counted yet' using errcode = 'P0001';
  end if;
  select l.stock_counts_need_approval into v_waits
  from public.division_locations dl join public.locations l on l.id = dl.location_id
  where dl.id = v.division_location_id;
  if v_how = 'finished' and not v_waits then
    perform private.apply_stock_count(v.id);
  end if;
  update public.stock_counts
  set state = case when v_how = 'given_up' then 'given_up' when v_waits then 'waiting' else 'applied' end
                ::public.stock_count_state,
      finished_by = private.my_staff_id(), finished_at = now()
  where id = v.id
  returning * into v;
  perform private.audit_count(case when v_how = 'given_up' then 'inventory.count_given_up'
                                   else 'inventory.count_finished' end, v);
  return private.stock_count_head(v);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. The manager's side
-- ---------------------------------------------------------------------------
create function api.stock_counts(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_outlets uuid[] := private.my_outlets('inventory.view');
begin
  perform private.assert_keys(p, array[]::text[], 'stock counts');
  if cardinality(v_outlets) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'open', coalesce((select jsonb_agg(private.stock_count_head(c) order by c.started_at desc)
                      from public.stock_counts c
                      where c.state = 'open' and c.division_location_id = any (v_outlets)), '[]'::jsonb),
    'waiting', coalesce((select jsonb_agg(private.stock_count_head(c) order by c.finished_at)
                         from public.stock_counts c
                         where c.state = 'waiting' and c.division_location_id = any (v_outlets)), '[]'::jsonb),
    'ended', coalesce((select jsonb_agg(private.stock_count_head(c) order by c.finished_at desc)
                       from public.stock_counts c
                       where c.id in (select e.id from public.stock_counts e
                                      where e.state in ('applied', 'discarded')
                                        and e.division_location_id = any (v_outlets)
                                      order by e.finished_at desc limit 30)), '[]'::jsonb));
end;
$$;

create function api.stock_count(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_counts := private.stock_count_for(p_id, 'inventory.view');
begin
  return private.stock_count_head(v) || jsonb_build_object(
    'can_decide', v.state = 'waiting' and v.division_location_id = any (private.my_outlets('inventory.adjust')),
    'lines', coalesce((
      select jsonb_agg(private.item_words(l.variant_id, v.division_location_id) || jsonb_build_object(
          'counted', l.counted, 'counted_by', private.staff_name(l.counted_by), 'counted_at', l.counted_at,
          'change', x.change, 'expected', l.counted - x.change)
        order by x.change is null, abs(x.change) desc, l.counted_at)
      from public.stock_count_lines l
      cross join lateral (select case when v.state = 'applied' then l.difference
                                      when v.state = 'discarded' then l.counted - l.on_hand
                                      else private.stock_count_change(l) end as change) x
      where l.count_id = v.id and l.counted is not null), '[]'::jsonb));
end;
$$;

create function api.decide_stock_count(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.stock_counts;
  v_how text := private.jtext(p, 'how', 20);
begin
  perform private.assert_keys(p, array['id', 'how'], 'deciding a count');
  if v_how is null or v_how not in ('approve', 'discard') then
    raise exception 'MAKOLA_INVALID_INPUT: how: approve or discard' using errcode = 'P0001';
  end if;
  v := private.stock_count_for(private.juuid(p, 'id'), 'inventory.view', true);
  if not (v.division_location_id = any (private.my_outlets('inventory.adjust'))) then
    raise exception 'MAKOLA_FORBIDDEN: this needs inventory.adjust at this outlet' using errcode = 'P0001';
  end if;
  if v.state <> 'waiting' then
    raise exception 'MAKOLA_STALE: this count was dealt with already' using errcode = 'P0001';
  end if;
  if v_how = 'approve' then
    perform private.apply_stock_count(v.id);
  end if;
  update public.stock_counts
  set state = case when v_how = 'approve' then 'applied' else 'discarded' end::public.stock_count_state,
      decided_by = private.my_staff_id(), decided_at = now()
  where id = v.id
  returning * into v;
  perform private.audit_count(case when v_how = 'approve' then 'inventory.count_approved'
                                   else 'inventory.count_discarded' end, v);
  return private.stock_count_head(v);
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. At the tablet
-- ---------------------------------------------------------------------------
-- The paired tablet itself. Rights are the person's, so it is not the acting device.
create function private.require_tablet()
returns public.devices
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.require_device('stock.station');
begin
  perform set_config('makola.device_id', '', true);
  perform set_config('makola.tablet_id', v.id::text, true);
  return v;
end;
$$;

-- Who may use the tablet of a location.
create function private.tablet_people(p_location_id uuid)
returns table (id uuid, name text, username text, has_pin boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select sm.id, sm.display_name, sm.username::text, exists (select 1 from private.staff_pins k where k.staff_member_id = sm.id)
  from public.staff_members sm
  where sm.status = 'active' and not sm.must_change_password
    -- A shop server has no account for a platform admin, who cannot use its tablet (ADR-137).
    and exists (select 1 from auth.users u where u.id = sm.auth_user_id)
    and exists (select 1 from private.staff_member_grants(sm.id) g
                where g.location_id = p_location_id
                  and g.permission_key in ('inventory.tablet_receive', 'inventory.tablet_count', 'assets.check'));
$$;

-- The person at the tablet, from its session cookie; null when it is locked. Five minutes
-- without use lock it, and twelve hours end it whatever happens.
create function private.tablet_person(p_device_id uuid, p_touch boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret text := private.request_header('x-makola-tablet-session');
  v_staff uuid;
begin
  if v_secret is null or char_length(v_secret) <> 43 then
    return null;
  end if;
  select s.staff_member_id into v_staff from private.tablet_sessions s
  where s.device_id = p_device_id and s.secret_hash = extensions.digest(v_secret, 'sha256')
    and s.active_at > now() - interval '5 minutes' and s.started_at > now() - interval '12 hours';
  if v_staff is not null and p_touch then
    update private.tablet_sessions set active_at = now()
    where device_id = p_device_id and active_at < now() - interval '10 seconds';
  end if;
  return v_staff;
end;
$$;

-- Before anyone signs in: whose tablet it is and who may use it.
create function api.tablet_state()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.require_tablet();
  v_person uuid := private.tablet_person(v.id, false);
begin
  return jsonb_build_object(
    'name', v.name,
    'color', (select s.admin_color from public.platform_settings s limit 1),
    'time_zone', (select l.timezone from public.locations l where l.id = v.location_id),
    'rotate_due', v.rotate_requested_at is not null or v.token_rotated_at < now() - interval '30 days',
    'person', (select jsonb_build_object('id', x.id, 'name', x.name)
               from private.tablet_people(v.location_id) x where x.id = v_person),
    -- The username stays on the server, which signs the person in once to set their PIN.
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'username', x.username,
                                                            'has_pin', x.has_pin)
                                         order by lower(x.name), x.id)
                        from private.tablet_people(v.location_id) x), '[]'::jsonb));
end;
$$;

-- Answers rather than raises, so a wrong try is counted. Five wrong tries wait 15 minutes; ten in
-- a row need a new PIN, which needs the person's password.
create function api.tablet_unlock(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.require_tablet();
  v_staff uuid := private.juuid(p, 'staff_id');
  v_pin text := private.jtext(p, 'pin', 10);
  v_key private.staff_pins;
  v_tries private.staff_pin_tries;
  v_failed integer;
  v_secret text;
begin
  perform private.assert_keys(p, array['staff_id', 'pin'], 'a PIN');
  -- One try at a time for a person, so a burst cannot pass the count below.
  perform pg_advisory_xact_lock(hashtextextended('makola.tablet_pin:' || coalesce(v_staff::text, ''), 0));
  if not exists (select 1 from private.tablet_people(v.location_id) x where x.id = v_staff) then
    return jsonb_build_object('ok', false, 'error', 'unknown');
  end if;
  select * into v_key from private.staff_pins where staff_member_id = v_staff;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'new_pin');
  end if;
  select * into v_tries from private.staff_pin_tries where staff_member_id = v_staff;
  -- A PIN set since then starts afresh.
  v_failed := case when v_tries.last_failed_at >= v_key.set_at then v_tries.failed else 0 end;
  if v_failed >= 10 then
    return jsonb_build_object('ok', false, 'error', 'new_pin');
  end if;
  if v_failed >= 5 and v_tries.last_failed_at > now() - interval '15 minutes' then
    return jsonb_build_object('ok', false, 'error', 'wait');
  end if;
  if v_pin is null or v_key.pin_hash <> extensions.crypt(v_pin, v_key.pin_hash) then
    insert into private.staff_pin_tries (staff_member_id, failed) values (v_staff, v_failed + 1)
    on conflict (staff_member_id) do update set failed = excluded.failed, last_failed_at = now();
    if v_failed + 1 in (5, 10) then
      perform private.audit('staff.tablet_pin_locked', 'staff_member', v_staff, null,
                            jsonb_build_object('wrong_tries', v_failed + 1), null, v.location_id);
    end if;
    return jsonb_build_object('ok', false, 'error',
      case when v_failed + 1 >= 10 then 'new_pin' when v_failed + 1 >= 5 then 'wait' else 'wrong' end);
  end if;
  delete from private.staff_pin_tries where staff_member_id = v_staff;
  v_secret := private.new_device_token();
  insert into private.tablet_sessions (device_id, staff_member_id, secret_hash)
  values (v.id, v_staff, extensions.digest(v_secret, 'sha256'))
  on conflict (device_id) do update
  set staff_member_id = excluded.staff_member_id, secret_hash = excluded.secret_hash,
      started_at = now(), active_at = now();
  perform set_config('makola.tablet_staff_id', v_staff::text, true);
  perform private.audit('staff.tablet_opened', 'staff_member', v_staff, null, jsonb_build_object('tablet', v.name),
                        null, v.location_id);
  return jsonb_build_object('ok', true, 'secret', v_secret);
end;
$$;

create function api.tablet_lock()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.require_tablet();
begin
  delete from private.tablet_sessions where device_id = v.id;
end;
$$;

-- Everything a person does at the tablet. This list is the whole of it: each task calls the same
-- function Admin does, which checks the person's right as private.my_grants() gives it here.
create function api.tablet_call(p_call text, p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.devices := private.require_tablet();
  v_staff uuid;
  v_outlets uuid[];
begin
  -- Lists read again by themselves do not keep the tablet open.
  v_staff := private.tablet_person(v.id, coalesce(p_call, '') not in ('count', 'room_check'));
  if v_staff is null or not exists (select 1 from private.tablet_people(v.location_id) x where x.id = v_staff) then
    raise exception 'MAKOLA_TABLET_LOCKED: enter your PIN' using errcode = 'P0001';
  end if;
  perform set_config('makola.tablet_staff_id', v_staff::text, true);

  case p_call
    when 'stay' then
      return '{}'::jsonb;
    when 'home' then
      return jsonb_build_object(
        'receive', cardinality(private.my_outlets('inventory.receive')) > 0,
        'count', coalesce((
          select jsonb_agg(jsonb_build_object(
              'outlet_id', dl.id, 'division', dv.code,
              'open', (select private.stock_count_head(c) from public.stock_counts c
                       where c.division_location_id = dl.id and c.state = 'open')) order by dv.code)
          from public.division_locations dl join public.divisions dv on dv.id = dl.division_id
          where dl.is_active and dl.id = any (private.my_outlets('inventory.tablet_count'))), '[]'::jsonb),
        'rooms', case when private.asset_can(v.location_id, 'assets.check') then coalesce((
          select jsonb_agg(jsonb_build_object(
              'id', pl.id, 'name', pl.name,
              'open', (select private.asset_check_head(c) from public.asset_checks c
                       where c.place_id = pl.id and c.state = 'open')) order by lower(pl.name))
          from public.places pl
          where pl.location_id = v.location_id and pl.is_active), '[]'::jsonb) end);
    -- Deliveries
    when 'receiving' then
      v_outlets := private.my_outlets('inventory.receive');
      if cardinality(v_outlets) = 0 then
        raise exception 'MAKOLA_FORBIDDEN: a delivery needs inventory.receive' using errcode = 'P0001';
      end if;
      return jsonb_build_object(
        'outlets', (select jsonb_agg(jsonb_build_object(
                        'outlet_id', dl.id, 'division', dv.code, 'items', private.tablet_items(dl.id),
                        'orders', api.expected_orders(dl.id)) order by dv.code)
                    from public.division_locations dl join public.divisions dv on dv.id = dl.division_id
                    where dl.id = any (v_outlets)),
        'suppliers', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by lower(s.name))
                               from public.suppliers s where s.is_active), '[]'::jsonb));
    when 'may_receive' then
      return to_jsonb(coalesce(private.juuid(p, 'outlet_id') = any (private.my_outlets('inventory.receive')), false));
    when 'receive' then
      return api.receive_delivery(p);
    -- Counts
    when 'start_count' then
      return private.start_stock_count(private.juuid(p, 'outlet_id'));
    when 'count' then
      return private.stock_count_progress(private.juuid(p, 'id'));
    when 'count_item' then
      return private.count_stock_line(p);
    when 'end_count' then
      return private.end_stock_count(p);
    -- Room checks
    when 'start_room_check' then
      return api.start_asset_check(private.juuid(p, 'place_id'));
    when 'room_check' then
      return api.asset_check(private.juuid(p, 'id'));
    when 'scan_room_check' then
      return api.scan_asset_check(p);
    when 'count_room_check' then
      return api.count_asset_check(p);
    when 'end_room_check' then
      return api.end_asset_check(p);
    else
      raise exception 'MAKOLA_FORBIDDEN: the tablet cannot do that' using errcode = 'P0001';
  end case;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Setting and removing a PIN
-- ---------------------------------------------------------------------------
-- For the server alone, which has just checked the person's password.
create function api.set_tablet_pin(p_auth_user_id uuid, p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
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
  insert into private.staff_pins (staff_member_id, pin_hash)
  values (v_staff, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)))
  on conflict (staff_member_id) do update set pin_hash = excluded.pin_hash, set_at = now();
  delete from private.staff_pin_tries where staff_member_id = v_staff;
  delete from private.tablet_sessions where staff_member_id = v_staff;
  perform private.audit('staff.tablet_pin_set', 'staff_member', v_staff);
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Adding the tablet, and PINs on a shop server
-- ---------------------------------------------------------------------------
create or replace function api.create_device(p_kind public.device_kind, p_location_id uuid,
                                             p_division_location_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.require_display_manager(p_location_id, p_division_location_id, p_kind);
  v_name text := btrim(coalesce(p_name, ''));
  v_device public.devices;
begin
  if p_kind is null or p_kind not in ('kds_display', 'pos_terminal', 'stock_tablet') then
    raise exception 'MAKOLA_INVALID_INPUT: only Kitchen displays, POS terminals and stock tablets can be added for now'
      using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 60 then
    raise exception 'MAKOLA_INVALID_INPUT: give the device a name of up to 60 characters' using errcode = 'P0001';
  end if;

  if p_kind in ('pos_terminal', 'stock_tablet') then
    if p_division_location_id is not null then
      raise exception 'MAKOLA_INVALID_INPUT: a % serves the whole location',
        case when p_kind = 'pos_terminal' then 'POS terminal' else 'stock tablet' end using errcode = 'P0001';
    end if;
    insert into public.devices (kind, location_id, name, capabilities, created_by)
    values (p_kind, p_location_id, v_name,
            case when p_kind = 'pos_terminal' then '{pos.station}' else '{stock.station}' end::public.device_capability[],
            v_staff)
    returning * into v_device;
  else
    if not exists (select 1 from public.division_locations
                   where id = p_division_location_id and location_id = p_location_id and is_active) then
      raise exception 'MAKOLA_INVALID_INPUT: choose an outlet of this location' using errcode = 'P0001';
    end if;
    insert into public.devices (kind, location_id, division_location_id, name, capabilities, created_by)
    values (p_kind, p_location_id, p_division_location_id, v_name, '{kds.view,kds.transition}', v_staff)
    returning * into v_device;
    insert into public.kds_screens (division_location_id, name, device_id)
    values (p_division_location_id, v_name, v_device.id);
  end if;

  perform private.audit('device.created', 'device', v_device.id, null,
                        jsonb_build_object('kind', p_kind, 'name', v_name, 'outlet', p_division_location_id),
                        null, p_location_id);
  return jsonb_build_object('device_id', v_device.id) || private.issue_pairing_code(v_device.id);
end;
$$;

create or replace function private.staff_auth_rows(p_location_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with staff as (select auth_user_id as id from private.site_staff_users(p_location_id))
  select jsonb_build_object(
    'users', coalesce((select jsonb_agg(to_jsonb(u) || jsonb_build_object(
                                 'confirmation_token', '', 'recovery_token', '', 'email_change_token_new', '',
                                 'email_change_token_current', '', 'reauthentication_token', '',
                                 'phone_change_token', '', 'email_change', '', 'phone_change', '')
                               order by u.id)
                       from auth.users u where u.id in (select id from staff)), '[]'),
    'identities', coalesce((select jsonb_agg(to_jsonb(i) order by i.id) from auth.identities i
                            where i.user_id in (select id from staff)), '[]'),
    'factors', coalesce((select jsonb_agg(to_jsonb(f) order by f.id) from auth.mfa_factors f
                         where f.user_id in (select id from staff) and f.status = 'verified'), '[]'),
    'profiles', coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from public.profiles p
                          where p.id in (select id from staff)), '[]'),
    -- For the stock tablet (ADR-156).
    'pins', coalesce((select jsonb_agg(to_jsonb(k) order by k.staff_member_id) from private.staff_pins k
                      join public.staff_members sm on sm.id = k.staff_member_id
                      where sm.auth_user_id in (select id from staff)), '[]'));
$$;

create or replace function sync.apply_staff_auth(p jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_users uuid[];
begin
  if current_setting('session_replication_role') <> 'replica' then
    raise exception 'MAKOLA_FORBIDDEN: apply staff accounts with session_replication_role = replica' using errcode = 'P0001';
  end if;
  select coalesce(array_agg((u ->> 'id')::uuid), '{}') into v_users from jsonb_array_elements(p -> 'users') u;
  delete from auth.mfa_factors where user_id <> all (v_users)
    or id not in (select (f ->> 'id')::uuid from jsonb_array_elements(p -> 'factors') f);
  delete from auth.identities where user_id <> all (v_users)
    or id not in (select (i ->> 'id')::uuid from jsonb_array_elements(p -> 'identities') i);
  delete from auth.sessions where user_id <> all (v_users);
  delete from auth.users where id <> all (v_users);
  for v_row in select value from jsonb_array_elements(p -> 'users') loop
    perform sync.apply_row('auth.users'::regclass, 'upsert', v_row);
  end loop;
  for v_row in select value from jsonb_array_elements(p -> 'identities') loop
    perform sync.apply_row('auth.identities'::regclass, 'upsert', v_row);
  end loop;
  for v_row in select value from jsonb_array_elements(p -> 'factors') loop
    perform sync.apply_row('auth.mfa_factors'::regclass, 'upsert', v_row);
  end loop;
  for v_row in select value from jsonb_array_elements(p -> 'profiles') loop
    perform sync.apply_row('public.profiles'::regclass, 'upsert', v_row);
  end loop;
  -- A cloud from before the stock tablet sends none.
  if p ? 'pins' then
    delete from private.staff_pins
    where staff_member_id not in (select (k ->> 'staff_member_id')::uuid from jsonb_array_elements(p -> 'pins') k);
    for v_row in select value from jsonb_array_elements(p -> 'pins') loop
      perform sync.apply_row('private.staff_pins'::regclass, 'upsert', v_row);
    end loop;
  end if;
  insert into sync.cursor (source, last_seq, updated_at) values ('staff_auth', 0, now())
  on conflict (source) do update set updated_at = now();
  return cardinality(v_users);
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Who may call what
-- ---------------------------------------------------------------------------
revoke all on function
  private.tablet_staff_id(), private.tablet_id(), private.actor_uid(), private.tablet_grants(),
  private.stock_count_change(public.stock_count_lines), private.stock_count_head(public.stock_counts),
  private.audit_count(text, public.stock_counts), private.apply_stock_count(uuid),
  private.stock_count_for(uuid, text, boolean), private.stock_count_progress(uuid), private.start_stock_count(uuid),
  private.tablet_items(uuid), private.count_stock_line(jsonb), private.end_stock_count(jsonb),
  private.require_tablet(), private.tablet_people(uuid), private.tablet_person(uuid, boolean)
  from public, anon, authenticated;
revoke all on function
  api.save_stock_count_approval(uuid, boolean), api.stock_counts(jsonb), api.stock_count(uuid),
  api.decide_stock_count(jsonb), api.tablet_state(), api.tablet_unlock(jsonb), api.tablet_lock(),
  api.tablet_call(text, jsonb), api.set_tablet_pin(uuid, text)
  from public, anon, authenticated;
grant execute on function
  api.save_stock_count_approval(uuid, boolean), api.stock_counts(jsonb), api.stock_count(uuid),
  api.decide_stock_count(jsonb)
  to authenticated;
-- The tablet, with its device token.
grant execute on function
  api.tablet_state(), api.tablet_unlock(jsonb), api.tablet_lock(), api.tablet_call(text, jsonb)
  to anon;
grant execute on function api.set_tablet_pin(uuid, text) to service_role;
