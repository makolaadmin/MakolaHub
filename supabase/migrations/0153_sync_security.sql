-- Phase L (ADR-133) security remediation: MAK-001, MAK-002 and MAK-014 of the
-- 2026-12-26 audit (ADR-137).
--
-- 1. Staff accounts a shop server receives (MAK-001). OFFLINE_FIRST §13.3 and
--    ADR-133 §10: "the site receives the accounts of staff assigned to it", "its
--    own location only". private.staff_auth_rows() sent every staff account in the
--    business, inactive ones and platform admins included, with every token column.
--    Now:
--    - only active staff whose live roles or grants reach the site's location;
--    - never a holder of staff.manage (platform admins sign in through the cloud:
--      staff and authenticator management stays with them, ADR-073);
--    - recovery, confirmation, re-authentication and change tokens blanked (a site
--      signs in with a password and an authenticator, nothing else);
--    - verified authenticators only.
--    Who may register a site does not change: a manager with devices.manage, which
--    needs two-step sign-in (OFFLINE_FIRST §13).
--
-- 2. What a site may write in the cloud (MAK-002). sync.event_in_scope looked only
--    at the incoming row. sync.ingest_verdict replaces it and also:
--    - loads the stored row: a site changes or removes only rows it owns;
--    - requires the location column, when the table has one, to be present and the
--      site's (an audit row may have none);
--    - refuses an update or delete that the table's own triggers forbid outside sync
--      (audit history, order events, payments, refunds, stock movements, ...);
--    - takes customers only without a sign-in link or a merge;
--    - takes reward points only for an order the site owns;
--    - takes an email only of a kind a site sends, for its own order and that
--      order's contact (or, for a missed-order alert, a kitchen alert recipient).
--
-- 3. A row that already exists in a table whose rows never change is a duplicate:
--    it is neither applied again nor counted again (MAK-014: a stock movement sent
--    under a new event id no longer adds to stock levels twice).

-- ── 1. Staff accounts ────────────────────────────────────────────────────────
drop function private.staff_auth_hash();
drop function private.staff_auth_rows();

-- The sign-in ids of the staff a site at this location may hold.
create function private.site_staff_users(p_location_id uuid)
returns table (auth_user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select sm.auth_user_id
  from public.staff_members sm
  where sm.status = 'active'
    and exists (select 1 from private.staff_member_grants(sm.id) g where g.location_id = p_location_id)
    and not exists (select 1 from private.staff_member_grants(sm.id) g where g.permission_key = 'staff.manage');
$$;

create function private.staff_auth_rows(p_location_id uuid)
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
                          where p.id in (select id from staff)), '[]'));
$$;

create function private.staff_auth_hash(p_location_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select md5(private.staff_auth_rows(p_location_id)::text);
$$;

create or replace function api.sync_hello(p jsonb default '{}')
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
    'staff_auth_hash', private.staff_auth_hash(v_site.location_id));
end;
$$;

create or replace function api.sync_pull(p jsonb default '{}')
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
                            'staff_auth_hash', private.staff_auth_hash(v_site.location_id));
end;
$$;

-- Staff accounts of the site's location (password hashes and verified TOTP
-- factors, for sign-in at the site; Q-29).
create or replace function api.sync_staff_auth(p jsonb default '{}')
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_site public.sites := private.require_site();
  v_rows jsonb := private.staff_auth_rows(v_site.location_id);
begin
  perform private.assert_keys(p, array[]::text[], 'a staff request');
  perform private.audit('site.staff_accounts_sent', 'site', v_site.id, null,
                        jsonb_build_object('users', jsonb_array_length(v_rows -> 'users')), null, v_site.location_id);
  return v_rows || jsonb_build_object('hash', md5(v_rows::text));
end;
$$;

-- ── 2. What a site may write ─────────────────────────────────────────────────
drop function sync.event_in_scope(public.sites, text, jsonb);

-- An email a site queued: only the kinds a site sends, for its own order.
create function sync.outbox_verdict(p_site public.sites, p_op text, p_row jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text := p_row ->> 'kind';
  v_order public.orders;
  v_group public.fulfillment_groups;
begin
  if p_op not in ('insert', 'update') then
    return 'an email is never removed';
  end if;
  if p_op = 'update' and p_row ->> 'status' is distinct from 'withdrawn' then
    return 'a site only withdraws an email';
  end if;
  if v_kind in ('order_confirmation', 'order_ready', 'order_adjusted', 'pickup_reminder') then
    select * into v_order from public.orders
    where id = private.juuid(p_row, 'order_id') and owner_site_id = p_site.id;
    if v_order.id is null then
      return 'the email is not for an order of this site';
    end if;
    if v_order.contact_email is null or lower(p_row ->> 'recipient') is distinct from lower(v_order.contact_email) then
      return 'the email does not go to the order''s contact';
    end if;
  elsif v_kind = 'kitchen_missed_order' then
    select * into v_group from public.fulfillment_groups
    where id = private.juuid(p_row, 'fulfillment_group_id') and owner_site_id = p_site.id;
    if v_group.id is null then
      return 'the alert is not for an order part of this site';
    end if;
    if not exists (select 1 from public.kitchen_alert_recipients r
                   join public.staff_members sm on sm.id = r.staff_member_id
                   where r.division_location_id = v_group.division_location_id and sm.status = 'active'
                     and lower(sm.contact_email::text) = lower(p_row ->> 'recipient')) then
      return 'the alert does not go to a kitchen alert recipient';
    end if;
  else
    return 'not an email a site sends';
  end if;
  return null;
end;
$$;

-- Whether an uploaded event may be applied. null: apply it. 'duplicate': the row
-- is already here and never changes, so there is nothing to do. Anything else:
-- why it is refused (the event goes to sync.failures).
create function sync.ingest_verdict(p_site public.sites, p_table text, p_op text, p_row jsonb)
returns text
language plpgsql
stable
security definer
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

-- As in 0140, except a withdrawal touches only the email of the order it names.
create or replace function sync.after_ingest(p_site public.sites, p_table text, p_op text, p_row jsonb)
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
      where dedupe_key = p_row ->> 'dedupe_key' and status = 'queued'
        and order_id is not distinct from (p_row ->> 'order_id')::uuid;
    end if;
  end if;
end;
$$;

-- As in 0145, with sync.ingest_verdict in place of sync.event_in_scope.
create or replace function api.sync_ingest(p jsonb)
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
  v_verdict text;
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
    v_verdict := null;
    v_id := private.juuid(v_event, 'event_id');
    v_table := private.jtext(v_event, 'aggregate_type', 60);
    v_op := private.jtext(v_event, 'event_type', 10);
    v_row := v_event -> 'payload';
    if v_id is null then
      raise exception 'MAKOLA_INVALID_INPUT: every event needs an event_id' using errcode = 'P0001';
    end if;

    if exists (select 1 from sync.inbox where event_id = v_id and result = 'applied') then
      v_result := 'duplicate';
    elsif jsonb_typeof(v_row) is distinct from 'object' or v_op not in ('insert', 'update', 'delete')
          or not exists (select 1 from sync.ownership_rules r where r.table_name = v_table and r.rule = 'site')
             and v_table <> 'notification_outbox' then
      v_result := 'rejected';
      v_error := 'not an event this server accepts';
    elsif encode(extensions.digest(v_row::text, 'sha256'), 'hex') is distinct from v_event ->> 'payload_hash' then
      v_result := 'rejected';
      v_error := 'the payload does not match its hash';
    else
      begin
        v_verdict := sync.ingest_verdict(v_site, v_table, v_op, v_row);
      exception when others then
        v_verdict := left('the row could not be read: ' || sqlerrm, 300);
      end;
      if v_verdict = 'duplicate' then
        v_result := 'duplicate';
      elsif v_verdict is not null then
        v_result := 'rejected';
        v_error := v_verdict;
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
    end if;

    if v_result in ('applied', 'rejected') then
      insert into sync.inbox (event_id, site_id, seq, aggregate_type, aggregate_id, aggregate_version, event_type,
                              applied_at, result)
      values (v_id, v_site.id, coalesce(private.jint(v_event, 'seq'), 0), coalesce(v_table, '?'),
              coalesce(private.juuid(v_event, 'aggregate_id'), v_id), coalesce(private.jint(v_event, 'aggregate_version'), 1),
              coalesce(v_op, '?'), case when v_result = 'applied' then now() end, v_result)
      on conflict (event_id) do update set result = excluded.result, applied_at = excluded.applied_at;
    end if;
    if v_result = 'applied' then
      update sync.failures set resolved_at = now(), resolution = 'replayed'
      where event_id = v_id and direction = 'upload' and resolved_at is null;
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

revoke all on function private.site_staff_users(uuid), private.staff_auth_rows(uuid), private.staff_auth_hash(uuid),
  sync.outbox_verdict(public.sites, text, jsonb), sync.ingest_verdict(public.sites, text, text, jsonb)
from public, anon, authenticated;
