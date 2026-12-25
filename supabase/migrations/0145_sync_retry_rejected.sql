-- Phase L (ADR-133), found by the end-to-end run: the cloud wrote a rejected event
-- into sync.inbox, so when the site sent it again (after the cause was fixed) it was
-- answered "duplicate" and its row was never applied. Only an applied event is a
-- duplicate now; a rejected one is judged again, and when it applies, its open
-- failures are closed as replayed.
--
-- api.site_retry_uploads: at a site, a manager sends its rejected events again (the
-- site health page, L4).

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

create function api.site_retry_uploads()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_site public.sites;
  v_staff uuid;
  v_count integer;
begin
  select * into v_site from public.sites where id = private.deployment_site_id();
  if v_site.id is null then
    raise exception 'MAKOLA_FORBIDDEN: only a site server sends uploads' using errcode = 'P0001';
  end if;
  v_staff := private.require_device_manager(v_site.location_id);
  delete from sync.outbox_delivery where result = 'rejected';
  get diagnostics v_count = row_count;
  update sync.failures set resolved_at = now(), resolution = 'replayed', resolved_by_staff_id = v_staff
  where direction = 'upload' and resolved_at is null;
  return jsonb_build_object('retried', v_count);
end;
$$;

revoke all on function api.site_retry_uploads() from public, anon;
grant execute on function api.site_retry_uploads() to authenticated;

select sync.guard_triggers();
