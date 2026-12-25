-- 0098_asset_service.sql: assets stage A2, service (ADR-108 §11).
--
-- Service plans (every n days, weeks, months or years) and the log of repairs and services:
-- logging one moves its plan's next date, correcting one keeps the plan in step, and taking
-- one back restores the date it had before. The Maintenance page reads api.maintenance_list.
-- The asset page gets its latest repairs and services with what correcting them needs, and the
-- asset list gives purchase and value columns to those who see costs, for the export.
--
-- The tables were made in 0097. Nothing is deleted: a record taken back stays, struck through.

-- ---------------------------------------------------------------------------
-- 1. Helpers
-- ---------------------------------------------------------------------------
-- The day a plan is next due when it was done on p_day.
create function private.service_after(p_day date, p_count integer, p_unit public.service_interval)
returns date
language sql
immutable
set search_path = ''
as $$
  select (p_day + make_interval(
            days => case p_unit when 'day' then p_count when 'week' then p_count * 7 else 0 end,
            months => case p_unit when 'month' then p_count else 0 end,
            years => case p_unit when 'year' then p_count else 0 end))::date;
$$;
revoke all on function private.service_after(date, integer, public.service_interval) from public, anon, authenticated;

-- A plan's facts as words, for the audit log.
create function private.plan_facts(p_plan public.maintenance_plans)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'plan', p_plan.name, 'every_count', p_plan.every_count, 'every_unit', p_plan.every_unit,
    'next_due', p_plan.next_due,
    'supplier', (select s.name from public.suppliers s where s.id = p_plan.supplier_id),
    'active', p_plan.is_active);
$$;
revoke all on function private.plan_facts(public.maintenance_plans) from public, anon, authenticated;

-- A repair's or service's facts as words, for the audit log. The cost sits under "costs".
create function private.maintenance_facts(p_record public.maintenance_records)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'kind', p_record.kind, 'done_on', p_record.done_on, 'work', p_record.work,
    'plan', (select pl.name from public.maintenance_plans pl where pl.id = p_record.plan_id),
    'done_by', coalesce((select s.name from public.suppliers s where s.id = p_record.supplier_id), p_record.done_by),
    'costs', jsonb_strip_nulls(jsonb_build_object('cost_cents', p_record.cost_cents))));
$$;
revoke all on function private.maintenance_facts(public.maintenance_records) from public, anon, authenticated;

-- An asset that may be serviced: not retired.
create function private.asset_serviceable(p_asset public.assets)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_asset.status = 'retired' then
    raise exception 'MAKOLA_INVALID_INPUT: this asset is retired; bring it back first' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.asset_serviceable(public.assets) from public, anon, authenticated;

-- Who did the work: a supplier in use (or the one already there), or a name.
create function private.check_maintenance_supplier(p_supplier uuid, p_keep uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_supplier is not null and not exists (select 1 from public.suppliers s where s.id = p_supplier
                                             and (s.is_active or s.id = p_keep)) then
    raise exception 'MAKOLA_INVALID_INPUT: supplier_id: choose a supplier in use' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.check_maintenance_supplier(uuid, uuid) from public, anon, authenticated;

-- The day a repair or service was done: not to come, and not before the asset was bought.
create function private.check_done_on(p_asset public.assets, p_day date)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_day is null then
    raise exception 'MAKOLA_INVALID_INPUT: done_on: say on which day it was done' using errcode = 'P0001';
  end if;
  if p_day > private.location_today(p_asset.location_id) then
    raise exception 'MAKOLA_INVALID_INPUT: done_on: this day has not come yet' using errcode = 'P0001';
  end if;
  if p_day < p_asset.bought_on then
    raise exception 'MAKOLA_INVALID_INPUT: done_on: that is before the asset was bought' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.check_done_on(public.assets, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Plans
-- ---------------------------------------------------------------------------
-- Adds a plan to an asset (no id) or changes one (id and version). A plan is paused, not
-- deleted. The next due day is set here only by a person; logging a service moves it.
create function api.save_maintenance_plan(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_old public.maintenance_plans;
  v_plan public.maintenance_plans;
  v public.assets;
  v_name text := private.jtext(p, 'name', 80);
  v_count bigint := private.jint(p, 'every_count');
  v_unit text := private.jtext(p, 'every_unit', 10);
  v_due date := private.jdate(p, 'next_due');
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_active boolean := coalesce(private.jbool(p, 'is_active'), true);
  v_today date;
  v_diff jsonb;
begin
  perform private.assert_keys(p, array['id', 'version', 'asset_id', 'name', 'every_count', 'every_unit', 'next_due',
                                       'supplier_id', 'is_active'], 'a service plan');
  if v_id is null then
    v := private.asset_for(private.juuid(p, 'asset_id'), 'assets.edit', true);
  else
    select * into v_old from public.maintenance_plans where id = v_id for update;
    if not found then
      raise exception 'MAKOLA_NOT_FOUND: there is no such plan' using errcode = 'P0001';
    end if;
    v := private.asset_for(v_old.asset_id, 'assets.edit', true);
    if private.jint(p, 'version') is distinct from v_old.version then
      raise exception 'MAKOLA_STALE: someone changed this plan in the meantime; look at it again' using errcode = 'P0001';
    end if;
  end if;
  perform private.asset_serviceable(v);
  v_today := private.location_today(v.location_id);

  if v_name is null then
    raise exception 'MAKOLA_INVALID_INPUT: name: say what is done, such as "Filter change"' using errcode = 'P0001';
  end if;
  if v_count is null or v_count not between 1 and 999 then
    raise exception 'MAKOLA_INVALID_INPUT: every_count: how often, between 1 and 999' using errcode = 'P0001';
  end if;
  if v_unit is null or v_unit not in ('day', 'week', 'month', 'year') then
    raise exception 'MAKOLA_INVALID_INPUT: every_unit: choose days, weeks, months or years' using errcode = 'P0001';
  end if;
  if v_due is null then
    raise exception 'MAKOLA_INVALID_INPUT: next_due: say when it is due next' using errcode = 'P0001';
  end if;
  if v_due < v_today - 3650 or v_due > v_today + 36500 then
    raise exception 'MAKOLA_INVALID_INPUT: next_due: choose a day within the coming years' using errcode = 'P0001';
  end if;
  perform private.check_maintenance_supplier(v_supplier, v_old.supplier_id);
  if exists (select 1 from public.maintenance_plans pl
             where pl.asset_id = v.id and pl.is_active and lower(pl.name) = lower(v_name)
               and pl.id is distinct from v_id) and v_active then
    raise exception 'MAKOLA_CONFLICT: name: this asset already has a plan with this name' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.maintenance_plans (asset_id, name, every_count, every_unit, next_due, supplier_id, is_active)
    values (v.id, v_name, v_count, v_unit::public.service_interval, v_due, v_supplier, v_active)
    returning * into v_plan;
    perform private.audit('asset.plan_added', 'asset', v.id, null, private.plan_facts(v_plan), null, v.location_id);
  else
    v_plan := v_old;
    v_plan.name := v_name; v_plan.every_count := v_count; v_plan.every_unit := v_unit::public.service_interval;
    v_plan.next_due := v_due; v_plan.supplier_id := v_supplier; v_plan.is_active := v_active;
    v_diff := private.json_diff(private.plan_facts(v_old), private.plan_facts(v_plan));
    if v_diff -> 'after' = '{}'::jsonb then
      return jsonb_build_object('id', v_old.id, 'version', v_old.version, 'changed', false);
    end if;
    update public.maintenance_plans
    set name = v_plan.name, every_count = v_plan.every_count, every_unit = v_plan.every_unit,
        next_due = v_plan.next_due, supplier_id = v_plan.supplier_id, is_active = v_plan.is_active,
        version = version + 1
    where id = v_id
    returning * into v_plan;
    -- The plan's name is said in both, so the history can tell which plan changed.
    perform private.audit('asset.plan_changed', 'asset', v.id,
                          jsonb_build_object('plan', v_old.name) || (v_diff -> 'before'),
                          jsonb_build_object('plan', v_plan.name) || (v_diff -> 'after'), null, v.location_id);
  end if;
  return jsonb_build_object('id', v_plan.id, 'version', v_plan.version, 'next_due', v_plan.next_due, 'changed', true);
end;
$$;
revoke all on function api.save_maintenance_plan(jsonb) from public, anon;
grant execute on function api.save_maintenance_plan(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Repairs and services
-- ---------------------------------------------------------------------------
-- Logs a repair or a service. A service done under a plan moves the plan's next due to the
-- day it was done plus the plan's interval, unless a later service of that plan is already
-- logged (then the plan stays). The day it had before is kept, so taking the record back can
-- restore it. With status (and the asset's version), the asset's status changes too: a repair
-- logged when it came back sets it back in use.
create function api.log_maintenance(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.assets;
  v_kind text := private.jtext(p, 'kind', 10);
  v_plan_id uuid := private.juuid(p, 'plan_id');
  v_plan public.maintenance_plans;
  v_done date := private.jdate(p, 'done_on');
  v_work text := private.jtext(p, 'work', 500);
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_done_by text := private.jtext(p, 'done_by', 120);
  v_cost bigint := private.jint(p, 'cost_cents');
  v_status text := private.jtext(p, 'status', 20);
  v_before date;
  v_after date;
  v_record public.maintenance_records;
  v_old_status public.asset_status;
begin
  perform private.assert_keys(p, array['asset_id', 'version', 'kind', 'plan_id', 'done_on', 'work', 'supplier_id',
                                       'done_by', 'cost_cents', 'status'], 'a repair or service');
  v := private.asset_for(private.juuid(p, 'asset_id'), 'assets.edit', true);
  perform private.asset_serviceable(v);
  if v_kind is null or v_kind not in ('repair', 'service') then
    raise exception 'MAKOLA_INVALID_INPUT: kind: say whether it was a repair or a service' using errcode = 'P0001';
  end if;
  perform private.check_done_on(v, v_done);
  if v_work is null then
    raise exception 'MAKOLA_INVALID_INPUT: work: say what was done' using errcode = 'P0001';
  end if;
  perform private.check_maintenance_supplier(v_supplier, null);
  if v_cost is not null and not private.asset_can(v.location_id, 'assets.costs') then
    raise exception 'MAKOLA_FORBIDDEN: costs need assets.costs' using errcode = 'P0001';
  end if;
  if v_cost is not null and v_cost not between 0 and 99999999999 then
    raise exception 'MAKOLA_INVALID_INPUT: cost_cents: the cost is not a usable amount' using errcode = 'P0001';
  end if;
  if v_status is not null and v_status not in ('in_use', 'in_storage', 'in_repair', 'out_of_service') then
    raise exception 'MAKOLA_INVALID_INPUT: status: choose in use, in storage, in repair or out of service'
      using errcode = 'P0001';
  end if;
  if v_status is not null and v_status <> v.status::text then
    perform private.asset_version(v, p);
  end if;

  if v_plan_id is not null then
    if v_kind <> 'service' then
      raise exception 'MAKOLA_INVALID_INPUT: plan_id: only a service is done under a plan' using errcode = 'P0001';
    end if;
    select * into v_plan from public.maintenance_plans where id = v_plan_id and asset_id = v.id for update;
    if not found then
      raise exception 'MAKOLA_INVALID_INPUT: plan_id: that plan is not this asset''s' using errcode = 'P0001';
    end if;
    if not v_plan.is_active then
      raise exception 'MAKOLA_INVALID_INPUT: plan_id: that plan is paused; switch it on first' using errcode = 'P0001';
    end if;
    -- Only the latest service of a plan sets its next day.
    if not exists (select 1 from public.maintenance_records r
                   where r.plan_id = v_plan.id and r.removed_at is null and r.done_on > v_done) then
      v_before := v_plan.next_due;
      v_after := private.service_after(v_done, v_plan.every_count, v_plan.every_unit);
      update public.maintenance_plans set next_due = v_after, version = version + 1 where id = v_plan.id;
    end if;
  end if;

  insert into public.maintenance_records (asset_id, kind, plan_id, done_on, work, supplier_id, done_by, cost_cents,
                                          plan_due_before, plan_due_after, created_by)
  values (v.id, v_kind::public.maintenance_kind, v_plan_id, v_done, v_work, v_supplier,
          case when v_supplier is null then v_done_by end, v_cost, v_before, v_after, private.my_staff_id())
  returning * into v_record;
  perform private.audit('asset.maintenance_logged', 'asset', v.id, null,
                        jsonb_build_object('id', v_record.id) || private.maintenance_facts(v_record),
                        null, v.location_id);

  if v_status is not null and v_status <> v.status::text then
    v_old_status := v.status;
    update public.assets set status = v_status::public.asset_status, version = version + 1 where id = v.id
    returning * into v;
    perform private.audit('asset.changed', 'asset', v.id, jsonb_build_object('status', v_old_status),
                          jsonb_build_object('status', v.status), null, v.location_id);
  end if;
  return jsonb_build_object('id', v_record.id, 'plan_next_due', v_after,
                            'version', (select a.version from public.assets a where a.id = v.id));
end;
$$;
revoke all on function api.log_maintenance(jsonb) from public, anon;
grant execute on function api.log_maintenance(jsonb) to authenticated;

-- Corrects a repair or service: the day, the work, who did it and the cost. Its kind and plan
-- stay (take it back and log it again for those). When it set its plan's next day and nothing
-- has changed that day since, a new day done moves the plan with it.
create function api.correct_maintenance(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.maintenance_records;
  v_record public.maintenance_records;
  v public.assets;
  v_plan public.maintenance_plans;
  v_costs boolean;
  v_diff jsonb;
  v_after date;
begin
  perform private.assert_keys(p, array['id', 'version', 'done_on', 'work', 'supplier_id', 'done_by', 'cost_cents'],
                              'correcting a repair or service');
  select * into v_old from public.maintenance_records where id = private.juuid(p, 'id') for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: there is no such repair or service' using errcode = 'P0001';
  end if;
  v := private.asset_for(v_old.asset_id, 'assets.edit', true);
  perform private.asset_serviceable(v);
  if private.jint(p, 'version') is distinct from v_old.version then
    raise exception 'MAKOLA_STALE: someone changed this record in the meantime; look at it again' using errcode = 'P0001';
  end if;
  if v_old.removed_at is not null then
    raise exception 'MAKOLA_INVALID_INPUT: this record was taken back' using errcode = 'P0001';
  end if;
  v_costs := private.asset_can(v.location_id, 'assets.costs');

  v_record := v_old;
  v_record.done_on := private.jdate(p, 'done_on');
  v_record.work := private.jtext(p, 'work', 500);
  v_record.supplier_id := private.juuid(p, 'supplier_id');
  v_record.done_by := case when v_record.supplier_id is null then private.jtext(p, 'done_by', 120) end;
  -- A cost is never overwritten by someone who cannot see it.
  if v_costs then
    v_record.cost_cents := private.jint(p, 'cost_cents');
  elsif p ? 'cost_cents' and jsonb_typeof(p -> 'cost_cents') <> 'null' then
    raise exception 'MAKOLA_FORBIDDEN: costs need assets.costs' using errcode = 'P0001';
  end if;
  perform private.check_done_on(v, v_record.done_on);
  if v_record.work is null then
    raise exception 'MAKOLA_INVALID_INPUT: work: say what was done' using errcode = 'P0001';
  end if;
  perform private.check_maintenance_supplier(v_record.supplier_id, v_old.supplier_id);
  if v_record.cost_cents is not null and v_record.cost_cents not between 0 and 99999999999 then
    raise exception 'MAKOLA_INVALID_INPUT: cost_cents: the cost is not a usable amount' using errcode = 'P0001';
  end if;

  v_diff := private.json_diff(private.maintenance_facts(v_old), private.maintenance_facts(v_record));
  if v_diff -> 'after' = '{}'::jsonb then
    return jsonb_build_object('id', v_old.id, 'version', v_old.version, 'changed', false);
  end if;

  if v_old.plan_due_after is not null and v_record.done_on <> v_old.done_on then
    select * into v_plan from public.maintenance_plans where id = v_old.plan_id for update;
    if v_plan.next_due = v_old.plan_due_after
       and not exists (select 1 from public.maintenance_records r
                       where r.plan_id = v_plan.id and r.removed_at is null and r.id <> v_old.id
                         and r.done_on > v_record.done_on) then
      v_after := private.service_after(v_record.done_on, v_plan.every_count, v_plan.every_unit);
      update public.maintenance_plans set next_due = v_after, version = version + 1 where id = v_plan.id;
      v_record.plan_due_after := v_after;
    end if;
  end if;

  update public.maintenance_records
  set done_on = v_record.done_on, work = v_record.work, supplier_id = v_record.supplier_id,
      done_by = v_record.done_by, cost_cents = v_record.cost_cents, plan_due_after = v_record.plan_due_after,
      version = version + 1
  where id = v_old.id
  returning * into v_record;
  perform private.audit('asset.maintenance_corrected', 'asset', v.id,
                        jsonb_build_object('kind', v_old.kind, 'done_on', v_old.done_on) || (v_diff -> 'before'),
                        jsonb_build_object('kind', v_record.kind, 'done_on', v_record.done_on) || (v_diff -> 'after'),
                        null, v.location_id);
  return jsonb_build_object('id', v_record.id, 'version', v_record.version, 'changed', true,
                            'plan_next_due', v_after);
end;
$$;
revoke all on function api.correct_maintenance(jsonb) from public, anon;
grant execute on function api.correct_maintenance(jsonb) to authenticated;

-- Takes a repair or service back (logged by mistake), with a reason. It stays in the history,
-- struck through. A service of a plan whose day it set (nobody set the day by hand since) puts
-- the plan as if it had never been logged: an interval after the latest service of the plan that
-- still stands, or with none left, the day the plan had before these services.
create function api.take_back_maintenance(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_record public.maintenance_records;
  v public.assets;
  v_plan public.maintenance_plans;
  v_reason text := private.jtext(p, 'reason', 300);
  v_due date;
  v_prior public.maintenance_records;
  v_steps integer := 0;
  v_restored boolean := false;
begin
  perform private.assert_keys(p, array['id', 'version', 'reason'], 'taking back a repair or service');
  select * into v_record from public.maintenance_records where id = private.juuid(p, 'id') for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: there is no such repair or service' using errcode = 'P0001';
  end if;
  v := private.asset_for(v_record.asset_id, 'assets.edit', true);
  perform private.asset_serviceable(v);
  if v_record.removed_at is not null then
    return jsonb_build_object('id', v_record.id, 'plan_restored', false, 'plan_next_due', null);
  end if;
  if private.jint(p, 'version') is distinct from v_record.version then
    raise exception 'MAKOLA_STALE: someone changed this record in the meantime; look at it again' using errcode = 'P0001';
  end if;
  if v_reason is null then
    raise exception 'MAKOLA_INVALID_INPUT: reason: say why it is taken back' using errcode = 'P0001';
  end if;

  update public.maintenance_records
  set removed_at = now(), removed_by = private.my_staff_id(), removed_reason = v_reason, version = version + 1
  where id = v_record.id;

  if v_record.plan_id is not null then
    select * into v_plan from public.maintenance_plans where id = v_record.plan_id for update;
    -- Only when the plan's day is still the one this service gave it (nobody set it by hand since).
    if v_plan.next_due in (v_record.plan_due_after,
                           private.service_after(v_record.done_on, v_plan.every_count, v_plan.every_unit)) then
      if exists (select 1 from public.maintenance_records r
                 where r.plan_id = v_plan.id and r.removed_at is null and r.id <> v_record.id) then
        -- An interval after the latest service of the plan that still stands.
        select private.service_after(max(r.done_on), v_plan.every_count, v_plan.every_unit) into v_due
        from public.maintenance_records r
        where r.plan_id = v_plan.id and r.removed_at is null and r.id <> v_record.id;
      else
        -- None stands: the day the plan had before these services, going back past every one
        -- taken back.
        v_due := coalesce(v_record.plan_due_before,
                          (select r.plan_due_before from public.maintenance_records r
                           where r.plan_id = v_plan.id and r.id <> v_record.id and r.plan_due_before is not null
                           order by r.created_at desc limit 1));
        loop
          v_steps := v_steps + 1;
          exit when v_steps > 100 or v_due is null;
          select r.* into v_prior from public.maintenance_records r
          where r.plan_id = v_plan.id and r.id <> v_record.id and r.plan_due_after = v_due
            and r.plan_due_before is not null and r.plan_due_before <> v_due
          order by r.created_at desc limit 1;
          exit when not found;
          v_due := v_prior.plan_due_before;
        end loop;
      end if;
      if v_due is not null and v_due <> v_plan.next_due then
        update public.maintenance_plans set next_due = v_due, version = version + 1 where id = v_plan.id;
        v_restored := true;
      end if;
    end if;
  end if;
  perform private.audit('asset.maintenance_taken_back', 'asset', v.id,
                        jsonb_build_object('id', v_record.id) || private.maintenance_facts(v_record),
                        jsonb_build_object('reason', v_reason, 'plan_next_due', v_due), null, v.location_id);
  return jsonb_build_object('id', v_record.id, 'plan_restored', v_restored, 'plan_next_due', v_due);
end;
$$;
revoke all on function api.take_back_maintenance(jsonb) from public, anon;
grant execute on function api.take_back_maintenance(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. The Maintenance page
-- ---------------------------------------------------------------------------
-- The plans of a location's assets in use, with their asset, matching every word (already
-- escaped for like).
create function private.location_plans(p_location uuid, p_words text[])
returns table (id uuid, name text, every_count integer, every_unit public.service_interval, next_due date,
               is_active boolean, version integer, supplier_id uuid, supplier text, asset_id uuid, tag text,
               asset_name text, place text, last_done date)
language sql
stable
security definer
set search_path = ''
as $$
  select pl.id, pl.name, pl.every_count, pl.every_unit, pl.next_due, pl.is_active, pl.version, pl.supplier_id,
         s.name, a.id, a.tag, a.name, p2.name,
         (select max(r.done_on) from public.maintenance_records r where r.plan_id = pl.id and r.removed_at is null)
  from public.maintenance_plans pl
  join public.assets a on a.id = pl.asset_id and a.location_id = p_location and a.status <> 'retired'
  left join public.suppliers s on s.id = pl.supplier_id
  left join public.places p2 on p2.id = a.place_id
  where not exists (select 1 from unnest(p_words) w
                    where not (lower(a.tag) like '%' || w || '%' or lower(a.name) like '%' || w || '%'
                               or lower(pl.name) like '%' || w || '%'
                               or lower(coalesce(s.name, '')) like '%' || w || '%'));
$$;
revoke all on function private.location_plans(uuid, text[]) from public, anon, authenticated;

-- What needs doing and what was done at a location. Show: due (plans due within 30 days or
-- late), repair (assets in repair), log (repairs and services done, newest first; taken-back
-- ones included and marked) or plans (every plan of the assets in use). Words that must all
-- match the asset's tag or name, the plan or the work; for the log a kind, a supplier and days
-- from and to. Each choice's count follows the words.
create function api.maintenance_list(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_location uuid := private.juuid(p, 'location_id');
  v_show text := coalesce(private.jtext(p, 'show', 20), 'due');
  v_search text := private.jtext(p, 'search', 120);
  v_kind text := private.jtext(p, 'kind', 10);
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_from date := private.jdate(p, 'from');
  v_to date := private.jdate(p, 'to');
  v_page integer := greatest(1, coalesce(private.jint(p, 'page'), 1)::integer);
  v_size integer := least(200, greatest(1, coalesce(private.jint(p, 'size'), 50)::integer));
  v_costs boolean;
  v_today date;
  v_words text[];
  v_counts jsonb;
  v_rows jsonb;
  v_total bigint;
  v_cost bigint;
begin
  perform private.assert_keys(p, array['location_id', 'show', 'search', 'kind', 'supplier_id', 'from', 'to', 'page',
                                       'size'], 'the maintenance list');
  if v_location is null or not private.asset_can(v_location, 'assets.view') then
    raise exception 'MAKOLA_FORBIDDEN: maintenance needs assets.view at this location' using errcode = 'P0001';
  end if;
  if v_show not in ('due', 'repair', 'log', 'plans') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown choice to show' using errcode = 'P0001';
  end if;
  if v_kind is not null and v_kind not in ('repair', 'service') then
    raise exception 'MAKOLA_INVALID_INPUT: kind: repair or service' using errcode = 'P0001';
  end if;
  v_costs := private.asset_can(v_location, 'assets.costs');
  v_today := private.location_today(v_location);
  v_words := array(select replace(replace(replace(lower(w), '\', '\\'), '%', '\%'), '_', '\_')
                   from regexp_split_to_table(coalesce(v_search, ''), '\s+') w where w <> '');

  v_counts := jsonb_build_object(
    'due', (select count(*) from private.location_plans(v_location, v_words) where is_active and next_due <= v_today + 30),
    'late', (select count(*) from private.location_plans(v_location, v_words) where is_active and next_due < v_today),
    'plans', (select count(*) from private.location_plans(v_location, v_words)),
    'repair', (select count(*) from public.assets a
               where a.location_id = v_location and a.status = 'in_repair'
                 and not exists (select 1 from unnest(v_words) w
                                 where not (lower(a.tag) like '%' || w || '%' or lower(a.name) like '%' || w || '%'))),
    'log', (select count(*) from public.maintenance_records r
            join public.assets a on a.id = r.asset_id and a.location_id = v_location
            left join public.suppliers s on s.id = r.supplier_id
            where r.removed_at is null
              and not exists (select 1 from unnest(v_words) w
                              where not (lower(a.tag) like '%' || w || '%' or lower(a.name) like '%' || w || '%'
                                         or lower(r.work) like '%' || w || '%'
                                         or lower(coalesce(s.name, r.done_by, '')) like '%' || w || '%'))));

  if v_show in ('due', 'plans') then
    select count(*) into v_total from private.location_plans(v_location, v_words)
    where v_show = 'plans' or (is_active and next_due <= v_today + 30);
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', x.id, 'name', x.name, 'every_count', x.every_count, 'every_unit', x.every_unit,
             'next_due', x.next_due, 'late', x.is_active and x.next_due < v_today, 'is_active', x.is_active,
             'version', x.version, 'supplier_id', x.supplier_id, 'supplier', x.supplier, 'last_done', x.last_done,
             'asset', jsonb_build_object('id', x.asset_id, 'tag', x.tag, 'name', x.asset_name, 'place', x.place))
             order by x.n), '[]')
    into v_rows
    from (select m.*,
                 row_number() over (order by not m.is_active, m.next_due, length(m.tag), m.tag, lower(m.name)) as n
          from private.location_plans(v_location, v_words) m
          where v_show = 'plans' or (m.is_active and m.next_due <= v_today + 30)) x
    where x.n > (v_page - 1) * v_size and x.n <= v_page * v_size;
  elsif v_show = 'repair' then
    select count(*) into v_total from public.assets a
    where a.location_id = v_location and a.status = 'in_repair'
      and not exists (select 1 from unnest(v_words) w
                      where not (lower(a.tag) like '%' || w || '%' or lower(a.name) like '%' || w || '%'));
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', x.id, 'tag', x.tag, 'name', x.name, 'version', x.version, 'place', x.place,
             'since', x.since,
             'last_repair', x.last_repair) order by x.n), '[]')
    into v_rows
    from (select a.id, a.tag, a.name, a.version, pl.name as place,
                 (select max(g.occurred_at) from public.audit_logs g
                  where g.entity_type = 'asset' and g.entity_id = a.id and g.after ->> 'status' = 'in_repair') as since,
                 (select jsonb_build_object('id', r.id, 'done_on', r.done_on, 'work', r.work,
                                            'done_by', coalesce(s.name, r.done_by))
                  from public.maintenance_records r left join public.suppliers s on s.id = r.supplier_id
                  where r.asset_id = a.id and r.kind = 'repair' and r.removed_at is null
                  order by r.done_on desc, r.created_at desc limit 1) as last_repair,
                 row_number() over (order by length(a.tag), a.tag) as n
          from public.assets a
          left join public.places pl on pl.id = a.place_id
          where a.location_id = v_location and a.status = 'in_repair'
            and not exists (select 1 from unnest(v_words) w
                            where not (lower(a.tag) like '%' || w || '%' or lower(a.name) like '%' || w || '%'))) x
    where x.n > (v_page - 1) * v_size and x.n <= v_page * v_size;
  else
    with logged as (
      select r.*, a.tag, a.name as asset_name, coalesce(s.name, r.done_by) as who,
             (select pl.name from public.maintenance_plans pl where pl.id = r.plan_id) as plan_name
      from public.maintenance_records r
      join public.assets a on a.id = r.asset_id and a.location_id = v_location
      left join public.suppliers s on s.id = r.supplier_id
      where (v_kind is null or r.kind = v_kind::public.maintenance_kind)
        and (v_supplier is null or r.supplier_id = v_supplier)
        and (v_from is null or r.done_on >= v_from)
        and (v_to is null or r.done_on <= v_to)
        and not exists (select 1 from unnest(v_words) w
                        where not (lower(a.tag) like '%' || w || '%' or lower(a.name) like '%' || w || '%'
                                   or lower(r.work) like '%' || w || '%'
                                   or lower(coalesce(s.name, r.done_by, '')) like '%' || w || '%'))
    ),
    numbered as (
      select l.*, row_number() over (order by l.done_on desc, l.created_at desc) as n from logged l
    )
    select (select count(*) from logged),
           case when v_costs then (select coalesce(sum(cost_cents), 0) from logged where removed_at is null) end,
           coalesce((select jsonb_agg(jsonb_build_object(
             'id', x.id, 'kind', x.kind, 'done_on', x.done_on, 'work', x.work, 'done_by', x.who,
             'plan', x.plan_name, 'cost_cents', case when v_costs then x.cost_cents end,
             'removed', x.removed_at is not null,
             'asset', jsonb_build_object('id', x.asset_id, 'tag', x.tag, 'name', x.asset_name)) order by x.n)
             from numbered x where x.n > (v_page - 1) * v_size and x.n <= v_page * v_size), '[]')
    into v_total, v_cost, v_rows;
  end if;

  return jsonb_build_object('today', v_today, 'costs', v_costs, 'counts', v_counts, 'total', v_total,
                            'page', v_page, 'size', v_size, 'rows', v_rows, 'cost_cents', v_cost);
end;
$$;
revoke all on function api.maintenance_list(jsonb) from public, anon;
grant execute on function api.maintenance_list(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. The asset page and the list, restated
-- ---------------------------------------------------------------------------
-- As in 0097, with the latest ten repairs and services of any year (and what correcting one
-- needs) under "records".
create or replace function api.asset(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.assets := private.asset_for(p_id, 'assets.view');
  v_costs boolean := private.asset_can(v.location_id, 'assets.costs');
  v_today date := private.location_today(v.location_id);
  v_year date := date_trunc('year', v_today)::date;
begin
  return private.asset_json(v, v_costs) || jsonb_build_object(
    'can', jsonb_build_object(
      'edit', v.status <> 'retired' and private.asset_can(v.location_id, 'assets.edit'),
      'move', v.status <> 'retired' and private.asset_can(v.location_id, 'assets.move'),
      'retire', v.status <> 'retired' and private.asset_can(v.location_id, 'assets.retire'),
      'bring_back', v.status = 'retired' and private.asset_can(v.location_id, 'assets.retire'),
      'costs', v_costs),
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pl.id, 'name', pl.name, 'every_count', pl.every_count, 'every_unit', pl.every_unit,
        'next_due', pl.next_due, 'late', pl.is_active and v.status <> 'retired' and pl.next_due < v_today,
        'supplier_id', pl.supplier_id,
        'supplier', (select s.name from public.suppliers s where s.id = pl.supplier_id),
        'is_active', pl.is_active, 'version', pl.version,
        'last_done', (select max(r.done_on) from public.maintenance_records r
                      where r.plan_id = pl.id and r.removed_at is null))
        order by not pl.is_active, pl.next_due)
      from public.maintenance_plans pl where pl.asset_id = v.id), '[]'),
    'this_year', jsonb_build_object(
      'from', v_year,
      'count', (select count(*) from public.maintenance_records r
                where r.asset_id = v.id and r.removed_at is null and r.done_on >= v_year),
      'cost_cents', case when v_costs then (select coalesce(sum(r.cost_cents), 0) from public.maintenance_records r
                                            where r.asset_id = v.id and r.removed_at is null and r.done_on >= v_year) end,
      'records', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', r.id, 'kind', r.kind, 'done_on', r.done_on, 'work', r.work,
          'cost_cents', case when v_costs then r.cost_cents end) order by r.done_on desc, r.created_at desc)
        from public.maintenance_records r
        where r.asset_id = v.id and r.removed_at is null and r.done_on >= v_year), '[]')),
    -- The latest repairs and services of any year, with what correcting one needs (0098).
    'records', coalesce((
      select jsonb_agg(x.e order by x.done_on desc, x.created_at desc)
      from (select r.done_on, r.created_at, jsonb_build_object(
              'id', r.id, 'kind', r.kind, 'done_on', r.done_on, 'work', r.work, 'version', r.version,
              'plan_id', r.plan_id, 'plan', (select pl.name from public.maintenance_plans pl where pl.id = r.plan_id),
              'supplier_id', r.supplier_id, 'done_by', r.done_by,
              'who', coalesce((select s.name from public.suppliers s where s.id = r.supplier_id), r.done_by),
              'cost_cents', case when v_costs then r.cost_cents end,
              'moved_plan', r.plan_due_after is not null,
              'files', (select count(*) from public.asset_files f
                        where f.maintenance_id = r.id and f.removed_at is null and (not f.shows_cost or v_costs))) as e
            from public.maintenance_records r
            where r.asset_id = v.id and r.removed_at is null
            order by r.done_on desc, r.created_at desc limit 10) x), '[]'),
    'records_total', (select count(*) from public.maintenance_records r where r.asset_id = v.id and r.removed_at is null),
    'files', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'kind', f.kind, 'title', f.title, 'path', f.storage_path, 'content_type', f.content_type,
        'bytes', f.bytes, 'added_at', f.added_at, 'maintenance_id', f.maintenance_id,
        'maintenance', (select jsonb_build_object('kind', r.kind, 'done_on', r.done_on, 'work', r.work)
                        from public.maintenance_records r where r.id = f.maintenance_id))
        order by f.added_at desc)
      from public.asset_files f
      where f.asset_id = v.id and f.removed_at is null and (not f.shows_cost or v_costs)), '[]'),
    'parts', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'tag', s.tag, 'quantity', s.quantity, 'status', s.status)
                       order by length(s.tag), s.tag)
      from public.assets s where s.split_from = v.id and private.asset_can(s.location_id, 'assets.view')), '[]'));
end;
$$;
revoke all on function api.asset(uuid) from public, anon;
grant execute on function api.asset(uuid) to authenticated;

-- As in 0097, with make, model, the day bought and the supplier on every row, and for those who
-- see costs the price, what was paid, the useful life and the estimated value (for the export).
create or replace function api.asset_list(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_location uuid := private.juuid(p, 'location_id');
  v_show text := coalesce(private.jtext(p, 'show', 20), 'all');
  v_search text := private.jtext(p, 'search', 120);
  v_category uuid := private.juuid(p, 'category_id');
  v_place uuid := private.juuid(p, 'place_id');
  v_division uuid := private.juuid(p, 'division_id');
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_sort text := coalesce(private.jtext(p, 'sort', 20), 'tag');
  v_desc boolean := coalesce(private.jtext(p, 'dir', 4), 'asc') = 'desc';
  v_page integer := greatest(1, coalesce(private.jint(p, 'page'), 1)::integer);
  v_size integer := least(200, greatest(1, coalesce(private.jint(p, 'size'), 50)::integer));
  v_today date;
  v_costs boolean;
  v_words text[];
  v_result jsonb;
begin
  perform private.assert_keys(p, array['location_id', 'show', 'search', 'category_id', 'place_id', 'division_id',
                                       'supplier_id', 'sort', 'dir', 'page', 'size'], 'the asset list');
  if v_location is null or not private.asset_can(v_location, 'assets.view') then
    raise exception 'MAKOLA_FORBIDDEN: assets need assets.view at this location' using errcode = 'P0001';
  end if;
  if v_show not in ('all', 'service', 'repair', 'warranty', 'no_place', 'retired') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown choice of assets to show' using errcode = 'P0001';
  end if;
  if v_sort not in ('tag', 'name', 'category', 'place', 'assigned', 'status', 'service') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown sort' using errcode = 'P0001';
  end if;
  v_today := private.location_today(v_location);
  v_costs := private.asset_can(v_location, 'assets.costs');
  -- Each word is matched as written: % and _ are not wildcards.
  v_words := array(select replace(replace(replace(lower(w), '\', '\\'), '%', '\%'), '_', '\_')
                   from regexp_split_to_table(coalesce(v_search, ''), '\s+') w where w <> '');

  with base as (
    select a.*, private.asset_next_service(a.id) as next_service,
           c.name as category_name, pl.name as place_name, d.name as division_name,
           s.display_name as staff_name
    from public.assets a
    join public.asset_categories c on c.id = a.category_id
    left join public.places pl on pl.id = a.place_id
    left join public.divisions d on d.id = a.division_id
    left join public.staff_members s on s.id = a.assigned_staff_id
    where a.location_id = v_location
      and (v_category is null or a.category_id = v_category)
      and (v_place is null or a.place_id = v_place)
      and (v_division is null or a.division_id = v_division)
      and (v_supplier is null or a.supplier_id = v_supplier
           or exists (select 1 from public.maintenance_records r
                      where r.asset_id = a.id and r.supplier_id = v_supplier and r.removed_at is null))
      and not exists (
        select 1 from unnest(v_words) w
        where not (lower(a.tag) like '%' || w || '%' or lower(a.name) like '%' || w || '%'
                   or lower(coalesce(a.serial_number, '')) like '%' || w || '%'
                   or lower(coalesce(a.make, '')) like '%' || w || '%'
                   or lower(coalesce(a.model, '')) like '%' || w || '%'
                   or lower(c.name) like '%' || w || '%'
                   or lower(coalesce(pl.name, '')) like '%' || w || '%'
                   or lower(coalesce(d.name, '')) like '%' || w || '%'
                   or lower(coalesce(s.display_name, '')) like '%' || w || '%'))
  ),
  shown as (
    select b.*,
           b.status <> 'retired' as is_all,
           b.status <> 'retired' and b.next_service <= v_today + 30 as is_service,
           b.status = 'in_repair' as is_repair,
           b.status <> 'retired' and b.warranty_until between v_today and v_today + 60 as is_warranty,
           b.status <> 'retired' and b.place_id is null as is_no_place,
           b.status = 'retired' as is_retired
    from base b
  ),
  picked as (
    select s.* from shown s
    where case v_show when 'all' then s.is_all when 'service' then s.is_service when 'repair' then s.is_repair
                      when 'warranty' then s.is_warranty when 'no_place' then s.is_no_place else s.is_retired end
  ),
  ordered as (
    select pk.*, row_number() over (order by
      -- Empty values last whichever way.
      case v_sort when 'category' then pk.category_name is null when 'place' then pk.place_name is null
                  when 'assigned' then coalesce(pk.staff_name, pk.division_name) is null
                  when 'service' then pk.next_service is null else false end,
      case when not v_desc then case v_sort
        when 'name' then lower(pk.name) when 'category' then lower(pk.category_name)
        when 'place' then lower(pk.place_name) when 'assigned' then lower(coalesce(pk.staff_name, pk.division_name))
        when 'status' then (array_position(array['in_repair', 'out_of_service', 'in_use', 'in_storage', 'retired'],
                                           pk.status::text))::text
        when 'service' then to_char(pk.next_service, 'YYYY-MM-DD') end end asc,
      case when v_desc then case v_sort
        when 'name' then lower(pk.name) when 'category' then lower(pk.category_name)
        when 'place' then lower(pk.place_name) when 'assigned' then lower(coalesce(pk.staff_name, pk.division_name))
        when 'status' then (array_position(array['in_repair', 'out_of_service', 'in_use', 'in_storage', 'retired'],
                                           pk.status::text))::text
        when 'service' then to_char(pk.next_service, 'YYYY-MM-DD') end end desc,
      case when v_desc and v_sort = 'tag' then length(pk.tag) end desc,
      case when v_desc and v_sort = 'tag' then pk.tag end desc,
      length(pk.tag), pk.tag) as n
    from picked pk
  )
  select jsonb_build_object(
    'today', v_today,
    'counts', (select jsonb_build_object(
      'all', count(*) filter (where is_all), 'service', count(*) filter (where is_service),
      'repair', count(*) filter (where is_repair), 'warranty', count(*) filter (where is_warranty),
      'no_place', count(*) filter (where is_no_place), 'retired', count(*) filter (where is_retired)) from shown),
    'total', (select count(*) from picked),
    'page', v_page, 'size', v_size,
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'tag', o.tag, 'name', o.name, 'quantity', o.quantity, 'category', o.category_name,
        'place', o.place_name, 'division', o.division_name, 'staff', o.staff_name, 'status', o.status,
        'condition', o.condition, 'serial_number', o.serial_number, 'next_service', o.next_service,
        'service_late', o.next_service < v_today, 'warranty_until', o.warranty_until,
        'has_photo', o.photo_path is not null, 'make', o.make, 'model', o.model, 'bought_on', o.bought_on,
        'supplier', (select s.name from public.suppliers s where s.id = o.supplier_id),
        -- For the export (0098): what it cost and is worth, to those who see costs.
        'costs', case when v_costs then jsonb_build_object(
          'price_cents', o.price_cents, 'paid_cents', o.price_cents * o.quantity,
          'useful_life_months', coalesce(o.useful_life_months,
                                         (select c.useful_life_months from public.asset_categories c
                                          where c.id = o.category_id)),
          'value_cents', (select private.asset_value(a2, case when a2.status = 'retired' then a2.retired_on
                                                              else v_today end)
                          from public.assets a2 where a2.id = o.id)) end) order by o.n)
      from ordered o where o.n > (v_page - 1) * v_size and o.n <= v_page * v_size), '[]'))
  into v_result;
  return v_result;
end;
$$;
revoke all on function api.asset_list(jsonb) from public, anon;
grant execute on function api.asset_list(jsonb) to authenticated;
