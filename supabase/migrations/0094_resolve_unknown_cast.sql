-- 0094: api.resolve_unknown_order (0093) assigned a text CASE to a
-- fulfillment_status variable. It worked through the implicit input cast, but
-- plpgsql_check flags it. Restated with typed values; behaviour is unchanged.

CREATE OR REPLACE FUNCTION api.resolve_unknown_order(p_group_id uuid, p_outcome text, p_expected_version integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_actor record;
  v_to public.fulfillment_status;
begin
  select * into v_group from public.fulfillment_groups where id = p_group_id for update;
  if v_group.id is null or private.my_staff_id() is null
     or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if not private.has_permission('orders.cancel.after_accept', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: a manager settles orders nobody marked collected' using errcode = 'P0001';
  end if;
  if p_outcome is null or p_outcome not in ('collected', 'no_show') then
    raise exception 'MAKOLA_INVALID_INPUT: choose collected or no_show' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_group.version then
    raise exception 'MAKOLA_STALE: group % is % at version %', v_group.label, v_group.status, v_group.version
      using errcode = 'P0001',
            detail = jsonb_build_object('status', v_group.status, 'version', v_group.version)::text;
  end if;
  if v_group.status <> 'ready' or v_group.unknown_at is null then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: % is not waiting for a decision', v_group.label
      using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = v_group.order_id for update;
  select * into v_actor from private.event_actor();
  v_to := case when p_outcome = 'collected' then 'completed'::public.fulfillment_status else 'cancelled'::public.fulfillment_status end;

  update public.fulfillment_groups set
    status = v_to,
    version = version + 1,
    completed_at = case when v_to = 'completed' then now() else completed_at end,
    cancelled_at = case when v_to = 'cancelled' then now() else cancelled_at end,
    cancel_reason = case when v_to = 'cancelled' then 'Not collected' else cancel_reason end,
    -- Food that was made is not refunded by itself, as for an order past its deadline (0014).
    charge_kept = case when v_to = 'cancelled' then true else charge_kept end
  where id = v_group.id
  returning * into v_group;

  insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                   actor_id, device_id, note)
  values (v_group.order_id, v_group.id, 'status_changed', 'ready', v_to::text, v_actor.actor_kind, v_actor.actor_id,
          v_actor.device_id, case when v_to = 'completed' then 'Collected' else 'Not collected' end);
  perform private.audit(case when v_to = 'completed' then 'order.collected_later' else 'order.not_collected' end,
                        'fulfillment_group', v_group.id, jsonb_build_object('status', 'ready'),
                        jsonb_build_object('status', v_to), v_group.division_id, v_order.location_id);

  if v_to = 'cancelled' then
    update public.notification_outbox set status = 'withdrawn'
    where order_id = v_order.id and status = 'queued' and kind in ('order_ready', 'pickup_reminder');
    -- Unpaid: the pending payment is void once nothing is left to collect. Paid stays paid.
    if not exists (select 1 from public.fulfillment_groups
                   where order_id = v_order.id and status not in ('cancelled', 'completed')) then
      update public.payments set status = 'cancelled', updated_at = now()
      where order_id = v_order.id and status = 'pending';
    end if;
  end if;
  -- Collected but unpaid stays owed, in the till's Unpaid list.

  perform private.refresh_payment_status(v_order.id);
  perform private.refresh_order_status(v_order.id);
  perform private.signal_group(v_group.id);
  return jsonb_build_object('id', v_group.id, 'status', v_group.status, 'version', v_group.version);
end;
$function$

;

revoke all on function api.resolve_unknown_order(uuid, text, integer) from public, anon;
grant execute on function api.resolve_unknown_order(uuid, text, integer) to authenticated;
