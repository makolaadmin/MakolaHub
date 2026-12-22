-- 0028: Missed-order alerts (ADR-061; closes R-52).
--
-- When an order waits on the kitchen screens without being accepted for the
-- Kitchen's alert time, each chosen staff member gets one email. The check runs
-- every minute (pg_cron) and writes to the notification outbox (ADR-053), whose
-- dedupe key makes it one email per order and recipient, however often it runs.
--   * division_locations.kds_alert_minutes: null = off (the default), 1 to 120.
--   * kitchen_alert_recipients: who is told. Only active staff whose roles cover
--     the outlet and who have a contact email can be chosen.
--   * api.kitchen_settings / api.save_kitchen_settings carry both; saving needs
--     settings.edit at the outlet, as before (0025).

alter table public.division_locations
  add column kds_alert_minutes integer check (kds_alert_minutes between 1 and 120);

comment on column public.division_locations.kds_alert_minutes is
  'Missed-order alert: email the Kitchen''s alert recipients when an order waits this many minutes without being accepted. Null: off (ADR-061).';

create table public.kitchen_alert_recipients (
  division_location_id uuid not null references public.division_locations (id) on delete cascade,
  staff_member_id uuid not null references public.staff_members (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (division_location_id, staff_member_id)
);
create index kitchen_alert_recipients_staff_idx on public.kitchen_alert_recipients (staff_member_id);
alter table public.kitchen_alert_recipients enable row level security;
-- No policies: read and written only through the api functions below.

-- Staff who could be told about an outlet: active, with a role assignment that covers it.
create function private.kitchen_alert_candidates(p_division_location_id uuid)
returns table (staff_member_id uuid, display_name text, contact_email text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct sm.id, sm.display_name, sm.contact_email::text
  from public.division_locations dl
  join public.staff_role_assignments a
    on a.revoked_at is null
   and (a.division_id is null or a.division_id = dl.division_id)
   and (a.location_id is null or a.location_id = dl.location_id)
  join public.staff_members sm on sm.id = a.staff_member_id and sm.status = 'active'
  where dl.id = p_division_location_id;
$$;

create or replace function api.kitchen_settings(p_division_location_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
  v_edit boolean;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.view'))::uuid[])
             or v.location_id = any (private.my_locations('devices.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: viewing Kitchen settings needs settings.view or devices.view' using errcode = 'P0001';
  end if;
  v_edit := v.id = any ((select private.my_outlets('settings.edit'))::uuid[]);
  return jsonb_build_object(
    'division_location_id', v.id,
    'auto_accept_online', v.auto_accept_online, 'auto_accept_pos', v.auto_accept_pos,
    'warning_minutes', v.kds_warning_minutes, 'late_minutes', v.kds_late_minutes,
    'scheduled_lead_minutes', v.kds_scheduled_lead_minutes,
    'alert_minutes', v.kds_alert_minutes,
    'recipients', coalesce((select jsonb_agg(jsonb_build_object('id', sm.id, 'name', sm.display_name,
                                                                'has_email', sm.contact_email is not null)
                                             order by sm.display_name)
                            from public.kitchen_alert_recipients r
                            join public.staff_members sm on sm.id = r.staff_member_id
                            where r.division_location_id = v.id), '[]'::jsonb),
    -- Staff email addresses only for those who may choose recipients.
    'candidates', case when v_edit then coalesce((
                    select jsonb_agg(jsonb_build_object('id', c.staff_member_id, 'name', c.display_name,
                                                        'email', c.contact_email) order by c.display_name)
                    from private.kitchen_alert_candidates(v.id) c), '[]'::jsonb) end,
    'can_edit', v_edit);
end;
$$;

drop function api.save_kitchen_settings(uuid, boolean, boolean, integer, integer, integer);

create function api.save_kitchen_settings(
  p_division_location_id uuid,
  p_auto_accept_online boolean,
  p_auto_accept_pos boolean,
  p_warning_minutes integer,
  p_late_minutes integer,
  p_scheduled_lead_minutes integer,
  p_alert_minutes integer,
  p_alert_recipients uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.division_locations;
  v_recipients uuid[] := array(select distinct unnest(coalesce(p_alert_recipients, '{}')));
  v_before jsonb;
begin
  select * into v from public.division_locations where id = p_division_location_id for update;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.edit'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: editing Kitchen settings needs settings.edit at this outlet' using errcode = 'P0001';
  end if;
  if p_auto_accept_online is null or p_auto_accept_pos is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose whether new orders are accepted automatically' using errcode = 'P0001';
  end if;
  if p_warning_minutes is null or p_warning_minutes not between 1 and 240 then
    raise exception 'MAKOLA_INVALID_INPUT: the warning comes after 1 to 240 minutes' using errcode = 'P0001';
  end if;
  if p_late_minutes is null or p_late_minutes not between 1 and 480 or p_late_minutes <= p_warning_minutes then
    raise exception 'MAKOLA_INVALID_INPUT: late must come after the warning, within 480 minutes' using errcode = 'P0001';
  end if;
  if p_scheduled_lead_minutes is null or p_scheduled_lead_minutes not between 15 and 1440 then
    raise exception 'MAKOLA_INVALID_INPUT: show scheduled orders 15 to 1440 minutes before they start' using errcode = 'P0001';
  end if;
  if p_alert_minutes is not null and p_alert_minutes not between 1 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: the alert comes after 1 to 120 minutes' using errcode = 'P0001';
  end if;
  if p_alert_minutes is not null and cardinality(v_recipients) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: choose who gets the alert' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(v_recipients) r(id)
             where not exists (select 1 from private.kitchen_alert_candidates(v.id) c
                               where c.staff_member_id = r.id and c.contact_email is not null)) then
    raise exception 'MAKOLA_INVALID_INPUT: alerts go only to active staff of this Kitchen with an email address'
      using errcode = 'P0001';
  end if;

  v_before := jsonb_build_object(
    'auto_accept_online', v.auto_accept_online, 'auto_accept_pos', v.auto_accept_pos,
    'warning_minutes', v.kds_warning_minutes, 'late_minutes', v.kds_late_minutes,
    'scheduled_lead_minutes', v.kds_scheduled_lead_minutes, 'alert_minutes', v.kds_alert_minutes,
    'alert_recipients', (select coalesce(jsonb_agg(r.staff_member_id order by r.staff_member_id), '[]'::jsonb)
                         from public.kitchen_alert_recipients r where r.division_location_id = v.id));

  update public.division_locations
  set auto_accept_online = p_auto_accept_online, auto_accept_pos = p_auto_accept_pos,
      kds_warning_minutes = p_warning_minutes, kds_late_minutes = p_late_minutes,
      kds_scheduled_lead_minutes = p_scheduled_lead_minutes, kds_alert_minutes = p_alert_minutes
  where id = v.id;
  delete from public.kitchen_alert_recipients
  where division_location_id = v.id and staff_member_id <> all (v_recipients);
  insert into public.kitchen_alert_recipients (division_location_id, staff_member_id)
  select v.id, r.id from unnest(v_recipients) r(id)
  on conflict do nothing;

  perform private.signal_outlet_screens(v.id);
  perform private.audit('outlet.kitchen_settings_saved', 'division_location', v.id, v_before,
    jsonb_build_object('auto_accept_online', p_auto_accept_online, 'auto_accept_pos', p_auto_accept_pos,
                       'warning_minutes', p_warning_minutes, 'late_minutes', p_late_minutes,
                       'scheduled_lead_minutes', p_scheduled_lead_minutes, 'alert_minutes', p_alert_minutes,
                       'alert_recipients', to_jsonb(v_recipients)),
    v.division_id, v.location_id);
end;
$$;

-- Queues one alert per waiting order and recipient (the dedupe key keeps it to one).
-- Orders older than 12 hours are left alone: an alert then helps nobody.
create function private.alert_missed_orders()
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
    and coalesce(g.released_at, g.created_at) <= now() - make_interval(mins => dl.kds_alert_minutes)
    and coalesce(g.released_at, g.created_at) > now() - interval '12 hours'
  on conflict (dedupe_key) do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

select cron.schedule('kitchen_missed_orders', '* * * * *', 'select private.alert_missed_orders()');

-- The email needs when the order reached the kitchen and the alert time.
create or replace function private.notification_view(p_row public.notification_outbox)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_row.id,
    'kind', p_row.kind,
    'recipient', p_row.recipient,
    'order', jsonb_build_object(
      'order_ref', o.order_ref, 'display_number', o.display_number, 'contact_name', o.contact_name,
      'placed_at', o.placed_at, 'total_cents', o.total_cents, 'payment_status', o.payment_status,
      'channel', o.channel),
    'location', jsonb_build_object(
      'name', l.name, 'address', l.address_line1 || ', ' || l.city || ', ' || l.region || ' ' || l.postal_code,
      'phone', l.phone_e164, 'timezone', l.timezone),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object(
                 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', g.status, 'scheduled_for', g.scheduled_for, 'ready_at', g.ready_at,
                 'released_at', coalesce(g.released_at, g.created_at),
                 'collect_by', private.collect_by(g),
                 'prep_minutes_max', dl.prep_minutes_max,
                 'collection_deadline_minutes', dl.collection_deadline_minutes,
                 'alert_minutes', dl.kds_alert_minutes,
                 'items', (select coalesce(jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant_name', i.variant_name, 'quantity', i.quantity,
                             'line_subtotal_cents', i.line_subtotal_cents) order by i.line_number), '[]'::jsonb)
                           from public.order_items i where i.fulfillment_group_id = g.id))
                 order by g.label), '[]'::jsonb)
               from public.fulfillment_groups g
               join public.divisions d on d.id = g.division_id
               join public.division_locations dl on dl.id = g.division_location_id
               where g.order_id = o.id
                 and (p_row.fulfillment_group_id is null or g.id = p_row.fulfillment_group_id)))
  from public.orders o
  join public.locations l on l.id = o.location_id
  where o.id = p_row.order_id;
$$;

revoke all on table public.kitchen_alert_recipients from public, anon, authenticated;
revoke all on function private.kitchen_alert_candidates(uuid), private.alert_missed_orders()
  from public, anon, authenticated;
revoke all on function
  api.save_kitchen_settings(uuid, boolean, boolean, integer, integer, integer, integer, uuid[])
from public, anon;
grant execute on function
  api.save_kitchen_settings(uuid, boolean, boolean, integer, integer, integer, integer, uuid[])
to authenticated;
