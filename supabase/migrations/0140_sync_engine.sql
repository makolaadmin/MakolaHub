-- 0140: the sync engine (Phase L milestone L3; ADR-133, which simplifies ADR-045).
-- The same migration runs in the cloud and on every Local Operations Server; which
-- half acts depends on private.deployment (null site = the cloud).
--
--   up    a site's own rows: a row trigger copies every change into sync.outbox, in
--         the change's transaction; the agent uploads them in order to
--         api.sync_ingest, which applies them as the site wrote them.
--   down  rows a site needs from the cloud: a row trigger writes sync.change_log for
--         each site, numbered when the site pulls (api.sync_pull), so a row
--         committed late is never skipped; the agent applies them in that order.
--   staff sign-in: the staff accounts (password hashes, TOTP factors) are copied
--         whole when they change (api.sync_staff_auth).
--
-- Applying copied rows never re-runs side effects (points, rate limits, edit
-- locks): every other trigger on a replicated table is skipped while
-- makola.sync_apply is set (sync.guard_triggers). Online orders at a location
-- whose site is active are handed to the site when released to the kitchen.
-- With no site registered, the cloud behaves exactly as before.

-- ---------------------------------------------------------------------------
-- 1. Flags and guards
-- ---------------------------------------------------------------------------

-- 'on': applying a site's rows in the cloud, or the cloud's rows at a site.
-- 'handover': the cloud giving an online order to a site (its rows still go down).
create or replace function private.sync_applying()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('makola.sync_apply', true), '') in ('on', 'handover');
$$;

-- As in 0046, except that a site keeps its own queue of customer emails: they are
-- forwarded to the cloud, which sends them (ADR-133).
create or replace function private.assert_cloud_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.deployment_site_id() is not null and not private.sync_applying()
     and tg_table_name <> 'notification_outbox' then
    raise exception 'MAKOLA_NOT_OWNER: % is owned by the cloud; change it in the online Admin', tg_table_name
      using errcode = 'P0001';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. What goes down to a site
-- ---------------------------------------------------------------------------

-- all       every change made in the cloud (for a site-owned table: rows owned by the cloud)
-- handover  only rows handed to the site, and the cloud's rows of an order it holds
-- none      never
alter table sync.ownership_rules
  add column down text not null default 'none' check (down in ('all', 'handover', 'none'));
update sync.ownership_rules set down = case rule when 'cloud' then 'all' when 'site' then 'handover' else 'none' end;
update sync.ownership_rules set down = 'none'
where table_name in ('review_flags', 'payment_disputes', 'bank_deposits', 'allocation_reservations',
                     'profiles');  -- profiles travel with the staff accounts (api.sync_staff_auth)
-- Points earned online and expired in the cloud count at the till too.
update sync.ownership_rules set down = 'all' where table_name = 'reward_ledger';

-- A customer created at the till belongs to the site until the cloud receives it,
-- then to the cloud (ADR-133: adopted on arrival).
update sync.ownership_rules
set rule = 'site', down = 'all',
    note = 'Cloud-owned; one created at a site''s till is the site''s until the cloud adopts it (ADR-133)'
where table_name = 'customers';
alter table public.customers
  add column owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  add column origin public.record_origin not null default private.deployment_origin();
create index customers_owner_site_idx on public.customers (owner_site_id);
comment on column public.customers.owner_site_id is
  'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-133)';
comment on column public.customers.origin is 'Where the row was made; never changes';
drop trigger customers_cloud_owner on public.customers;
create trigger customers_owner before insert or update or delete on public.customers
  for each row execute function private.assert_owner();

-- ---------------------------------------------------------------------------
-- 3. Sites: the server's device and its progress
-- ---------------------------------------------------------------------------

alter table public.sites
  add column device_id uuid unique references public.devices (id),
  add column software_version text check (char_length(software_version) <= 40),
  add column last_upload_at timestamptz,
  add column last_pull_at timestamptz,
  add column pulled_pos bigint not null default 0;
comment on column public.sites.device_id is 'The site_server device the Local Operations Server signs in as (ADR-133)';
comment on column public.sites.pulled_pos is 'How far the site has applied its change log';

-- ---------------------------------------------------------------------------
-- 4. Numbering
-- ---------------------------------------------------------------------------

-- The outbox is numbered as rows are written, with no lock: the agent uploads only
-- committed rows, in this order, so a parent always goes before its children.
-- (sync.site_sequences from 0046 is not used.)
create sequence sync.outbox_seq;
create index outbox_aggregate_idx on sync.outbox (aggregate_type, aggregate_id);

-- The change log is numbered twice: seq as rows are written, pos when a site pulls
-- (sync.position), so a row committed after a later one is never skipped.
create sequence sync.change_seq;
alter table sync.change_log add column pos bigint;
create unique index change_log_pos_idx on sync.change_log (site_id, pos);
create index change_log_unpositioned_idx on sync.change_log (site_id, seq) where pos is null;

-- ---------------------------------------------------------------------------
-- 5. Rows as data
-- ---------------------------------------------------------------------------

-- Columns that can be written (generated columns are left out).
create function sync.columns_of(p_table regclass)
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(a.attname::text order by a.attnum), '{}')
  from pg_catalog.pg_attribute a
  where a.attrelid = p_table and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
$$;

create function sync.key_of(p_table regclass)
returns text[]
language sql
stable
set search_path = ''
as $$
  select coalesce(array_agg(a.attname::text order by k.ord), '{}')
  from pg_catalog.pg_index i
  cross join lateral unnest(i.indkey) with ordinality k(attnum, ord)
  join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
  where i.indrelid = p_table and i.indisprimary;
$$;

-- One uuid per row: its id, or a hash of a composite key.
create function sync.row_key(p_table regclass, p_row jsonb)
returns uuid
language sql
stable
set search_path = ''
as $$
  select case
    when cardinality(k) = 1 and (p_row ->> k[1]) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (p_row ->> k[1])::uuid
    else md5((select jsonb_object_agg(c, p_row -> c) from unnest(k) c)::text)::uuid
  end
  from (select sync.key_of(p_table) as k) x;
$$;

-- Writes a row exactly as its owner wrote it (or removes it). Callers set
-- makola.sync_apply first, or run with session_replication_role = replica.
create function sync.apply_row(p_table regclass, p_op text, p_row jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cols text[] := sync.columns_of(p_table);
  v_key text[] := sync.key_of(p_table);
  v_list text;
  v_keys text;
  v_set text;
begin
  if cardinality(v_key) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: % has no primary key', p_table using errcode = 'P0001';
  end if;
  select string_agg(format('%I', c), ', ') into v_keys from unnest(v_key) c;
  if p_op = 'delete' then
    execute format('delete from %s t where (%s) = (select %s from jsonb_populate_record(null::%s, $1))',
                   p_table, (select string_agg(format('t.%I', c), ', ') from unnest(v_key) c), v_keys, p_table)
    using p_row;
    return;
  end if;
  if p_op not in ('insert', 'update', 'upsert') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown operation %', p_op using errcode = 'P0001';
  end if;
  select string_agg(format('%I', c), ', ') into v_list from unnest(v_cols) c;
  select string_agg(format('%1$I = excluded.%1$I', c), ', ') into v_set from unnest(v_cols) c where c <> all (v_key);
  execute format('insert into %1$s (%2$s) overriding system value select %2$s from jsonb_populate_record(null::%1$s, $1)
                  on conflict (%3$s) do %4$s',
                 p_table, v_list, v_keys, case when v_set is null then 'nothing' else 'update set ' || v_set end)
  using p_row;
end;
$$;

-- What a site receives of a row (null: nothing). Customer accounts stay in the
-- cloud: a site keeps the contact record without its sign-in link.
create function sync.down_payload(p_table regclass, p_row jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select case p_table
    when 'public.customers'::regclass then p_row || jsonb_build_object('auth_user_id', null)
    else p_row
  end;
$$;

create function sync.log_row(p_site_id uuid, p_table regclass, p_op text, p_row jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := sync.down_payload(p_table, p_row);
  v_seq bigint;
begin
  if v_payload is null then
    return;
  end if;
  v_seq := nextval('sync.change_seq');
  insert into sync.change_log (site_id, seq, entity, entity_id, version, op, payload)
  values (p_site_id, v_seq, (select c.relname::text from pg_catalog.pg_class c where c.oid = p_table),
          sync.row_key(p_table, p_row), v_seq, case when p_op = 'delete' then 'delete' else 'upsert' end, v_payload);
end;
$$;

-- The sites a cloud change goes to.
create function sync.down_sites(p_table text, p_row jsonb)
returns uuid[]
language plpgsql
stable
security definer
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
  -- A site-owned table: a row the cloud handed over goes to its site.
  if p_row ->> 'owner_site_id' is not null then
    return array[(p_row ->> 'owner_site_id')::uuid];
  end if;
  if v_rule.down = 'all' then
    return v_all;
  end if;
  -- The cloud's own rows of an order a site holds (card payments, their refunds).
  if p_row ? 'order_id' then
    return (select coalesce(array_agg(o.owner_site_id), '{}') from public.orders o
            where o.id = (p_row ->> 'order_id')::uuid and o.owner_site_id is not null);
  end if;
  return '{}';
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Capture
-- ---------------------------------------------------------------------------

-- Up: at a site, every change to a row it owns, in the change's own transaction.
create function sync.capture_up()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_site uuid := private.deployment_site_id();
  v_row jsonb;
  v_id uuid;
  v_version integer;
begin
  if v_site is null or private.sync_applying() then
    return null;
  end if;
  v_row := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  -- Customer emails queued at a site carry no owner: they are all forwarded.
  if tg_table_name <> 'notification_outbox' and v_row ->> 'owner_site_id' is distinct from v_site::text then
    return null;
  end if;
  v_id := sync.row_key(tg_relid::regclass, v_row);
  select coalesce(max(aggregate_version), 0) + 1 into v_version
  from sync.outbox where aggregate_type = tg_table_name and aggregate_id = v_id;
  insert into sync.outbox (site_id, seq, aggregate_type, aggregate_id, aggregate_version, event_type, payload,
                           payload_hash, actor)
  values (v_site, nextval('sync.outbox_seq'), tg_table_name, v_id, v_version, lower(tg_op), v_row,
          extensions.digest(v_row::text, 'sha256'),
          coalesce((select to_jsonb(a) from private.event_actor() a), '{}'));
  return null;
end;
$$;

-- Down: in the cloud, every change a site needs, once per site.
create function sync.capture_down()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_site uuid;
begin
  if private.deployment_site_id() is not null
     or coalesce(current_setting('makola.sync_apply', true), '') = 'on'
     or not exists (select 1 from public.sites where status in ('provisioning', 'active')) then
    return null;
  end if;
  v_row := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  -- A site's own progress (contact times, cursor) is the cloud's bookkeeping, not news.
  if tg_table_name = 'sites' and tg_op = 'UPDATE'
     and v_row - array['last_contact_at', 'last_upload_at', 'last_pull_at', 'pulled_pos', 'software_version', 'updated_at']
       = to_jsonb(old) - array['last_contact_at', 'last_upload_at', 'last_pull_at', 'pulled_pos', 'software_version',
                               'updated_at'] then
    return null;
  end if;
  foreach v_site in array sync.down_sites(tg_table_name, v_row) loop
    perform sync.log_row(v_site, tg_relid::regclass, lower(tg_op), v_row);
  end loop;
  return null;
end;
$$;

do $$
declare
  r record;
begin
  for r in select table_name, rule, down from sync.ownership_rules order by table_name loop
    if to_regclass('public.' || r.table_name) is null then
      continue;
    end if;
    if r.rule = 'site' then
      execute format('create trigger %I after insert or update or delete on public.%I
                        for each row execute function sync.capture_up()', r.table_name || '_sync_up', r.table_name);
    end if;
    if r.rule in ('site', 'cloud') and r.down <> 'none' then
      execute format('create trigger %I after insert or update or delete on public.%I
                        for each row execute function sync.capture_down()', r.table_name || '_sync_down', r.table_name);
    end if;
  end loop;
end;
$$;

-- Customer emails a site queues go to the cloud too.
create trigger notification_outbox_sync_up after insert or update on public.notification_outbox
  for each row execute function sync.capture_up();

-- ---------------------------------------------------------------------------
-- 7. Copied rows never re-run side effects
-- ---------------------------------------------------------------------------

-- Adds "when not private.sync_applying()" to every trigger on a replicated table,
-- except the owner guards and the capture triggers. Idempotent: a migration that
-- adds a table or a trigger ends with `select sync.guard_triggers();`
-- (00_schema_rules checks it).
create function sync.guard_triggers()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_def text;
  v_count integer := 0;
begin
  for r in
    select t.tgname, c.relname, pg_catalog.pg_get_triggerdef(t.oid) as def
    from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    join sync.ownership_rules o on o.table_name = c.relname
    where c.relnamespace = 'public'::regnamespace and not t.tgisinternal
      and o.rule in ('site', 'cloud', 'cloud_only')
      and t.tgfoid not in ('private.assert_owner'::regproc, 'private.assert_cloud_owner'::regproc,
                           'sync.capture_up'::regproc, 'sync.capture_down'::regproc)
      and pg_catalog.pg_get_triggerdef(t.oid) !~ 'sync_applying'
    order by c.relname, t.tgname
  loop
    if r.def ~ ' WHEN \(' then
      v_def := regexp_replace(r.def, ' WHEN \((.*)\) EXECUTE FUNCTION ',
                              ' WHEN ((NOT private.sync_applying()) AND (\1)) EXECUTE FUNCTION ');
    else
      v_def := regexp_replace(r.def, ' EXECUTE FUNCTION ', ' WHEN (NOT private.sync_applying()) EXECUTE FUNCTION ');
    end if;
    execute format('drop trigger %I on public.%I', r.tgname, r.relname);
    execute v_def;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Online orders at a site's location
-- ---------------------------------------------------------------------------

-- The site a location has cut over to (status active), if any.
create function sync.active_site(p_location_id uuid)
returns public.sites
language sql
stable
security definer
set search_path = ''
as $$
  select s.* from public.sites s where s.location_id = p_location_id and s.status = 'active';
$$;

-- Gives a released online order to the site: from now on the site is its only
-- writer, as for its own till orders. A card payment stays the cloud's (Stripe
-- talks to the cloud) and goes down read-only.
create function sync.hand_over_order(p_order_id uuid, p_site_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_previous text := coalesce(current_setting('makola.sync_apply', true), '');
begin
  perform set_config('makola.sync_apply', 'handover', true);
  update public.orders set owner_site_id = p_site_id where id = p_order_id and owner_site_id is null;
  update public.fulfillment_groups set owner_site_id = p_site_id where order_id = p_order_id and owner_site_id is null;
  update public.order_items i set owner_site_id = p_site_id
  from public.fulfillment_groups g
  where g.id = i.fulfillment_group_id and g.order_id = p_order_id and i.owner_site_id is null;
  update public.order_item_modifiers m set owner_site_id = p_site_id
  from public.order_items i join public.fulfillment_groups g on g.id = i.fulfillment_group_id
  where m.order_item_id = i.id and g.order_id = p_order_id and m.owner_site_id is null;
  update public.order_events set owner_site_id = p_site_id where order_id = p_order_id and owner_site_id is null;
  update public.order_savings set owner_site_id = p_site_id where order_id = p_order_id and owner_site_id is null;
  update public.payments set owner_site_id = p_site_id
  where order_id = p_order_id and method <> 'card_online' and owner_site_id is null;
  -- The sale came out of the site's stock: its ledger holds it (ADR-046).
  update public.inventory_movements m set owner_site_id = p_site_id
  from public.order_items i join public.fulfillment_groups g on g.id = i.fulfillment_group_id
  where m.order_item_id = i.id and g.order_id = p_order_id and m.owner_site_id is null;
  perform sync.log_row(p_site_id, 'public.payments'::regclass, 'upsert', to_jsonb(p))
  from public.payments p where p.order_id = p_order_id and p.owner_site_id is null;
  perform set_config('makola.sync_apply', v_previous, true);
end;
$$;

-- At commit: an online order is handed over once nothing waits for its card.
create function sync.hand_over_when_released()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_site public.sites;
begin
  if private.deployment_site_id() is not null then
    return null;
  end if;
  select * into v_order from public.orders
  where id = (to_jsonb(new) ->> case when tg_table_name = 'orders' then 'id' else 'order_id' end)::uuid;
  if v_order.id is null or v_order.owner_site_id is not null or v_order.channel <> 'online' then
    return null;
  end if;
  v_site := sync.active_site(v_order.location_id);
  if v_site.id is null or exists (select 1 from public.fulfillment_groups
                                  where order_id = v_order.id and status = 'held' and hold_reason = 'awaiting_payment') then
    return null;
  end if;
  perform sync.hand_over_order(v_order.id, v_site.id);
  return null;
end;
$$;

create constraint trigger orders_hand_over after insert on public.orders
  deferrable initially deferred for each row execute function sync.hand_over_when_released();
create constraint trigger fulfillment_groups_hand_over after update of status on public.fulfillment_groups
  deferrable initially deferred for each row execute function sync.hand_over_when_released();

-- In the cloud, a cut-over location takes only online orders, and only while its
-- site is in touch: a customer must never order what the kitchen cannot see
-- (OFFLINE_FIRST §6.4).
create function sync.check_order_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_site public.sites;
begin
  if private.deployment_site_id() is not null then
    return new;
  end if;
  v_site := sync.active_site(new.location_id);
  if v_site.id is null then
    return new;
  end if;
  if new.channel <> 'online' then
    raise exception 'MAKOLA_FORBIDDEN: this location runs on its own server now; use the till there'
      using errcode = 'P0001';
  end if;
  if v_site.last_contact_at is null or v_site.last_contact_at < now() - interval '2 minutes' then
    raise exception 'MAKOLA_OUTLET_CLOSED: online ordering at this shop is paused for a few minutes'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger orders_site_location before insert on public.orders
  for each row execute function sync.check_order_location();

-- ---------------------------------------------------------------------------
-- 9. Each deployment works only its own rows
-- ---------------------------------------------------------------------------

-- Whether this deployment may change an order.
create function private.owns_order(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.orders o where o.id = p_order_id
                 and o.owner_site_id is not distinct from private.deployment_site_id());
$$;

-- As in 0078: only the order's owner recomputes its status.
create or replace function private.refresh_order_status(p_order_id uuid)
returns public.order_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.order_status;
begin
  if not private.owns_order(p_order_id) then
    return (select status from public.orders where id = p_order_id);
  end if;
  select private.derive_order_status(array_agg(g.status), array_agg(g.hold_reason)) into v_status
  from public.fulfillment_groups g where g.order_id = p_order_id;
  update public.orders set status = v_status where id = p_order_id and status is distinct from v_status;
  return v_status;
end;
$$;

-- As in 0119: only the order's owner recomputes what is paid. A site recomputes it
-- when the cloud's card payment or refund of the order arrives (sync.after_apply).
create or replace function private.refresh_payment_status(p_order_id uuid)
returns public.order_payment_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_paid bigint;
  v_pending boolean;
  v_refunded bigint;
  v_owed bigint;
  v_live boolean;
  v_status public.order_payment_status;
begin
  select * into v_order from public.orders where id = p_order_id;
  if v_order.payment_status = 'voided' then
    return 'voided'::public.order_payment_status;
  end if;
  if v_order.owner_site_id is distinct from private.deployment_site_id() then
    return v_order.payment_status;
  end if;
  select coalesce(sum(amount_cents) filter (where status = 'succeeded'), 0),
         coalesce(bool_or(status in ('pending', 'authorized')), false)
  into v_paid, v_pending
  from public.payments where order_id = p_order_id;
  select coalesce(sum(amount_cents), 0) into v_refunded
  from public.refunds where order_id = p_order_id and status = 'succeeded';
  v_owed := private.order_owed_cents(p_order_id);
  -- A part still to be handed over, or kept as not collected.
  v_live := exists (select 1 from public.fulfillment_groups g
                    where g.order_id = p_order_id and (g.status <> 'cancelled' or g.charge_kept));

  v_status := case
    when v_paid > 0 and v_refunded >= v_paid then 'refunded'
    when v_refunded > 0 then 'partially_refunded'
    when v_paid >= v_owed and (v_paid > 0 or not v_pending) and (v_live or v_paid > 0 or v_order.total_cents = 0)
      then 'paid'
    when v_paid > 0 then 'partially_paid'
    when v_pending then 'pending'
    else 'unpaid'
  end::public.order_payment_status;
  update public.orders set payment_status = v_status where id = p_order_id and payment_status is distinct from v_status;
  return v_status;
end;
$$;

-- The minute jobs below: as before, except each touches only the parts this
-- deployment owns (the cloud its own, a site its own and those handed to it).

create or replace function private.alert_missed_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.notification_outbox (kind, recipient, dedupe_key, order_id, fulfillment_group_id, payload)
  select 'kitchen_missed_order', sm.contact_email::text, 'kitchen_missed:' || g.id || ':' || sm.id,
         g.order_id, g.id, jsonb_build_object('alert_minutes', dl.kds_alert_minutes)
  from public.fulfillment_groups g
  join public.division_locations dl on dl.id = g.division_location_id and dl.kds_alert_minutes is not null
  join public.kitchen_alert_recipients r on r.division_location_id = dl.id
  join public.staff_members sm on sm.id = r.staff_member_id and sm.status = 'active' and sm.contact_email is not null
  where g.status = 'pending'
    and g.owner_site_id is not distinct from private.deployment_site_id()
    and coalesce(g.released_at, g.created_at) <= now() - make_interval(mins => dl.kds_alert_minutes)
    and coalesce(g.released_at, g.created_at) > now() - interval '12 hours'
  on conflict (dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function private.auto_progress()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.fulfillment_groups;
  v_pickup timestamptz;
  v_paid timestamptz;
  v_ready_due timestamptz;
  v_count integer := 0;
begin
  for v in
    select g.* from public.fulfillment_groups g
    join public.division_locations dl on dl.id = g.division_location_id
    join public.orders o on o.id = g.order_id
    where dl.auto_progress
      and g.status in ('pending', 'accepted', 'preparing', 'ready')
      and g.owner_site_id is not distinct from private.deployment_site_id()
      -- A part nobody marked collected is still watched for a till payment (0095).
      and (g.unknown_at is null or g.status = 'ready')
      and (not o.pay_online or o.paid_online_at is not null)  -- ADR-074: not before the card is paid
      -- A staff Undo means someone is watching this part: leave it to them.
      and not exists (select 1 from public.order_events e
                      where e.fulfillment_group_id = g.id and e.event_type = 'undone')
    order by g.id
    for update of g skip locked
  loop
    v_pickup := private.group_pickup_at(v);
    if v.status = 'pending' then
      v_count := v_count + private.auto_step(v, 'accepted')::integer;
    elsif v.status = 'accepted' then
      if coalesce(v.accepted_at, v.released_at, now()) <= now() - interval '5 minutes' then
        v_count := v_count + private.auto_step(v, 'preparing')::integer;
      end if;
    elsif v.status = 'preparing' then
      -- 30 minutes before the chosen time; an ASAP order at the time it was quoted.
      v_ready_due := case when v.scheduled_for is not null then v.scheduled_for - interval '30 minutes'
                          else v_pickup end;
      if now() >= v_ready_due then
        v_count := v_count + private.auto_step(v, 'ready', v.scheduled_for)::integer;
      end if;
    elsif v.method = 'pickup' then  -- ready
      -- Paid at the till (any payment but the online card): the customer was there.
      select max(coalesce(p.succeeded_at, p.created_at)) into v_paid from public.payments p
      where p.order_id = v.order_id and p.status = 'succeeded' and p.method <> 'card_online'
        and (select o.payment_status from public.orders o where o.id = v.order_id)
            in ('paid', 'partially_refunded');
      if v_paid is not null and (now() >= v_pickup or v_paid >= v.ready_at) then
        v_count := v_count + private.auto_step(v, 'completed')::integer;
      elsif v.unknown_at is null and now() >= v_pickup + interval '1 hour' then
        update public.fulfillment_groups set unknown_at = now(), version = version + 1
        where id = v.id and version = v.version;
        insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status,
                                         actor_kind, note)
        values (v.order_id, v.id, 'collection_unknown', 'ready', 'ready', 'system',
                'Not marked collected an hour after pickup');
        perform private.signal_group(v.id);
        v_count := v_count + 1;
      end if;
    end if;
  end loop;

  -- The customer's page learns at the announce time that the order is ready.
  perform private.signal_group(g.id) from public.fulfillment_groups g
  where g.status = 'ready' and g.announce_at > now() - interval '70 seconds' and g.announce_at <= now();
  return v_count;
end;
$$;

-- Points expire in the cloud only; sites receive the expiry rows.
create or replace function private.expire_reward_points()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if private.deployment_site_id() is not null then
    return 0;
  end if;
  insert into public.reward_ledger (customer_id, division_id, kind, points, reason)
  select b.customer_id, b.division_id, 'expire', -b.balance, '12 months without an order'
  from (
    select l.customer_id, l.division_id, sum(l.points) as balance
    from public.reward_ledger l
    group by l.customer_id, l.division_id
  ) b
  where b.balance > 0 and private.reward_expires_at(b.customer_id, b.division_id) <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function private.expire_uncollected()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order public.orders;
  v_group public.fulfillment_groups;
  v_due timestamptz;
  v_count integer := 0;
begin
  insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id)
  select 'pickup_reminder', o.contact_email, jsonb_build_object('order_id', o.id, 'collect_by', c.collect_by),
         'pickup_reminder:' || o.id, o.id
  from (select distinct g.order_id from public.fulfillment_groups g
        where g.status = 'ready' and g.method = 'pickup' and g.ready_at is not null
          and g.owner_site_id is not distinct from private.deployment_site_id()) w
  join public.orders o on o.id = w.order_id
  cross join lateral private.order_collection(o.id) c
  where o.contact_email is not null and now() >= c.starts_at + make_interval(mins => c.minutes) / 2
  on conflict (dedupe_key) do nothing;

  for v_order_id in
    select distinct g.order_id from public.fulfillment_groups g
    where g.status = 'ready' and g.method = 'pickup' and now() > private.collect_by(g)
      and g.owner_site_id is not distinct from private.deployment_site_id()
      and g.division_location_id not in (select dl.id from public.division_locations dl where dl.auto_progress)
  loop
    select * into v_order from public.orders where id = v_order_id for update skip locked;
    if v_order.id is null then
      continue;
    end if;
    select c.collect_by into v_due from private.order_collection(v_order_id) c;
    if v_due is null or now() <= v_due then
      continue;
    end if;

    for v_group in
      select * from public.fulfillment_groups
      where order_id = v_order_id and status = 'ready' and method = 'pickup'
        and division_location_id not in (select dl.id from public.division_locations dl where dl.auto_progress)
      order by label
      for update
    loop
      update public.fulfillment_groups set
        status = 'cancelled', version = version + 1, cancelled_at = now(), cancel_reason = 'Not collected',
        charge_kept = true
      where id = v_group.id;

      insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                       note)
      values (v_order_id, v_group.id, 'status_changed', 'ready', 'cancelled', 'system', 'Not collected');

      perform private.audit('order.not_collected', 'fulfillment_group', v_group.id,
                            jsonb_build_object('status', 'ready'),
                            jsonb_build_object('status', 'cancelled', 'collect_by', v_due),
                            v_group.division_id, v_order.location_id);
      perform private.signal_group(v_group.id);
      v_count := v_count + 1;
    end loop;

    -- Nothing more to tell the customer about this order.
    update public.notification_outbox set status = 'withdrawn'
    where order_id = v_order_id and status = 'queued' and kind in ('order_ready', 'pickup_reminder');

    -- Unpaid: the pending payment is void once nothing is left to collect. Paid stays paid.
    if not exists (select 1 from public.fulfillment_groups
                   where order_id = v_order_id and status not in ('cancelled', 'completed')) then
      update public.payments set status = 'cancelled', updated_at = now()
      where order_id = v_order_id and status = 'pending'
        and owner_site_id is not distinct from private.deployment_site_id();
    end if;
    perform private.refresh_payment_status(v_order_id);
    perform private.refresh_order_status(v_order_id);
  end loop;
  return v_count;
end;
$$;

-- As in 0059; a site also clears the emails it has forwarded (the cloud sends them).
create or replace function private.purge_old_records()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.deployment_site_id() is not null then
    delete from public.notification_outbox where created_at < now() - interval '2 days';
  else
    delete from public.notification_outbox
    where status in ('sent', 'failed', 'withdrawn') and created_at < now() - interval '90 days';
  end if;
  delete from private.device_pairing_failures where failed_at < now() - interval '1 day';
  delete from sync.audit where at < now() - interval '90 days';
end;
$$;

create or replace function private.release_due_groups()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_to public.fulfillment_status;
  v_count integer := 0;
begin
  for v in
    select g.id, g.order_id, o.channel, dl.auto_accept_online, dl.auto_accept_pos, dl.auto_progress
    from public.fulfillment_groups g
    join public.orders o on o.id = g.order_id
    join public.division_locations dl on dl.id = g.division_location_id
    where g.status = 'held' and g.hold_reason = 'scheduled' and g.release_at <= now()
      and g.owner_site_id is not distinct from private.deployment_site_id()
    order by g.release_at, g.id
    for update of g skip locked
  loop
    v_to := case when v.auto_progress or (v.channel = 'online' and v.auto_accept_online) or (v.channel <> 'online' and v.auto_accept_pos)
                 then 'accepted' else 'pending' end::public.fulfillment_status;
    update public.fulfillment_groups set
      status = v_to, hold_reason = null, released_at = now(), version = version + 1,
      accepted_at = case when v_to = 'accepted' then now() end
    where id = v.id;
    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind)
    values (v.order_id, v.id, 'released', 'held', v_to::text, 'system');
    perform private.route_print_jobs('on_release', v.order_id, v.id);
    if v_to = 'accepted' then
      perform private.route_print_jobs('on_accept', v.order_id, v.id);
    end if;
    perform private.refresh_order_status(v.order_id);
    perform private.signal_group(v.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. The cloud's side: sites call in as their site_server device
-- ---------------------------------------------------------------------------

create function private.require_site()
returns public.sites
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_device public.devices := private.require_device();
  v_site public.sites;
begin
  if private.deployment_site_id() is not null then
    raise exception 'MAKOLA_FORBIDDEN: sites talk to the cloud, not to each other' using errcode = 'P0001';
  end if;
  if v_device.kind <> 'site_server' then
    raise exception 'MAKOLA_FORBIDDEN: only a site server can synchronize' using errcode = 'P0001';
  end if;
  select * into v_site from public.sites where device_id = v_device.id;
  if v_site.id is null or v_site.status not in ('provisioning', 'active') then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: this site is not set up or was suspended' using errcode = 'P0001';
  end if;
  update public.sites set last_contact_at = now() where id = v_site.id
  returning * into v_site;
  return v_site;
end;
$$;

-- What the staff accounts look like now, as one hash (a site fetches them when it changes).
create function private.staff_auth_rows()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with staff as (select distinct auth_user_id as id from public.staff_members where auth_user_id is not null)
  select jsonb_build_object(
    'users', coalesce((select jsonb_agg(to_jsonb(u) order by u.id) from auth.users u where u.id in (select id from staff)), '[]'),
    'identities', coalesce((select jsonb_agg(to_jsonb(i) order by i.id) from auth.identities i
                            where i.user_id in (select id from staff)), '[]'),
    'factors', coalesce((select jsonb_agg(to_jsonb(f) order by f.id) from auth.mfa_factors f
                         where f.user_id in (select id from staff)), '[]'),
    'profiles', coalesce((select jsonb_agg(to_jsonb(p) order by p.id) from public.profiles p
                          where p.id in (select id from staff)), '[]'));
$$;

create function private.staff_auth_hash()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select md5(private.staff_auth_rows()::text);
$$;

-- Numbers the committed, unnumbered change-log rows of a site in the order they
-- were written. One caller per site at a time; a row still uncommitted is numbered
-- on a later pull, after these, so nothing is ever skipped.
create function sync.position(p_site_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_head bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('makola.sync_position:' || p_site_id, 0));
  select coalesce(max(pos), 0) into v_head from sync.change_log where site_id = p_site_id;
  update sync.change_log c set pos = v_head + t.n
  from (select seq, row_number() over (order by seq) as n
        from sync.change_log where site_id = p_site_id and pos is null) t
  where c.site_id = p_site_id and c.seq = t.seq;
  return (select coalesce(max(pos), 0) from sync.change_log where site_id = p_site_id);
end;
$$;

-- Hello: the site's software version in, its identity and the server's state out.
create function api.sync_hello(p jsonb default '{}')
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_site public.sites := private.require_site();
begin
  perform private.assert_keys(p, array['software_version'], 'a hello');
  update public.sites set software_version = private.jtext(p, 'software_version', 40) where id = v_site.id;
  return jsonb_build_object(
    'site_id', v_site.id, 'location_id', v_site.location_id, 'code', v_site.code, 'status', v_site.status,
    'min_version', v_site.min_version, 'server_time', now(), 'head_pos', sync.position(v_site.id),
    'staff_auth_hash', private.staff_auth_hash());
end;
$$;

-- Down: the next change-log rows after the site's cursor (it applies them, then
-- asks again from the last one it applied).
create function api.sync_pull(p jsonb default '{}')
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_site public.sites := private.require_site();
  v_after bigint;
  v_limit integer;
  v_head bigint;
  v_entries jsonb;
begin
  perform private.assert_keys(p, array['after_pos', 'limit'], 'a pull');
  v_after := coalesce(private.jint(p, 'after_pos'), 0);
  v_limit := least(greatest(coalesce(private.jint(p, 'limit'), 500), 1), 1000);
  v_head := sync.position(v_site.id);
  select coalesce(jsonb_agg(jsonb_build_object('pos', c.pos, 'entity', c.entity, 'op', c.op, 'payload', c.payload)
                            order by c.pos), '[]')
  into v_entries
  from (select * from sync.change_log where site_id = v_site.id and pos > v_after order by pos limit v_limit) c;
  update public.sites set last_pull_at = now(), pulled_pos = greatest(pulled_pos, v_after) where id = v_site.id;
  -- What the site has applied for a week is not needed again (a resync re-seeds).
  delete from sync.change_log
  where site_id = v_site.id and pos <= v_after and created_at < now() - interval '7 days';
  return jsonb_build_object('entries', v_entries, 'head_pos', v_head,
                            'more', v_head > coalesce((select max((e ->> 'pos')::bigint) from jsonb_array_elements(v_entries) e), v_after),
                            'staff_auth_hash', private.staff_auth_hash());
end;
$$;

-- Staff accounts (password hashes and TOTP factors, for sign-in at the site; Q-29).
create function api.sync_staff_auth(p jsonb default '{}')
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_site public.sites := private.require_site();
  v_rows jsonb := private.staff_auth_rows();
begin
  perform private.assert_keys(p, array[]::text[], 'a staff request');
  perform private.audit('site.staff_accounts_sent', 'site', v_site.id, null,
                        jsonb_build_object('users', jsonb_array_length(v_rows -> 'users')), null, v_site.location_id);
  return v_rows || jsonb_build_object('hash', md5(v_rows::text));
end;
$$;

-- Whether a row an event carries belongs to the site that sent it.
create function sync.event_in_scope(p_site public.sites, p_table text, p_row jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_table <> 'notification_outbox' and p_row ->> 'owner_site_id' is distinct from p_site.id::text then
    return false;
  end if;
  if p_row ? 'location_id' and p_row ->> 'location_id' is distinct from p_site.location_id::text
     and p_row ->> 'location_id' is not null then
    return false;
  end if;
  if p_row ->> 'division_location_id' is not null and not exists (
       select 1 from public.division_locations
       where id = (p_row ->> 'division_location_id')::uuid and location_id = p_site.location_id) then
    return false;
  end if;
  if p_row ->> 'inventory_location_id' is not null and not exists (
       select 1 from public.inventory_locations
       where id = (p_row ->> 'inventory_location_id')::uuid and location_id = p_site.location_id) then
    return false;
  end if;
  -- An order's rows: the order must be the site's (it may have arrived earlier in the batch).
  if p_table <> 'orders' and p_row ->> 'order_id' is not null and not exists (
       select 1 from public.orders where id = (p_row ->> 'order_id')::uuid and owner_site_id = p_site.id) then
    return false;
  end if;
  if p_row ->> 'fulfillment_group_id' is not null and not exists (
       select 1 from public.fulfillment_groups where id = (p_row ->> 'fulfillment_group_id')::uuid
       and owner_site_id = p_site.id) then
    return false;
  end if;
  return true;
end;
$$;

-- What the cloud does after applying a site's row: its own stock levels, the
-- customer's tracking page, the site's emails, and adopting a till customer.
create function sync.after_ingest(p_site public.sites, p_table text, p_op text, p_row jsonb)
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
      where dedupe_key = p_row ->> 'dedupe_key' and status = 'queued';
    end if;
  end if;
end;
$$;

-- Up: a batch of a site's events, in its order. Each is applied in its own
-- savepoint; the answer says, per event, applied, duplicate, deferred (a parent
-- is missing: the rest of the batch waits) or rejected (kept in sync.failures).
create function api.sync_ingest(p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_site public.sites := private.require_site();
  v_events jsonb;
  v_event jsonb;
  v_results jsonb := '[]'::jsonb;
  v_id uuid;
  v_table text;
  v_op text;
  v_row jsonb;
  v_result text;
  v_error text;
  v_started timestamptz;
  v_stop boolean := false;
begin
  perform private.assert_keys(p, array['events'], 'an upload');
  v_events := private.jarray(p, 'events', 200);
  for v_event in select value from jsonb_array_elements(v_events) loop
    if v_stop then
      exit;
    end if;
    v_started := clock_timestamp();
    v_error := null;
    v_id := private.juuid(v_event, 'event_id');
    v_table := private.jtext(v_event, 'aggregate_type', 60);
    v_op := private.jtext(v_event, 'event_type', 10);
    v_row := v_event -> 'payload';
    if v_id is null then
      raise exception 'MAKOLA_INVALID_INPUT: every event needs an event_id' using errcode = 'P0001';
    end if;

    if exists (select 1 from sync.inbox where event_id = v_id) then
      v_result := 'duplicate';
    elsif jsonb_typeof(v_row) is distinct from 'object' or v_op not in ('insert', 'update', 'delete')
          or not exists (select 1 from sync.ownership_rules r where r.table_name = v_table and r.rule = 'site')
             and v_table <> 'notification_outbox' then
      v_result := 'rejected';
      v_error := 'not an event this server accepts';
    elsif encode(extensions.digest(v_row::text, 'sha256'), 'hex') is distinct from v_event ->> 'payload_hash' then
      v_result := 'rejected';
      v_error := 'the payload does not match its hash';
    elsif not sync.event_in_scope(v_site, v_table, v_row) then
      v_result := 'rejected';
      v_error := 'the row does not belong to this site';
    else
      begin
        perform set_config('makola.sync_apply', 'on', true);
        if v_table <> 'notification_outbox' then
          perform sync.apply_row(('public.' || quote_ident(v_table))::regclass, v_op, v_row);
        end if;
        -- A customer made at the till is the cloud's from now on.
        if v_table = 'customers' and v_op <> 'delete' then
          update public.customers set owner_site_id = null where id = (v_row ->> 'id')::uuid;
          perform sync.log_row(v_site.id, 'public.customers'::regclass, 'upsert',
                               to_jsonb(c)) from public.customers c where c.id = (v_row ->> 'id')::uuid;
        end if;
        perform set_config('makola.sync_apply', '', true);
        perform sync.after_ingest(v_site, v_table, v_op, v_row);
        v_result := 'applied';
      exception
        when foreign_key_violation then
          perform set_config('makola.sync_apply', '', true);
          v_result := 'deferred';
          v_error := sqlerrm;
          v_stop := true;
        when others then
          perform set_config('makola.sync_apply', '', true);
          v_result := 'rejected';
          v_error := sqlerrm;
      end;
    end if;

    if v_result in ('applied', 'rejected') then
      insert into sync.inbox (event_id, site_id, seq, aggregate_type, aggregate_id, aggregate_version, event_type,
                              applied_at, result)
      values (v_id, v_site.id, coalesce(private.jint(v_event, 'seq'), 0), coalesce(v_table, '?'),
              coalesce(private.juuid(v_event, 'aggregate_id'), v_id), coalesce(private.jint(v_event, 'aggregate_version'), 1),
              coalesce(v_op, '?'), case when v_result = 'applied' then now() end, v_result);
    end if;
    if v_result = 'rejected' then
      insert into sync.failures (event_id, site_id, direction, reason, payload)
      values (v_id, v_site.id, 'upload', left(coalesce(v_error, 'rejected'), 500), v_event);
    end if;
    insert into sync.audit (event_id, site_id, direction, result, duration_ms)
    values (v_id, v_site.id, 'upload', v_result,
            (extract(epoch from clock_timestamp() - v_started) * 1000)::integer);
    v_results := v_results || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'event_id', v_id, 'result', v_result, 'error', left(v_error, 300))));
  end loop;
  update public.sites set last_upload_at = now() where id = v_site.id;
  return jsonb_build_object('results', v_results);
end;
$$;

-- Everything a new (or rebuilt) site needs, written to its change log once: it
-- then pulls it like any other change (no separate snapshot path).
create function sync.seed_site(p_site_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_count integer := 0;
  v_rows integer;
begin
  for r in select table_name, rule from sync.ownership_rules where down <> 'none' order by table_name loop
    if to_regclass('public.' || r.table_name) is null then
      continue;
    end if;
    execute format(
      'select count(*)::integer from (select sync.log_row($1, %1$L::regclass, ''upsert'', to_jsonb(t))
                                      from public.%2$I t where $1 = any (sync.down_sites(%3$L, to_jsonb(t)))) x',
      'public.' || r.table_name, r.table_name, r.table_name)
    into v_rows using p_site_id;
    v_count := v_count + v_rows;
  end loop;
  return v_count;
end;
$$;

-- Admin: register a location's server (devices.manage at the location). Returns
-- the pairing code the server's installer enters once.
create function api.create_site(p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_location uuid;
  v_code text;
  v_staff uuid;
  v_device public.devices;
  v_site public.sites;
begin
  perform private.assert_keys(p, array['location_id', 'code'], 'a site');
  v_location := private.juuid(p, 'location_id');
  v_code := lower(private.jtext(p, 'code', 31));
  v_staff := private.require_device_manager(v_location);
  if private.deployment_site_id() is not null then
    raise exception 'MAKOLA_FORBIDDEN: sites are registered in the online Admin' using errcode = 'P0001';
  end if;
  if v_code is null or v_code !~ '^[a-z][a-z0-9-]{1,30}$' then
    raise exception 'MAKOLA_INVALID_INPUT: the site code is 2 to 31 lower-case letters, digits or dashes'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.sites where location_id = v_location) then
    raise exception 'MAKOLA_IN_USE: this location already has a site' using errcode = 'P0001';
  end if;
  insert into public.devices (kind, location_id, name, capabilities, created_by)
  values ('site_server', v_location, 'Site server ' || v_code, '{}', v_staff)
  returning * into v_device;
  insert into public.sites (location_id, code, status, device_id)
  values (v_location, v_code, 'provisioning', v_device.id)
  returning * into v_site;
  perform sync.seed_site(v_site.id);
  perform private.audit('site.created', 'site', v_site.id, null,
                        jsonb_build_object('code', v_code, 'device_id', v_device.id), null, v_location);
  return jsonb_build_object('site_id', v_site.id, 'device_id', v_device.id)
         || private.issue_pairing_code(v_device.id);
end;
$$;

-- Admin: cut a location over to its site (active), suspend it, or go back.
-- Going active hands the location's open online orders to the site.
create function api.set_site_status(p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_site public.sites;
  v_status text;
  v_order uuid;
begin
  perform private.assert_keys(p, array['site_id', 'status'], 'a site status');
  select * into v_site from public.sites where id = private.juuid(p, 'site_id') for update;
  if v_site.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such site' using errcode = 'P0001';
  end if;
  perform private.require_device_manager(v_site.location_id);
  v_status := private.jtext(p, 'status', 20);
  if v_status not in ('provisioning', 'active', 'suspended', 'retired') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown site status' using errcode = 'P0001';
  end if;
  if v_status = 'active' and (v_site.last_contact_at is null or v_site.last_contact_at < now() - interval '2 minutes') then
    raise exception 'MAKOLA_INVALID_INPUT: the site server has not been in touch in the last 2 minutes'
      using errcode = 'P0001';
  end if;
  if v_site.status = 'active' and v_status <> 'active' and exists (
       select 1 from public.orders where owner_site_id = v_site.id and status not in ('completed', 'cancelled')) then
    raise exception 'MAKOLA_IN_USE: the site still holds open orders; finish them there first' using errcode = 'P0001';
  end if;
  update public.sites set status = v_status where id = v_site.id;
  if v_status = 'active' then
    for v_order in
      select o.id from public.orders o
      where o.location_id = v_site.location_id and o.owner_site_id is null and o.channel = 'online'
        and o.status not in ('completed', 'cancelled')
        and not exists (select 1 from public.fulfillment_groups g where g.order_id = o.id
                        and g.status = 'held' and g.hold_reason = 'awaiting_payment')
    loop
      perform sync.hand_over_order(v_order, v_site.id);
    end loop;
  end if;
  perform private.audit('site.status_changed', 'site', v_site.id, jsonb_build_object('status', v_site.status),
                        jsonb_build_object('status', v_status), null, v_site.location_id);
  return jsonb_build_object('site_id', v_site.id, 'status', v_status);
end;
$$;

-- Admin: the sites the caller manages, with how far each is behind.
create function api.list_sites()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'code', s.code, 'status', s.status, 'location_id', s.location_id, 'location_name', l.name,
    'last_contact_at', s.last_contact_at, 'last_upload_at', s.last_upload_at, 'last_pull_at', s.last_pull_at,
    'software_version', s.software_version,
    'waiting', (select count(*) from sync.change_log c where c.site_id = s.id and (c.pos is null or c.pos > s.pulled_pos)),
    'failures', (select count(*) from sync.failures f where f.site_id = s.id and f.resolved_at is null),
    'flags', (select count(*) from public.review_flags r where r.site_id = s.id and r.resolved_at is null),
    'device_status', d.status) order by l.name), '[]')
  from public.sites s
  join public.locations l on l.id = s.location_id
  left join public.devices d on d.id = s.device_id
  where s.location_id = any (private.my_locations('devices.manage'));
$$;

-- ---------------------------------------------------------------------------
-- 11. The site's side (called by the sync agent as the database owner)
-- ---------------------------------------------------------------------------

-- A fresh server drops the reference rows its migrations made: the cloud's arrive
-- with the first pull, with the cloud's ids. Only before the server is a site.
create function sync.prepare_fresh_site()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tables text;
begin
  if private.deployment_site_id() is not null then
    raise exception 'MAKOLA_FORBIDDEN: this server is already a site' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.orders) then
    raise exception 'MAKOLA_FORBIDDEN: this database already holds orders; use a fresh one' using errcode = 'P0001';
  end if;
  select string_agg(format('public.%I', table_name), ', ') into v_tables
  from sync.ownership_rules where rule in ('cloud', 'site') and to_regclass('public.' || table_name) is not null;
  execute 'truncate ' || v_tables || ' cascade';
  delete from sync.cursor;
end;
$$;

-- After the first pull: this database is the site from now on.
create function sync.become_site(p_site_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.sites where id = p_site_id) then
    raise exception 'MAKOLA_NOT_FOUND: pull from the cloud first; the site row is not here yet' using errcode = 'P0001';
  end if;
  update private.deployment set site_id = p_site_id, updated_at = now() where singleton;
end;
$$;

-- Applies cloud rows in log order and moves the cursor, in the caller's
-- transaction. The caller sets session_replication_role = replica first (only the
-- database owner can), so no trigger runs and nothing goes back up.
create function sync.apply_entries(p_entries jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry jsonb;
  v_last bigint;
begin
  if current_setting('session_replication_role') <> 'replica' then
    raise exception 'MAKOLA_FORBIDDEN: apply cloud rows with session_replication_role = replica' using errcode = 'P0001';
  end if;
  for v_entry in select value from jsonb_array_elements(p_entries) order by (value ->> 'pos')::bigint loop
    perform sync.apply_row(('public.' || quote_ident(v_entry ->> 'entity'))::regclass, v_entry ->> 'op',
                           v_entry -> 'payload');
    v_last := (v_entry ->> 'pos')::bigint;
  end loop;
  if v_last is not null then
    insert into sync.cursor (source, last_seq, updated_at) values ('cloud', v_last, now())
    on conflict (source) do update set last_seq = greatest(sync.cursor.last_seq, excluded.last_seq),
                                       updated_at = now();
  else
    update sync.cursor set updated_at = now() where source = 'cloud';
  end if;
  return v_last;
end;
$$;

-- Movements already counted into this site's levels (a re-delivered one is not counted twice).
create table sync.applied_movements (
  movement_id uuid primary key,
  applied_at timestamptz not null default now()
);

-- Then, with triggers on again: what the site does with what arrived. Its stock
-- levels, its screens, and what is paid on an order whose card payment the cloud
-- keeps. Anything it changes goes up as usual.
create function sync.after_apply(p_entries jsonb)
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

-- The staff accounts, replaced whole: the site keeps exactly the cloud's staff.
-- Same caller rules as apply_entries.
create function sync.apply_staff_auth(p jsonb)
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
  insert into sync.cursor (source, last_seq, updated_at) values ('staff_auth', 0, now())
  on conflict (source) do update set updated_at = now();
  return cardinality(v_users);
end;
$$;

-- The next events to upload, oldest first (committed ones only: the caller's snapshot).
create function sync.pending_upload(p_limit integer default 200)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'event_id', o.event_id, 'seq', o.seq, 'aggregate_type', o.aggregate_type, 'aggregate_id', o.aggregate_id,
    'aggregate_version', o.aggregate_version, 'event_type', o.event_type, 'occurred_at', o.occurred_at,
    'payload', o.payload, 'payload_hash', encode(o.payload_hash, 'hex')) order by o.seq), '[]')
  from (
    select o.* from sync.outbox o
    left join sync.outbox_delivery d on d.event_id = o.event_id
    where o.site_id = private.deployment_site_id()
      and d.acked_at is null and coalesce(d.result, '') <> 'rejected'
    order by o.seq
    limit least(greatest(coalesce(p_limit, 200), 1), 200)
  ) o;
$$;

-- What the cloud answered, per event.
create function sync.record_upload(p_results jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb;
  v_count integer := 0;
begin
  for v in select value from jsonb_array_elements(p_results) loop
    insert into sync.outbox_delivery as d (event_id, attempts, last_attempt_at, acked_at, result, error)
    values ((v ->> 'event_id')::uuid, 1, now(),
            case when v ->> 'result' in ('applied', 'duplicate') then now() end, v ->> 'result', v ->> 'error')
    on conflict (event_id) do update
      set attempts = d.attempts + 1, last_attempt_at = now(),
          acked_at = coalesce(d.acked_at, excluded.acked_at), result = excluded.result, error = excluded.error;
    if v ->> 'result' = 'rejected' then
      insert into sync.failures (event_id, site_id, direction, reason)
      values ((v ->> 'event_id')::uuid, private.deployment_site_id(), 'upload', left(coalesce(v ->> 'error', 'rejected'), 500));
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- For the site's health page and the sync light in its staff apps.
create function api.site_sync_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when private.deployment_site_id() is null then null else jsonb_build_object(
    'site_id', private.deployment_site_id(),
    'waiting', (select count(*) from sync.outbox o left join sync.outbox_delivery d on d.event_id = o.event_id
                where d.acked_at is null and coalesce(d.result, '') <> 'rejected'),
    'oldest_waiting_at', (select min(o.occurred_at) from sync.outbox o
                          left join sync.outbox_delivery d on d.event_id = o.event_id
                          where d.acked_at is null and coalesce(d.result, '') <> 'rejected'),
    'last_pull_at', (select updated_at from sync.cursor where source = 'cloud'),
    'last_upload_at', (select max(acked_at) from sync.outbox_delivery),
    'failures', (select count(*) from sync.failures where resolved_at is null)) end
  where private.is_staff_jwt() or auth.uid() is null;
$$;

-- ---------------------------------------------------------------------------
-- Guards on every trigger that was here before, and grants
-- ---------------------------------------------------------------------------

select sync.guard_triggers();

alter table sync.applied_movements enable row level security;
revoke all on sync.applied_movements from public, anon, authenticated;

revoke all on function
  sync.columns_of(regclass), sync.key_of(regclass), sync.row_key(regclass, jsonb),
  sync.apply_row(regclass, text, jsonb), sync.down_payload(regclass, jsonb), sync.log_row(uuid, regclass, text, jsonb),
  sync.down_sites(text, jsonb), sync.capture_up(), sync.capture_down(), sync.guard_triggers(),
  sync.active_site(uuid), sync.hand_over_order(uuid, uuid), sync.hand_over_when_released(),
  sync.check_order_location(), private.owns_order(uuid), private.require_site(), private.staff_auth_rows(),
  private.staff_auth_hash(), sync.position(uuid), sync.event_in_scope(public.sites, text, jsonb),
  sync.after_ingest(public.sites, text, text, jsonb), sync.seed_site(uuid), sync.prepare_fresh_site(),
  sync.become_site(uuid), sync.apply_entries(jsonb), sync.after_apply(jsonb), sync.apply_staff_auth(jsonb),
  sync.pending_upload(integer), sync.record_upload(jsonb)
from public, anon, authenticated;

revoke all on function api.sync_hello(jsonb), api.sync_pull(jsonb), api.sync_staff_auth(jsonb),
  api.sync_ingest(jsonb), api.create_site(jsonb), api.set_site_status(jsonb), api.list_sites(),
  api.site_sync_status()
from public;
-- A site server calls with the publishable key and its device token (ADR-027).
grant execute on function api.sync_hello(jsonb), api.sync_pull(jsonb), api.sync_staff_auth(jsonb),
  api.sync_ingest(jsonb) to anon;
grant execute on function api.create_site(jsonb), api.set_site_status(jsonb), api.list_sites(),
  api.site_sync_status() to authenticated;
