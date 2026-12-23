


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "api";


ALTER SCHEMA "api" OWNER TO "postgres";


CREATE SCHEMA IF NOT EXISTS "private";


ALTER SCHEMA "private" OWNER TO "postgres";


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE TYPE "public"."approval_method" AS ENUM (
    'password',
    'password_totp',
    'pin'
);


ALTER TYPE "public"."approval_method" OWNER TO "postgres";


CREATE TYPE "public"."audit_actor_kind" AS ENUM (
    'staff',
    'customer',
    'device',
    'system'
);


ALTER TYPE "public"."audit_actor_kind" OWNER TO "postgres";


CREATE TYPE "public"."customer_created_via" AS ENUM (
    'online_signup',
    'guest_checkout',
    'pos',
    'integration'
);


ALTER TYPE "public"."customer_created_via" OWNER TO "postgres";


CREATE TYPE "public"."device_capability" AS ENUM (
    'kds.view',
    'kds.transition',
    'kds.complete',
    'kds.reprint',
    'print.receive',
    'pos.station',
    'display.view'
);


ALTER TYPE "public"."device_capability" OWNER TO "postgres";


CREATE TYPE "public"."device_kind" AS ENUM (
    'local_bridge',
    'kds_display',
    'pos_terminal',
    'customer_display',
    'site_server'
);


ALTER TYPE "public"."device_kind" OWNER TO "postgres";


CREATE TYPE "public"."device_status" AS ENUM (
    'pending_pairing',
    'active',
    'revoked'
);


ALTER TYPE "public"."device_status" OWNER TO "postgres";


CREATE TYPE "public"."event_actor_kind" AS ENUM (
    'customer',
    'staff',
    'device',
    'system',
    'integration'
);


ALTER TYPE "public"."event_actor_kind" OWNER TO "postgres";


CREATE TYPE "public"."fulfillment_method" AS ENUM (
    'pickup',
    'delivery',
    'counter_handover'
);


ALTER TYPE "public"."fulfillment_method" OWNER TO "postgres";


CREATE TYPE "public"."fulfillment_status" AS ENUM (
    'held',
    'pending',
    'accepted',
    'preparing',
    'ready',
    'out_for_delivery',
    'completed',
    'cancelled'
);


ALTER TYPE "public"."fulfillment_status" OWNER TO "postgres";


CREATE TYPE "public"."hold_reason" AS ENUM (
    'awaiting_payment',
    'scheduled'
);


ALTER TYPE "public"."hold_reason" OWNER TO "postgres";


CREATE TYPE "public"."inventory_mode" AS ENUM (
    'untracked',
    'tracked',
    'tracked_allow_negative'
);


ALTER TYPE "public"."inventory_mode" OWNER TO "postgres";


CREATE TYPE "public"."kds_layout" AS ENUM (
    'lanes',
    'tiles',
    'list'
);


ALTER TYPE "public"."kds_layout" OWNER TO "postgres";


CREATE TYPE "public"."modifier_selection" AS ENUM (
    'single',
    'multiple'
);


ALTER TYPE "public"."modifier_selection" OWNER TO "postgres";


CREATE TYPE "public"."movement_reason" AS ENUM (
    'receipt',
    'sale',
    'return',
    'adjustment',
    'transfer_in',
    'transfer_out',
    'waste',
    'count'
);


ALTER TYPE "public"."movement_reason" OWNER TO "postgres";


CREATE TYPE "public"."notification_status" AS ENUM (
    'queued',
    'sending',
    'sent',
    'failed',
    'withdrawn'
);


ALTER TYPE "public"."notification_status" OWNER TO "postgres";


CREATE TYPE "public"."offering_status" AS ENUM (
    'draft',
    'active',
    'hidden',
    'archived'
);


ALTER TYPE "public"."offering_status" OWNER TO "postgres";


CREATE TYPE "public"."order_channel" AS ENUM (
    'online',
    'pos',
    'phone',
    'integration'
);


ALTER TYPE "public"."order_channel" OWNER TO "postgres";


CREATE TYPE "public"."order_payment_status" AS ENUM (
    'unpaid',
    'pending',
    'partially_paid',
    'paid',
    'partially_refunded',
    'refunded',
    'voided'
);


ALTER TYPE "public"."order_payment_status" OWNER TO "postgres";


CREATE TYPE "public"."order_status" AS ENUM (
    'placed',
    'scheduled',
    'awaiting_payment',
    'in_progress',
    'ready',
    'completed',
    'cancelled'
);


ALTER TYPE "public"."order_status" OWNER TO "postgres";


CREATE TYPE "public"."origin_app" AS ENUM (
    'kitchen',
    'store',
    'pos',
    'integration',
    'landing'
);


ALTER TYPE "public"."origin_app" OWNER TO "postgres";


CREATE TYPE "public"."payment_method" AS ENUM (
    'pay_at_pickup',
    'cash',
    'card_present',
    'card_online',
    'other'
);


ALTER TYPE "public"."payment_method" OWNER TO "postgres";


CREATE TYPE "public"."payment_status" AS ENUM (
    'pending',
    'authorized',
    'succeeded',
    'failed',
    'cancelled',
    'refunded',
    'partially_refunded'
);


ALTER TYPE "public"."payment_status" OWNER TO "postgres";


CREATE TYPE "public"."permission_scope" AS ENUM (
    'outlet',
    'location',
    'platform'
);


ALTER TYPE "public"."permission_scope" OWNER TO "postgres";


CREATE TYPE "public"."product_kind" AS ENUM (
    'prepared_food',
    'packaged_good',
    'fresh_produce',
    'beverage',
    'household',
    'other'
);


ALTER TYPE "public"."product_kind" OWNER TO "postgres";


CREATE TYPE "public"."record_origin" AS ENUM (
    'cloud',
    'site'
);


ALTER TYPE "public"."record_origin" OWNER TO "postgres";


CREATE TYPE "public"."refund_kind" AS ENUM (
    'late_payment',
    'staff',
    'provider',
    'order_change'
);


ALTER TYPE "public"."refund_kind" OWNER TO "postgres";


CREATE TYPE "public"."refund_status" AS ENUM (
    'requested',
    'sent',
    'succeeded',
    'failed',
    'canceled'
);


ALTER TYPE "public"."refund_status" OWNER TO "postgres";


CREATE TYPE "public"."role_scope" AS ENUM (
    'platform',
    'division',
    'any'
);


ALTER TYPE "public"."role_scope" OWNER TO "postgres";


CREATE TYPE "public"."sold_by" AS ENUM (
    'unit',
    'weight',
    'volume'
);


ALTER TYPE "public"."sold_by" OWNER TO "postgres";


CREATE TYPE "public"."staff_status" AS ENUM (
    'invited',
    'active',
    'suspended',
    'deactivated'
);


ALTER TYPE "public"."staff_status" OWNER TO "postgres";


CREATE TYPE "public"."uom" AS ENUM (
    'each',
    'lb',
    'kg',
    'oz',
    'g',
    'l',
    'ml'
);


ALTER TYPE "public"."uom" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."add_customer_note"("p_customer_id" "uuid", "p_body" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.customers;
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_id uuid;
begin
  perform private.require_customer_manager();
  if v_body is null or char_length(v_body) > 500 then
    raise exception 'MAKOLA_INVALID_INPUT: a note has 1 to 500 characters' using errcode = 'P0001';
  end if;
  v := private.customer_for_update(p_customer_id);
  insert into public.customer_notes (customer_id, body, author_staff_id)
  values (v.id, v_body, private.my_staff_id())
  returning id into v_id;
  perform private.audit('customer.note_added', 'customer', v.id, null,
                        jsonb_build_object('note_id', v_id, 'body', v_body));
  return v_id;
end;
$$;


ALTER FUNCTION "api"."add_customer_note"("p_customer_id" "uuid", "p_body" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."add_product_image"("p_product_id" "uuid", "p_storage_path" "text", "p_width" integer, "p_height" integer, "p_alt_text" "text" DEFAULT NULL::"text", "p_variant_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid;
  v_division uuid;
begin
  if p_product_id is null or p_storage_path is null
     or split_part(p_storage_path, '/', 2) is distinct from p_product_id::text then
    raise exception 'MAKOLA_INVALID_INPUT: the image path must be inside the product''s folder' using errcode = 'P0001';
  end if;
  if not private.can_write_product_image(p_storage_path) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required for this product' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from storage.objects o where o.bucket_id = 'product-images' and o.name = p_storage_path
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: upload the file before recording it' using errcode = 'P0001';
  end if;
  if p_width is null or p_height is null or p_width not between 1 and 10000 or p_height not between 1 and 10000 then
    raise exception 'MAKOLA_INVALID_INPUT: width and height must be between 1 and 10000' using errcode = 'P0001';
  end if;

  insert into public.product_images (product_id, variant_id, storage_path, alt_text, width, height, sort_order)
  values (
    p_product_id, p_variant_id, p_storage_path, nullif(btrim(left(p_alt_text, 200)), ''), p_width, p_height,
    coalesce((select max(sort_order) + 1 from public.product_images where product_id = p_product_id), 0)
  )
  returning id into v_id;

  select created_by_division_id into v_division from public.products where id = p_product_id;
  perform private.audit('catalogue.image_added', 'product_image', v_id, null,
    jsonb_build_object('product_id', p_product_id, 'variant_id', p_variant_id, 'storage_path', p_storage_path),
    v_division, null);
  return v_id;
end;
$$;


ALTER FUNCTION "api"."add_product_image"("p_product_id" "uuid", "p_storage_path" "text", "p_width" integer, "p_height" integer, "p_alt_text" "text", "p_variant_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."adjust_reward_points"("p_customer_id" "uuid", "p_division_id" "uuid", "p_points" integer, "p_reason" "text") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_account uuid := private.reward_account(p_customer_id);
  v_reason text := nullif(btrim(p_reason), '');
  v_balance bigint;
begin
  if p_division_id is null or not private.promotions_allowed(p_division_id, 'customers.manage') then
    raise exception 'MAKOLA_FORBIDDEN: changing points needs customers.manage with the authenticator code'
      using errcode = 'P0001';
  end if;
  if v_account is null then
    raise exception 'MAKOLA_INVALID_INPUT: only customers with an account have points' using errcode = 'P0001';
  end if;
  if p_points is null or p_points = 0 or abs(p_points) > 100000 then
    raise exception 'MAKOLA_INVALID_INPUT: add or take away 1–100,000 points' using errcode = 'P0001';
  end if;
  if v_reason is null or char_length(v_reason) > 200 then
    raise exception 'MAKOLA_INVALID_INPUT: give a short reason' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('makola.rewards:' || v_account, 0));
  v_balance := private.reward_balance(v_account, p_division_id);
  if v_balance + p_points < 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the customer has only % points', v_balance using errcode = 'P0001';
  end if;
  insert into public.reward_ledger (customer_id, division_id, kind, points, staff_id, reason)
  values (v_account, p_division_id, 'adjust', p_points, private.my_staff_id(), v_reason);
  perform private.audit('rewards.adjust', 'customer', v_account, jsonb_build_object('balance', v_balance),
                        jsonb_build_object('balance', v_balance + p_points, 'points', p_points, 'reason', v_reason),
                        p_division_id);
  return v_balance + p_points;
end;
$$;


ALTER FUNCTION "api"."adjust_reward_points"("p_customer_id" "uuid", "p_division_id" "uuid", "p_points" integer, "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."adjust_stock"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_kind text := private.jtext(p, 'kind', 20);
  v_item record;
  v_qty numeric;
  v_note text := nullif(btrim(private.jtext(p, 'note', 500)), '');
  v_before public.inventory_levels;
  v_after numeric;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'kind', 'quantity', 'note'], 'a stock adjustment');
  select * into v_item from private.stock_item(v_outlet, v_variant, 'inventory.adjust');
  if v_kind is null or v_kind not in ('waste', 'correction') then
    raise exception 'MAKOLA_INVALID_INPUT: choose waste or correction' using errcode = 'P0001';
  end if;
  v_qty := private.stock_quantity(p, 'quantity', 'the quantity');
  if v_qty = 0 or (v_kind = 'waste' and v_qty < 0) then
    raise exception 'MAKOLA_INVALID_INPUT: enter how many' using errcode = 'P0001';
  end if;
  if v_note is null then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason' using errcode = 'P0001';
  end if;
  if v_kind = 'waste' then
    v_qty := -v_qty;
  end if;
  v_before := private.lock_level(v_item.inventory_location_id, v_variant);
  v_after := v_before.on_hand + v_qty;
  if v_after < 0 and v_item.mode = 'tracked' then
    raise exception 'MAKOLA_INVALID_INPUT: only % on hand', trim_scale(v_before.on_hand) using errcode = 'P0001';
  end if;
  perform private.apply_movement(v_item.inventory_location_id, v_variant, v_qty,
                                 case v_kind when 'waste' then 'waste' else 'adjustment' end::public.movement_reason,
                                 true, null, v_note);
  perform private.audit('inventory.adjusted', 'inventory_level', v_variant,
                        jsonb_build_object('on_hand', v_before.on_hand),
                        jsonb_build_object('item', v_item.name, 'kind', v_kind, 'change', v_qty, 'on_hand', v_after,
                                           'note', v_note),
                        v_item.division_id, v_item.location_id);
  return jsonb_build_object('on_hand', v_after);
end;
$$;


ALTER FUNCTION "api"."adjust_stock"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."apply_payment_event"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_id text := private.jtext(p, 'id', 255);
  v_type text := private.jtext(p, 'type', 100);
  v_object text := private.jtext(p, 'object', 20);
  v_live boolean := private.jbool(p, 'livemode');
  v_at timestamptz := coalesce(private.jtimestamp(p, 'created'), now());
  v_intent text := private.jtext(p, 'intent_id', 255);
  v_meta_payment text := private.jtext(p, 'payment_id', 36);
  v_meta_order text := private.jtext(p, 'order_id', 36);
  v_amount bigint := private.jint(p, 'amount');
  v_currency text := lower(private.jtext(p, 'currency', 3));
  v_status text := private.jtext(p, 'status', 40);
  v_pay public.payments;
  v_order public.orders;
  v_outcome text := 'applied';
  v_detail text;
  v_refund public.refunds;
  v_refund_id uuid;
  v_new_refund public.refund_status;
  v_refund_amount bigint;
  v_dispute public.payment_disputes;
  v_committed bigint;
  v_rank_old integer;
  v_rank_new integer;
begin
  if v_id is null or v_type is null or v_live is null
     or v_object not in ('payment_intent', 'charge', 'refund', 'dispute', 'other') then
    raise exception 'MAKOLA_INVALID_INPUT: an event needs id, type, object and livemode' using errcode = 'P0001';
  end if;

  -- Exactly once: a replay changes nothing.
  perform pg_advisory_xact_lock(hashtextextended('payment_event:' || v_id, 0));
  if exists (select 1 from public.payment_events where provider = 'stripe' and provider_event_id = v_id) then
    return jsonb_build_object('outcome', 'duplicate');
  end if;

  -- The payment: by its PaymentIntent, else by the payment id the intent carries.
  if v_intent is not null then
    select * into v_pay from public.payments
    where provider = 'stripe' and provider_reference = v_intent for update;
  end if;
  if v_pay.id is null and v_meta_payment ~ '^[0-9a-f-]{36}$' then
    select * into v_pay from public.payments
    where id = v_meta_payment::uuid and method = 'card_online' and provider_reference is null for update;
  end if;

  if v_object = 'other' then
    v_outcome := 'ignored';
    v_detail := 'not handled';
  elsif v_pay.id is null then
    v_outcome := 'ignored';
    v_detail := 'no payment for this event';
  elsif v_pay.livemode is not null and v_pay.livemode <> v_live then
    v_outcome := 'rejected';
    v_detail := 'test and live mixed';
  elsif (v_meta_payment is not null and v_meta_payment <> v_pay.id::text)
        or (v_meta_order is not null and v_meta_order <> v_pay.order_id::text) then
    v_outcome := 'rejected';
    v_detail := 'order or payment differs';
  elsif v_currency is distinct from lower(v_pay.currency)
        or (v_object in ('payment_intent', 'charge') and v_amount is distinct from v_pay.amount_cents) then
    v_outcome := 'rejected';
    v_detail := 'amount or currency differs';
  end if;

  if v_outcome = 'applied' then
    select * into v_order from public.orders where id = v_pay.order_id for update;
    if v_pay.provider_reference is null and v_intent is not null then
      update public.payments set provider_reference = v_intent, livemode = v_live where id = v_pay.id
      returning * into v_pay;
    end if;

    if v_object = 'payment_intent' then
      v_rank_old := private.card_state_rank(v_pay.provider_state);
      v_rank_new := private.card_state_rank(v_status);
      if v_rank_new = 0 then
        v_outcome := 'ignored';
        v_detail := 'state not handled';
      elsif v_rank_old = 3 then
        -- Final already (succeeded or canceled); nothing follows it.
        v_outcome := 'ignored';
        v_detail := 'payment already ' || v_pay.provider_state;
      elsif v_rank_new < 3 and v_pay.provider_state_at is not null
            and (v_at < v_pay.provider_state_at or (v_at = v_pay.provider_state_at and v_rank_new < v_rank_old)) then
        -- Out of order: an older "failed" never replaces "processing" (ADR-074).
        v_outcome := 'ignored';
        v_detail := 'stale';
      elsif v_status = 'succeeded' and private.jint(p, 'amount_received') is distinct from v_pay.amount_cents then
        v_outcome := 'rejected';
        v_detail := 'amount received differs';
      end if;

      if v_outcome = 'applied' then
        update public.payments set
          provider_state = v_status, provider_state_at = v_at,
          failure_message = case when v_status = 'succeeded' then null
                                 else coalesce(private.jtext(p, 'failure_message', 300), failure_message) end,
          card_brand = coalesce(private.jtext(p, 'card_brand', 20), card_brand),
          card_last4 = coalesce(private.jtext(p, 'card_last4', 4), card_last4),
          wallet = coalesce(private.jtext(p, 'wallet', 30), wallet)
        where id = v_pay.id returning * into v_pay;

        if v_status = 'succeeded' then
          if v_pay.status = 'pending' and v_order.status <> 'cancelled' then
            update public.payments set status = 'succeeded', succeeded_at = now() where id = v_pay.id;
            insert into public.order_events (order_id, event_type, to_status, actor_kind, note)
            values (v_pay.order_id, 'payment_recorded', 'paid', 'system', 'card_online');
            perform private.refresh_payment_status(v_pay.order_id);
            perform private.release_paid_order(v_pay.order_id);
          elsif v_pay.status in ('pending', 'cancelled') then
            -- Late: after expiry or cancellation. The money is refunded in full; the
            -- refund is queued in this transaction, so it cannot be lost.
            update public.payments set status = 'succeeded', succeeded_at = now() where id = v_pay.id;
            v_refund_id := private.queue_refund(v_pay, 'late_payment', v_pay.amount_cents,
                                                'Paid after the order was cancelled', null);
            v_outcome := 'refund_required';
            perform private.audit('payment.late_refund_queued', 'payment', v_pay.id, null,
                                  jsonb_build_object('order_id', v_pay.order_id, 'amount_cents', v_pay.amount_cents,
                                                     'refund_id', v_refund_id), null, v_order.location_id);
          else
            v_detail := 'already ' || v_pay.status;
          end if;
        elsif v_status = 'canceled' then
          if v_pay.status = 'pending' then
            perform private.cancel_unpaid_card_order(v_pay.order_id, 'Payment not completed');
          end if;
        end if;
      end if;

    elsif v_object = 'charge' then
      -- Card details arrive on the charge.
      update public.payments set
        card_brand = coalesce(private.jtext(p, 'card_brand', 20), card_brand),
        card_last4 = coalesce(private.jtext(p, 'card_last4', 4), card_last4),
        wallet = coalesce(private.jtext(p, 'wallet', 30), wallet)
      where id = v_pay.id;

    elsif v_object = 'refund' then
      v_refund_amount := private.jint(p, 'refund_amount');
      v_new_refund := private.refund_status_from_provider(private.jtext(p, 'refund_status', 40));
      if v_refund_amount is null or v_refund_amount <= 0 or private.jtext(p, 'refund_id', 255) is null then
        raise exception 'MAKOLA_INVALID_INPUT: a refund event needs refund_id and refund_amount' using errcode = 'P0001';
      end if;
      select * into v_refund from public.refunds
      where provider = 'stripe' and provider_reference = private.jtext(p, 'refund_id', 255) for update;
      if v_refund.id is null and private.jtext(p, 'makola_refund_id', 36) ~ '^[0-9a-f-]{36}$' then
        select * into v_refund from public.refunds
        where id = private.jtext(p, 'makola_refund_id', 36)::uuid and payment_id = v_pay.id for update;
      end if;

      if v_refund.id is null then
        -- Made at Stripe (its dashboard): recorded once, any number of times (defect C).
        -- Queued refunds that no longer fit are withdrawn; Stripe is the authority.
        v_committed := private.refund_committed(v_pay.id);
        if v_new_refund in ('sent', 'succeeded') and v_committed + v_refund_amount > v_pay.amount_cents then
          update public.refunds set status = 'canceled', failure_message = 'Covered by a refund made at Stripe'
          where payment_id = v_pay.id and status = 'requested';
        end if;
        if v_new_refund = 'succeeded'
           and (select coalesce(sum(amount_cents), 0) from public.refunds
                where payment_id = v_pay.id and status = 'succeeded') + v_refund_amount > v_pay.amount_cents then
          v_outcome := 'rejected';
          v_detail := 'refunds would exceed the payment';
        else
          insert into public.refunds (payment_id, order_id, kind, status, amount_cents, currency, reason,
                                      provider_reference, failure_message, sent_at, settled_at)
          values (v_pay.id, v_pay.order_id, 'provider', v_new_refund, v_refund_amount, upper(v_currency),
                  'Made at Stripe', private.jtext(p, 'refund_id', 255), private.jtext(p, 'refund_failure', 300),
                  v_at, case when v_new_refund = 'succeeded' then now() end)
          returning id into v_refund_id;
          insert into public.order_events (order_id, event_type, actor_kind, note)
          values (v_pay.order_id, 'refund_recorded', 'integration',
                  to_char(v_refund_amount / 100.0, 'FM999999990.00') || ' ' || upper(v_currency) || ' made at Stripe');
        end if;
      elsif v_refund.amount_cents <> v_refund_amount then
        v_outcome := 'rejected';
        v_detail := 'refund amount differs';
      elsif v_refund.status in ('succeeded', 'failed', 'canceled') and v_new_refund = 'sent' then
        v_outcome := 'ignored';
        v_detail := 'stale';
      else
        update public.refunds set
          status = v_new_refund,
          provider_reference = coalesce(provider_reference, private.jtext(p, 'refund_id', 255)),
          failure_message = case when v_new_refund in ('failed', 'canceled')
                                 then coalesce(private.jtext(p, 'refund_failure', 300), 'Refused by Stripe') end,
          sent_at = coalesce(sent_at, v_at),
          settled_at = case when v_new_refund = 'succeeded' then coalesce(settled_at, now()) end
        where id = v_refund.id;
        v_refund_id := v_refund.id;
        -- Settled: no more checks. Pending: check again later if no event comes.
        update private.refund_attempts set
          next_attempt_at = case when v_new_refund = 'sent' then now() + interval '1 hour' else 'infinity' end,
          updated_at = now()
        where refund_id = v_refund.id;
      end if;

    elsif v_object = 'dispute' then
      select * into v_dispute from public.payment_disputes
      where provider = 'stripe' and provider_reference = private.jtext(p, 'dispute_id', 255) for update;
      if private.jtext(p, 'dispute_id', 255) is null or private.jtext(p, 'dispute_status', 40) is null then
        raise exception 'MAKOLA_INVALID_INPUT: a dispute event needs dispute_id and dispute_status' using errcode = 'P0001';
      end if;
      if v_dispute.id is null then
        insert into public.payment_disputes (payment_id, order_id, provider_reference, amount_cents, currency, reason,
                                             status, status_at, opened_at)
        values (v_pay.id, v_pay.order_id, private.jtext(p, 'dispute_id', 255),
                coalesce(private.jint(p, 'dispute_amount'), v_pay.amount_cents), upper(v_currency),
                private.jtext(p, 'dispute_reason', 60), private.jtext(p, 'dispute_status', 40), v_at, v_at)
        returning * into v_dispute;
        insert into public.order_events (order_id, event_type, actor_kind, note)
        values (v_pay.order_id, 'dispute_opened', 'integration', coalesce(v_dispute.reason, 'chargeback'));
        perform private.audit('payment.dispute_opened', 'payment', v_pay.id, null,
                              jsonb_build_object('order_id', v_pay.order_id, 'amount_cents', v_dispute.amount_cents,
                                                 'reason', v_dispute.reason), null, v_order.location_id);
        -- Alert: the Kitchen's alert list for the order's outlets (ADR-061), by email.
        insert into public.notification_outbox (kind, recipient, dedupe_key, order_id, payload)
        select distinct on (sm.id) 'payment_dispute', sm.contact_email::text,
               'payment_dispute:' || v_dispute.id || ':' || sm.id, v_pay.order_id,
               jsonb_build_object('amount_cents', v_dispute.amount_cents, 'reason', v_dispute.reason)
        from public.fulfillment_groups g
        join public.kitchen_alert_recipients r on r.division_location_id = g.division_location_id
        join public.staff_members sm on sm.id = r.staff_member_id and sm.status = 'active'
                                     and sm.contact_email is not null
        where g.order_id = v_pay.order_id
        on conflict (dedupe_key) do nothing;
      elsif v_at >= v_dispute.status_at then
        update public.payment_disputes set status = private.jtext(p, 'dispute_status', 40), status_at = v_at,
          amount_cents = coalesce(private.jint(p, 'dispute_amount'), amount_cents)
        where id = v_dispute.id;
      else
        v_outcome := 'ignored';
        v_detail := 'stale';
      end if;
    end if;

    perform private.refresh_payment_status(v_pay.order_id);
    perform private.signal_order(v_pay.order_id);
  end if;

  if v_outcome = 'rejected' then
    perform private.audit('payment.event_rejected', 'payment', v_pay.id, null,
                          jsonb_build_object('event', v_id, 'type', v_type, 'detail', v_detail));
  end if;

  insert into public.payment_events (provider, provider_event_id, event_type, livemode, occurred_at, payment_id,
                                     order_id, outcome, detail)
  values ('stripe', v_id, v_type, v_live, v_at, v_pay.id, v_pay.order_id, v_outcome, v_detail);

  return jsonb_build_object('outcome', v_outcome, 'detail', v_detail, 'payment_id', v_pay.id,
                            'order_id', v_pay.order_id, 'refund_id', v_refund_id);
end;
$_$;


ALTER FUNCTION "api"."apply_payment_event"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."archive_category"("p_category_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_category public.categories;
begin
  select * into v_category from public.categories where id = p_category_id for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: no such category' using errcode = 'P0001';
  end if;
  if not private.has_division_permission('catalogue.archive', v_category.division_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  update public.categories set archived_at = now() where id = v_category.id;
  delete from public.category_assignments where category_id = v_category.id;
  perform private.audit('catalogue.category_archived', 'category', v_category.id,
    jsonb_build_object('name', v_category.name), null, v_category.division_id, null);
end;
$$;


ALTER FUNCTION "api"."archive_category"("p_category_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."archive_modifier_group"("p_group_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_group public.modifier_groups;
begin
  select * into v_group from public.modifier_groups where id = p_group_id for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: no such option group' using errcode = 'P0001';
  end if;
  if not private.has_division_permission('catalogue.archive', v_group.division_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  update public.modifier_groups set archived_at = now() where id = v_group.id;
  delete from public.offering_modifier_groups where group_id = v_group.id;
  perform private.audit('catalogue.option_group_archived', 'modifier_group', v_group.id,
    jsonb_build_object('name', v_group.name), null, v_group.division_id, null);
end;
$$;


ALTER FUNCTION "api"."archive_modifier_group"("p_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."archive_promotion"("p_kind" "text", "p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_row record;
begin
  select * into v_row from private.promotion_row(p_kind, p_id);
  if v_row.division_id is null then
    raise exception 'MAKOLA_NOT_FOUND: not found' using errcode = 'P0001';
  end if;
  perform private.require_promotions(v_row.division_id, 'promotions.manage');
  if p_kind = 'offer' then
    update public.offers set is_active = false, archived_at = now(), updated_at = now() where id = p_id;
  elsif p_kind = 'code' then
    update public.promo_codes set is_active = false, archived_at = now(), updated_at = now() where id = p_id;
  else
    update public.promo_banners set is_active = false, archived_at = now(), updated_at = now() where id = p_id;
  end if;
  perform private.audit('promotion.' || p_kind || '.archive', v_row.entity_type, p_id, v_row.row_data, null,
                        v_row.division_id);
end;
$$;


ALTER FUNCTION "api"."archive_promotion"("p_kind" "text", "p_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."archive_role"("p_role_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  r public.roles;
begin
  perform private.require_staff_admin();
  r := private.custom_role(p_role_id);
  if exists (select 1 from public.staff_role_assignments a where a.role_id = r.id and a.revoked_at is null) then
    raise exception 'MAKOLA_INVALID_INPUT: people still have this role; remove it from them first' using errcode = 'P0001';
  end if;
  update public.roles set archived_at = now() where id = r.id;
  perform private.audit('role.archived', 'role', r.id, jsonb_build_object('name', r.name), null);
end;
$$;


ALTER FUNCTION "api"."archive_role"("p_role_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."assign_staff_role"("p_staff_member_id" "uuid", "p_role_key" "text", "p_division_id" "uuid" DEFAULT NULL::"uuid", "p_location_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.staff_members;
begin
  perform private.require_staff_admin();
  v := private.staff_target(p_staff_member_id);
  if v.status = 'deactivated' then
    raise exception 'MAKOLA_INVALID_INPUT: this account is deactivated' using errcode = 'P0001';
  end if;
  return private.add_staff_role(v.id, p_role_key, p_division_id, p_location_id);
end;
$$;


ALTER FUNCTION "api"."assign_staff_role"("p_staff_member_id" "uuid", "p_role_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."attach_payment_intent"("p_payment_id" "uuid", "p_intent_id" "text", "p_livemode" boolean, "p_amount_cents" bigint, "p_currency" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v public.payments;
begin
  if p_intent_id is null or p_intent_id !~ '^pi_[A-Za-z0-9]{8,250}$' or p_livemode is null then
    raise exception 'MAKOLA_INVALID_INPUT: a PaymentIntent id and its mode are required' using errcode = 'P0001';
  end if;
  select * into v from public.payments where id = p_payment_id and method = 'card_online' for update;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no card payment %', p_payment_id using errcode = 'P0001';
  end if;
  if v.provider_reference is not null and v.provider_reference <> p_intent_id then
    raise exception 'MAKOLA_IDEMPOTENCY_CONFLICT: this payment already has another PaymentIntent' using errcode = 'P0001';
  end if;
  if p_amount_cents is distinct from v.amount_cents or lower(p_currency) is distinct from lower(v.currency) then
    raise exception 'MAKOLA_INVALID_INPUT: the PaymentIntent amount or currency differs from the order'
      using errcode = 'P0001';
  end if;
  if v.livemode is not null and v.livemode <> p_livemode then
    raise exception 'MAKOLA_INVALID_INPUT: test and live payments are never mixed' using errcode = 'P0001';
  end if;
  if v.provider_reference is null then
    update public.payments set provider_reference = p_intent_id, livemode = p_livemode,
      provider_state = coalesce(provider_state, 'requires_payment_method'),
      provider_state_at = coalesce(provider_state_at, now())
    where id = v.id;
  end if;
  -- Attached, but the time to pay is over or the order was cancelled: the server
  -- cancels the intent it holds (and the job would, too).
  if v.status <> 'pending' or v.expires_at <= now() then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this payment is closed' using errcode = 'P0001';
  end if;
  return api.card_payment(v.id);
end;
$_$;


ALTER FUNCTION "api"."attach_payment_intent"("p_payment_id" "uuid", "p_intent_id" "text", "p_livemode" boolean, "p_amount_cents" bigint, "p_currency" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."audit_log"("p" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_area text := private.jtext(p, 'area', 30);
  v_staff uuid := private.juuid(p, 'staff_id');
  v_from_day text := private.jtext(p, 'from', 10);
  v_to_day text := private.jtext(p, 'to', 10);
  v_before_at timestamptz := private.jtimestamp(p, 'before_at');
  v_before_id uuid := private.juuid(p, 'before_id');
  v_tz text := coalesce((select l.timezone from public.locations l order by l.id limit 1), 'UTC');
  v_from timestamptz;
  v_to timestamptz;
  v_actor uuid;
  v_rows jsonb;
begin
  perform private.assert_keys(p, array['area', 'staff_id', 'from', 'to', 'before_at', 'before_id'], 'the audit log');
  if private.my_staff_id() is null or not private.has_platform_permission('audit.view') then
    raise exception 'MAKOLA_FORBIDDEN: the audit log is for the admin, with the authenticator code'
      using errcode = 'P0001';
  end if;
  if v_area is not null and v_area !~ '^[a-z_]+$' then
    raise exception 'MAKOLA_INVALID_INPUT: unknown area' using errcode = 'P0001';
  end if;
  if (v_from_day is not null and v_from_day !~ '^\d{4}-\d{2}-\d{2}$')
     or (v_to_day is not null and v_to_day !~ '^\d{4}-\d{2}-\d{2}$') then
    raise exception 'MAKOLA_INVALID_INPUT: dates are YYYY-MM-DD' using errcode = 'P0001';
  end if;
  if (v_before_at is null) <> (v_before_id is null) then
    raise exception 'MAKOLA_INVALID_INPUT: before_at and before_id go together' using errcode = 'P0001';
  end if;
  begin
    v_from := v_from_day::date::timestamp at time zone v_tz;
    v_to := (v_to_day::date + 1)::timestamp at time zone v_tz;
  exception when others then
    raise exception 'MAKOLA_INVALID_INPUT: that is not a date' using errcode = 'P0001';
  end;
  if v_staff is not null then
    select s.auth_user_id into v_actor from public.staff_members s where s.id = v_staff;
  end if;

  select coalesce(jsonb_agg(x.r order by x.at desc, x.id desc), '[]'::jsonb) into v_rows
  from (
    select a.occurred_at as at, a.id, jsonb_build_object(
      'id', a.id, 'at', a.occurred_at, 'action', a.action, 'entity_type', a.entity_type, 'entity_id', a.entity_id,
      'actor_kind', a.actor_kind,
      'who', case a.actor_kind
               when 'staff' then coalesce((select s.display_name from public.staff_members s
                                           where s.auth_user_id = a.actor_id), 'Staff')
               when 'device' then coalesce((select d.name from public.devices d where d.id = a.actor_id), 'Device')
               when 'customer' then 'Customer'
               -- A sign-in or sign-out is written before (or after) the session: name the person.
               else coalesce((select s.display_name from public.staff_members s
                              where a.entity_type = 'staff_member' and s.id = a.entity_id
                                and a.action in ('staff.signed_in', 'staff.signed_out')), 'System') end,
      'device', (select d.name from public.devices d where d.id = a.device_id and a.actor_kind <> 'device'),
      'division', (select dv.name from public.divisions dv where dv.id = a.division_id),
      'before', a.before, 'after', a.after) as r
    from public.audit_logs a
    where (v_area is null or a.action like v_area || '.%')
      and (v_staff is null or (a.actor_kind = 'staff' and a.actor_id = v_actor)
           or (a.actor_kind = 'system' and a.entity_type = 'staff_member' and a.entity_id = v_staff
               and a.action in ('staff.signed_in', 'staff.signed_out')))
      and (v_from is null or a.occurred_at >= v_from)
      and (v_to is null or a.occurred_at < v_to)
      and (v_before_at is null or (a.occurred_at, a.id) < (v_before_at, v_before_id))
    order by a.occurred_at desc, a.id desc
    limit 50) x;

  return jsonb_build_object(
    'entries', v_rows,
    'more', jsonb_array_length(v_rows) = 50,
    'timezone', v_tz,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.display_name) order by s.display_name, s.id)
      from public.staff_members s), '[]'::jsonb));
end;
$_$;


ALTER FUNCTION "api"."audit_log"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."begin_staff_mfa_reset"("p_staff_member_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.staff_members;
begin
  perform private.require_staff_admin();
  v := private.staff_target(p_staff_member_id);
  if v.status not in ('active', 'invited') then
    raise exception 'MAKOLA_INVALID_INPUT: reactivate the account before resetting its two-step sign-in'
      using errcode = 'P0001';
  end if;
  perform private.end_staff_sessions(v.id, 'revoked');
  perform private.audit('staff.mfa_reset', 'staff_member', v.id, null, null);
  return v.auth_user_id;
end;
$$;


ALTER FUNCTION "api"."begin_staff_mfa_reset"("p_staff_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."begin_staff_password_reset"("p_staff_member_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.staff_members;
begin
  perform private.require_staff_admin();
  v := private.staff_target(p_staff_member_id);
  if v.status not in ('active', 'invited') then
    raise exception 'MAKOLA_INVALID_INPUT: reactivate the account before resetting its password' using errcode = 'P0001';
  end if;
  update public.staff_members set must_change_password = true where id = v.id;
  perform private.end_staff_sessions(v.id, 'revoked');
  perform private.audit('staff.password_reset', 'staff_member', v.id, null, null);
  return v.auth_user_id;
end;
$$;


ALTER FUNCTION "api"."begin_staff_password_reset"("p_staff_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."block_customer"("p_customer_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.customers;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform private.require_customer_manager();
  if v_reason is null or char_length(v_reason) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason of up to 300 characters' using errcode = 'P0001';
  end if;
  v := private.customer_for_update(p_customer_id);
  if v.blocked_at is not null and v.blocked_reason = v_reason then
    return;
  end if;
  update public.customers set blocked_at = coalesce(blocked_at, now()), blocked_reason = v_reason
  where id = v.id;
  perform private.audit('customer.blocked', 'customer', v.id,
                        jsonb_build_object('blocked_reason', v.blocked_reason),
                        jsonb_build_object('blocked_reason', v_reason));
end;
$$;


ALTER FUNCTION "api"."block_customer"("p_customer_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."cancel_my_order"("p_order_ref" "text") RETURNS "jsonb"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select private.customer_cancel(private.my_order_id(p_order_ref));
$$;


ALTER FUNCTION "api"."cancel_my_order"("p_order_ref" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."cancel_order_by_token"("p_token" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_id uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'MAKOLA_INVALID_INPUT: not an order token' using errcode = 'P0001';
  end if;
  select id into v_id from public.orders
  where public_token_hash = extensions.digest(p_token, 'sha256') and channel = 'online';
  if v_id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such order' using errcode = 'P0001';
  end if;
  return private.customer_cancel(v_id);
end;
$_$;


ALTER FUNCTION "api"."cancel_order_by_token"("p_token" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."card_payment"("p_payment_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'payment_id', p.id, 'order_id', p.order_id, 'order_ref', o.order_ref, 'status', p.status,
    'amount_cents', p.amount_cents, 'currency', p.currency, 'expires_at', p.expires_at,
    'intent_id', p.provider_reference, 'livemode', p.livemode, 'provider_state', p.provider_state,
    'contact_email', o.contact_email,
    'location_name', (select l.name from public.locations l where l.id = o.location_id))
  from public.payments p join public.orders o on o.id = p.order_id
  where p.id = p_payment_id and p.method = 'card_online';
$$;


ALTER FUNCTION "api"."card_payment"("p_payment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."card_payments_offered"("p_division_code" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(jsonb_build_object('enabled', bool_and(dl.card_payments_enabled),
                                     'minutes', min(dl.card_payment_minutes)),
                  jsonb_build_object('enabled', false))
  from public.division_locations dl join public.divisions d on d.id = dl.division_id
  where d.code = p_division_code and dl.is_active and dl.online_ordering_enabled;
$$;


ALTER FUNCTION "api"."card_payments_offered"("p_division_code" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."check_new_staff"("p_username" "text", "p_display_name" "text", "p_roles" "jsonb", "p_details" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform private.require_staff_admin();
  perform private.check_new_staff_fields(lower(btrim(coalesce(p_username, ''))), p_display_name, p_roles);
  perform private.clean_staff_details(p_details);
end;
$$;


ALTER FUNCTION "api"."check_new_staff"("p_username" "text", "p_display_name" "text", "p_roles" "jsonb", "p_details" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."claim_notifications"("p_limit" integer DEFAULT 20) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_ids uuid[];
begin
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'MAKOLA_INVALID_INPUT: limit must be 1–100' using errcode = 'P0001';
  end if;
  -- A row whose order or group is gone from the waiting state is withdrawn, not sent.
  -- Since ADR-090 these are per order (no group): withdrawn once the order is no longer all ready.
  update public.notification_outbox n set status = 'withdrawn'
  where n.status = 'queued' and n.kind in ('order_ready', 'pickup_reminder')
    and ((n.fulfillment_group_id is not null
          and exists (select 1 from public.fulfillment_groups g
                      where g.id = n.fulfillment_group_id and g.status <> 'ready'))
         or (n.fulfillment_group_id is null and n.order_id is not null
             and not exists (select 1 from private.order_collection(n.order_id))));
  update public.notification_outbox n set status = 'withdrawn'
  where n.status = 'queued' and n.kind = 'kitchen_missed_order'
    and exists (select 1 from public.fulfillment_groups g
                where g.id = n.fulfillment_group_id and g.status <> 'pending');

  select array_agg(id) into v_ids from (
    select id from public.notification_outbox
    where send_after <= now()
      and ((status = 'queued' and (next_attempt_at is null or next_attempt_at <= now()))
           or (status = 'sending' and next_attempt_at <= now()))
    order by send_after
    limit p_limit
    for update skip locked
  ) due;

  if v_ids is null then
    return '[]'::jsonb;
  end if;
  update public.notification_outbox
  set status = 'sending', attempts = attempts + 1, next_attempt_at = now() + interval '10 minutes'
  where id = any (v_ids);

  return (select coalesce(jsonb_agg(private.notification_view(n) order by n.send_after), '[]'::jsonb)
          from public.notification_outbox n where n.id = any (v_ids));
end;
$$;


ALTER FUNCTION "api"."claim_notifications"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."claim_payment_work"("p_limit" integer DEFAULT 20) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_payments jsonb;
  v_refunds jsonb;
begin
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'MAKOLA_INVALID_INPUT: limit must be 1–100' using errcode = 'P0001';
  end if;
  update private.payments_sweep_state set last_run_at = now();

  -- Each claim is a lease: two minutes before the same payment is offered again.
  with due as (
    select c.payment_id from private.card_payment_checks c join public.payments p on p.id = c.payment_id
    where c.next_check_at <= now()
      and ((p.status = 'pending' and p.expires_at <= now())
           or (p.status = 'cancelled' and p.provider_reference is not null
               and coalesce(p.provider_state, '') not in ('canceled', 'succeeded')))
    order by c.next_check_at limit p_limit for update of c skip locked
  ), leased as (
    update private.card_payment_checks c set next_check_at = now() + interval '2 minutes', checks = c.checks + 1
    from due where c.payment_id = due.payment_id returning c.payment_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'payment_id', p.id, 'order_id', p.order_id, 'intent_id', p.provider_reference, 'status', p.status,
           'amount_cents', p.amount_cents, 'currency', p.currency, 'livemode', p.livemode)), '[]')
  into v_payments
  from leased join public.payments p on p.id = leased.payment_id;

  with due as (
    select a.refund_id from private.refund_attempts a join public.refunds r on r.id = a.refund_id
    where a.next_attempt_at <= now() and r.status in ('requested', 'sent')
    order by a.next_attempt_at limit p_limit for update of a skip locked
  ), leased as (
    update private.refund_attempts a set next_attempt_at = now() + interval '5 minutes', updated_at = now()
    from due where a.refund_id = due.refund_id returning a.refund_id, a.attempts
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'refund_id', r.id, 'payment_id', r.payment_id, 'order_id', r.order_id, 'status', r.status,
           'intent_id', p.provider_reference, 'livemode', p.livemode, 'refund_reference', r.provider_reference,
           'amount_cents', r.amount_cents, 'currency', r.currency, 'idempotency_key', r.idempotency_key,
           'attempts', leased.attempts, 'created_at', r.created_at)), '[]')
  into v_refunds
  from leased join public.refunds r on r.id = leased.refund_id join public.payments p on p.id = r.payment_id;

  return jsonb_build_object('payments', v_payments, 'refunds', v_refunds);
end;
$$;


ALTER FUNCTION "api"."claim_payment_work"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."complete_notification"("p_id" "uuid", "p_error" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_row public.notification_outbox;
begin
  select * into v_row from public.notification_outbox where id = p_id and status = 'sending' for update;
  if v_row.id is null then
    return;
  end if;
  if p_error is null then
    update public.notification_outbox set status = 'sent', sent_at = now(), last_error = null, next_attempt_at = null
    where id = p_id;
  elsif v_row.attempts >= 6 then
    update public.notification_outbox set status = 'failed', last_error = left(p_error, 500), next_attempt_at = null
    where id = p_id;
  else
    update public.notification_outbox
    set status = 'queued', last_error = left(p_error, 500),
        next_attempt_at = now() + make_interval(mins => power(2, v_row.attempts - 1)::integer)
    where id = p_id;
  end if;
end;
$$;


ALTER FUNCTION "api"."complete_notification"("p_id" "uuid", "p_error" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."count_stock"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_item record;
  v_counted numeric;
  v_before public.inventory_levels;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'counted'], 'a stock count');
  select * into v_item from private.stock_item(v_outlet, v_variant, 'inventory.adjust');
  v_counted := private.stock_quantity(p, 'counted', 'the count');
  if v_counted < 0 then
    raise exception 'MAKOLA_INVALID_INPUT: a count is 0 or more' using errcode = 'P0001';
  end if;
  v_before := private.lock_level(v_item.inventory_location_id, v_variant);
  if v_counted <> v_before.on_hand then
    perform private.apply_movement(v_item.inventory_location_id, v_variant, v_counted - v_before.on_hand, 'count', true,
                                   null, 'Counted ' || trim_scale(v_counted));
  end if;
  perform private.audit('inventory.counted', 'inventory_level', v_variant,
                        jsonb_build_object('on_hand', v_before.on_hand),
                        jsonb_build_object('item', v_item.name, 'counted', v_counted,
                                           'difference', v_counted - v_before.on_hand),
                        v_item.division_id, v_item.location_id);
  return jsonb_build_object('on_hand', v_counted, 'difference', v_counted - v_before.on_hand);
end;
$$;


ALTER FUNCTION "api"."count_stock"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."create_approval"("p_action_key" "text", "p_target_type" "text", "p_target_id" "uuid", "p_division_location_id" "uuid", "p_approver_username" "text", "p_approver_password" "text", "p_reason" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_requester uuid := private.my_live_staff_member();
  v_permission public.permissions;
  v_username extensions.citext := lower(btrim(coalesce(p_approver_username, '')));
  v_ip text := btrim(split_part(coalesce(private.request_header('x-forwarded-for'), ''), ',', 1));
  v_ip_hash text;
  v_approver public.staff_members;
  v_hash text;
  v_id uuid;
  v_expires timestamptz := now() + interval '2 minutes';
  v_outlet public.division_locations;
begin
  if v_requester is null
     or not exists (select 1 from public.staff_members where id = v_requester and status = 'active') then
    raise exception 'MAKOLA_FORBIDDEN: no live staff session' using errcode = 'P0001';
  end if;

  select * into v_permission from public.permissions where key = p_action_key;
  if v_permission.key is null or not v_permission.approvable then
    raise exception 'MAKOLA_INVALID_INPUT: % cannot be approved by a manager', p_action_key
      using errcode = 'P0001';
  end if;
  if v_permission.requires_mfa then
    -- TOTP-verified approvals arrive with the POS approval screen (M2.8).
    raise exception 'MAKOLA_MFA_REQUIRED: % needs the approver''s authenticator code', p_action_key
      using errcode = 'P0001';
  end if;

  select * into v_outlet from public.division_locations where id = p_division_location_id;
  if v_outlet.id is null or p_target_id is null or char_length(coalesce(p_target_type, '')) not between 1 and 60 then
    raise exception 'MAKOLA_INVALID_INPUT: approval target' using errcode = 'P0001';
  end if;

  v_ip_hash := case when v_ip <> '' then encode(extensions.digest(v_ip, 'sha256'), 'hex') end;
  if private.login_throttled(v_username, v_ip_hash) then
    raise exception 'MAKOLA_RATE_LIMITED: too many attempts, try again later' using errcode = 'P0001';
  end if;

  select sm.* into v_approver
  from public.staff_members sm
  where sm.username = v_username and sm.status = 'active';
  select u.encrypted_password into v_hash
  from auth.users u
  where u.id = v_approver.auth_user_id and u.raw_app_meta_data ->> 'account_type' = 'staff';

  if v_hash is null or v_hash = '' or extensions.crypt(coalesce(p_approver_password, ''), v_hash) <> v_hash then
    insert into private.login_attempts (username, ip_hash, kind, succeeded)
    values (v_username, v_ip_hash, 'approval', false);
    return jsonb_build_object('ok', false, 'reason', 'invalid_credentials');
  end if;

  if v_approver.id = v_requester then
    raise exception 'MAKOLA_FORBIDDEN: you cannot approve your own request' using errcode = 'P0001';
  end if;

  insert into private.login_attempts (username, ip_hash, kind, succeeded)
  values (v_username, v_ip_hash, 'approval', true);

  if not exists (
    select 1 from private.staff_member_grants(v_approver.id) g
    where g.permission_key = p_action_key and g.division_location_id = p_division_location_id
  ) then
    return jsonb_build_object('ok', false, 'reason', 'approver_not_authorized');
  end if;

  insert into public.approvals (action_key, target_type, target_id, division_location_id, requested_by_session,
                                requester_staff_id, approver_staff_id, method, reason, expires_at)
  values (p_action_key, p_target_type, p_target_id, p_division_location_id, private.jwt_session_id(),
          v_requester, v_approver.id, 'password', nullif(btrim(p_reason), ''), v_expires)
  returning id into v_id;

  perform private.audit('approval.granted', 'approval', v_id, null,
                        jsonb_build_object('action', p_action_key, 'target_type', p_target_type,
                                           'target_id', p_target_id, 'requester', v_requester,
                                           'approver', v_approver.id),
                        v_outlet.division_id, v_outlet.location_id);

  return jsonb_build_object('ok', true, 'approval_id', v_id, 'expires_at', v_expires,
                            'approver_display_name', v_approver.display_name);
end;
$$;


ALTER FUNCTION "api"."create_approval"("p_action_key" "text", "p_target_type" "text", "p_target_id" "uuid", "p_division_location_id" "uuid", "p_approver_username" "text", "p_approver_password" "text", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."create_device"("p_kind" "public"."device_kind", "p_location_id" "uuid", "p_division_location_id" "uuid", "p_name" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_staff uuid := private.require_display_manager(p_location_id, p_division_location_id, p_kind);
  v_name text := btrim(coalesce(p_name, ''));
  v_device public.devices;
begin
  if p_kind is null or p_kind not in ('kds_display', 'pos_terminal') then
    raise exception 'MAKOLA_INVALID_INPUT: only Kitchen displays and POS terminals can be added for now'
      using errcode = 'P0001';
  end if;
  if char_length(v_name) not between 1 and 60 then
    raise exception 'MAKOLA_INVALID_INPUT: give the device a name of up to 60 characters' using errcode = 'P0001';
  end if;

  if p_kind = 'pos_terminal' then
    if p_division_location_id is not null then
      raise exception 'MAKOLA_INVALID_INPUT: a POS terminal serves the whole location' using errcode = 'P0001';
    end if;
    insert into public.devices (kind, location_id, name, capabilities, created_by)
    values (p_kind, p_location_id, v_name, '{pos.station}', v_staff)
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


ALTER FUNCTION "api"."create_device"("p_kind" "public"."device_kind", "p_location_id" "uuid", "p_division_location_id" "uuid", "p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."create_first_admin"("p_staff_member_id" "uuid", "p_auth_user_id" "uuid", "p_username" "text", "p_display_name" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
begin
  -- Two runs at once must not both pass the check below.
  perform pg_advisory_xact_lock(hashtextextended('makola.first_admin', 0));
  if exists (select 1 from public.staff_members where status <> 'invited') then
    raise exception 'MAKOLA_FORBIDDEN: staff have signed in already; an admin invites new staff in Admin, Staff'
      using errcode = 'P0001';
  end if;
  perform private.check_new_staff_fields(v_username, p_display_name, '[{"role_key": "platform_admin"}]'::jsonb);
  if p_staff_member_id is null or not exists (
    select 1 from auth.users u
    where u.id = p_auth_user_id
      and u.raw_app_meta_data ->> 'account_type' = 'staff'
      and split_part(u.email, '@', 1) = p_staff_member_id::text
      and split_part(u.email, '@', 2) like 'staff-login.%'
  ) or exists (select 1 from public.staff_members where id = p_staff_member_id or auth_user_id = p_auth_user_id) then
    raise exception 'MAKOLA_INVALID_INPUT: that sign-in account is not a new staff account' using errcode = 'P0001';
  end if;

  insert into public.staff_members (id, auth_user_id, username, display_name, status, must_change_password)
  values (p_staff_member_id, p_auth_user_id, v_username, btrim(p_display_name), 'invited', true);
  perform private.add_staff_role(p_staff_member_id, 'platform_admin', null, null);
  perform private.audit('staff.first_admin_created', 'staff_member', p_staff_member_id, null,
                        jsonb_build_object('username', v_username, 'display_name', btrim(p_display_name)));
  return p_staff_member_id;
end;
$$;


ALTER FUNCTION "api"."create_first_admin"("p_staff_member_id" "uuid", "p_auth_user_id" "uuid", "p_username" "text", "p_display_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."create_staff_member"("p_staff_member_id" "uuid", "p_auth_user_id" "uuid", "p_username" "text", "p_display_name" "text", "p_roles" "jsonb", "p_details" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_username text := lower(btrim(coalesce(p_username, '')));
  v_role jsonb;
begin
  perform private.require_staff_admin();
  perform private.check_new_staff_fields(v_username, p_display_name, p_roles);
  if not exists (
    select 1 from auth.users u
    where u.id = p_auth_user_id
      and u.raw_app_meta_data ->> 'account_type' = 'staff'
      and split_part(u.email, '@', 1) = p_staff_member_id::text
      and split_part(u.email, '@', 2) like 'staff-login.%'
  ) or exists (select 1 from public.staff_members where id = p_staff_member_id or auth_user_id = p_auth_user_id) then
    raise exception 'MAKOLA_INVALID_INPUT: that sign-in account is not a new staff account' using errcode = 'P0001';
  end if;

  insert into public.staff_members (id, auth_user_id, username, display_name, status, must_change_password)
  values (p_staff_member_id, p_auth_user_id, v_username, btrim(p_display_name), 'invited', true);
  perform private.put_staff_details(p_staff_member_id, private.clean_staff_details(p_details));
  for v_role in select * from jsonb_array_elements(p_roles) loop
    perform private.add_staff_role(p_staff_member_id, v_role ->> 'role_key',
                                   nullif(v_role ->> 'division_id', '')::uuid,
                                   nullif(v_role ->> 'location_id', '')::uuid);
  end loop;
  perform private.audit('staff.invited', 'staff_member', p_staff_member_id, null,
                        jsonb_build_object('username', v_username, 'display_name',
                          (select display_name from public.staff_members where id = p_staff_member_id)));
  return p_staff_member_id;
end;
$$;


ALTER FUNCTION "api"."create_staff_member"("p_staff_member_id" "uuid", "p_auth_user_id" "uuid", "p_username" "text", "p_display_name" "text", "p_roles" "jsonb", "p_details" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."create_workspace_handoff"("p_workspace_key" "text", "p_division_id" "uuid" DEFAULT NULL::"uuid", "p_location_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_staff uuid := private.my_live_staff_member();
  v_family uuid := private.my_session_family();
  v_app text;
  v_secret text;
  v_expires timestamptz := now() + interval '60 seconds';
begin
  if v_staff is null or v_family is null
     or not exists (select 1 from public.staff_members where id = v_staff and status = 'active') then
    raise exception 'MAKOLA_FORBIDDEN: no live staff session' using errcode = 'P0001';
  end if;

  select w.app into v_app
  from private.staff_workspace_instances(v_staff, private.staff_mfa_ok()) i
  join public.workspaces w on w.key = i.workspace_key and w.availability = 'live'
  where i.workspace_key = p_workspace_key
    and i.division_id is not distinct from p_division_id
    and i.location_id is not distinct from p_location_id;
  if v_app is null then
    raise exception 'MAKOLA_FORBIDDEN: workspace not authorized' using errcode = 'P0001';
  end if;

  if (select count(*) from private.workspace_handoffs h
      where h.family_id = v_family and h.created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'MAKOLA_RATE_LIMITED: too many workspace switches' using errcode = 'P0001';
  end if;

  v_secret := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.workspace_handoffs
    (secret_hash, family_id, source_session_id, workspace_key, division_id, location_id, target_app, expires_at)
  values
    (extensions.digest(v_secret, 'sha256'), v_family, private.jwt_session_id(), p_workspace_key,
     p_division_id, p_location_id, v_app, v_expires);

  return jsonb_build_object(
    'secret', v_secret,
    'target_app', v_app,
    'workspace_key', p_workspace_key,
    'division_id', p_division_id,
    'location_id', p_location_id,
    'expires_at', v_expires
  );
end;
$$;


ALTER FUNCTION "api"."create_workspace_handoff"("p_workspace_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."customer_auth_begin"("p_kind" "text", "p_email_hash" "text", "p_ip_hash" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_ip text := case when p_ip_hash ~ '^[0-9a-f]{64}$' then p_ip_hash end;
  v_allowed boolean;
  v_attempt bigint;
begin
  if p_kind is null or p_kind not in ('sign_in', 'sign_up', 'reset') then
    raise exception 'MAKOLA_INVALID_INPUT: kind is sign_in, sign_up or reset' using errcode = 'P0001';
  end if;
  if p_email_hash is null or p_email_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'MAKOLA_INVALID_INPUT: email_hash is a SHA-256 hex digest' using errcode = 'P0001';
  end if;
  v_allowed := not private.customer_auth_throttled(p_kind, p_email_hash, v_ip);
  insert into private.customer_auth_attempts (kind, email_hash, ip_hash)
  values (p_kind, p_email_hash, v_ip)
  returning id into v_attempt;
  return jsonb_build_object('attempt_id', v_attempt, 'allowed', v_allowed);
end;
$_$;


ALTER FUNCTION "api"."customer_auth_begin"("p_kind" "text", "p_email_hash" "text", "p_ip_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."customer_auth_finish"("p_attempt_id" bigint, "p_succeeded" boolean) RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  update private.customer_auth_attempts set succeeded = p_succeeded
  where id = p_attempt_id and succeeded is null and kind = 'sign_in';
$$;


ALTER FUNCTION "api"."customer_auth_finish"("p_attempt_id" bigint, "p_succeeded" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."customer_rewards"("p_customer_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_account uuid;
begin
  if cardinality(private.my_outlets('customers.view')) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: you cannot see customers' using errcode = 'P0001';
  end if;
  v_account := private.reward_account(p_customer_id);
  return jsonb_build_object(
    'has_account', v_account is not null,
    'can_adjust', v_account is not null and cardinality(private.my_outlets('customers.manage')) > 0,
    'programs', case when v_account is null then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object(
        'division_id', d.id, 'division_code', d.code, 'division_name', d.name, 'is_active', rp.is_active,
        'reward_points', rp.reward_points, 'reward_value_cents', rp.reward_value_cents,
        'balance', private.reward_balance(v_account, d.id),
        'expires_at', case when private.reward_balance(v_account, d.id) > 0
                           then private.reward_expires_at(v_account, d.id) end,
        'activity', coalesce((
          select jsonb_agg(jsonb_build_object('kind', a.kind, 'points', a.points, 'created_at', a.created_at,
                                              'order_ref', a.order_ref, 'reason', a.reason, 'staff', a.staff)
                           order by a.created_at desc)
          from (select l.kind, l.points, l.created_at, o.order_ref, l.reason, s.display_name as staff
                from public.reward_ledger l
                left join public.orders o on o.id = l.order_id
                left join public.staff_members s on s.id = l.staff_id
                where l.customer_id = v_account and l.division_id = d.id
                order by l.created_at desc limit 50) a), '[]'::jsonb))
        order by d.code)
      from public.reward_programs rp
      join public.divisions d on d.id = rp.division_id
      where rp.is_active or exists (select 1 from public.reward_ledger l
                                    where l.customer_id = v_account and l.division_id = d.id)), '[]'::jsonb) end);
end;
$$;


ALTER FUNCTION "api"."customer_rewards"("p_customer_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."delete_customer_note"("p_note_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.customer_notes;
begin
  perform private.require_customer_manager();
  select * into v from public.customer_notes where id = p_note_id for update;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such note' using errcode = 'P0001';
  end if;
  delete from public.customer_notes where id = v.id;
  perform private.audit('customer.note_deleted', 'customer', v.customer_id,
                        jsonb_build_object('note_id', v.id, 'body', v.body), null);
end;
$$;


ALTER FUNCTION "api"."delete_customer_note"("p_note_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."delete_device"("p_device_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  if v.paired_at is not null or v.token_hash is not null then
    raise exception 'MAKOLA_INVALID_INPUT: a device that was paired is revoked, not deleted, so its history stays'
      using errcode = 'P0001';
  end if;
  delete from public.kds_screens where device_id = v.id;
  delete from public.devices where id = v.id;
  perform private.audit('device.deleted', 'device', v.id, to_jsonb(v) - '{token_hash,token_hash_previous}'::text[],
                        null, null, v.location_id);
end;
$$;


ALTER FUNCTION "api"."delete_device"("p_device_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."delete_special_day"("p_division_location_id" "uuid", "p_date" "date") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
  v_count integer;
begin
  delete from public.division_location_special_hours where division_location_id = v.id and date = p_date;
  get diagnostics v_count = row_count;
  if v_count > 0 then
    perform private.audit('outlet.special_day_removed', 'division_location', v.id,
                          jsonb_build_object('date', p_date), null, v.division_id, v.location_id);
  end if;
end;
$$;


ALTER FUNCTION "api"."delete_special_day"("p_division_location_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."device_pair"("p_code" "text", "p_platform_info" "jsonb" DEFAULT '{}'::"jsonb", "p_expected_kind" "public"."device_kind" DEFAULT NULL::"public"."device_kind") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g'));
  v_row private.device_pairing_codes;
  v public.devices;
  v_token text;
  v_info jsonb;
begin
  -- 0050: one pairing attempt at a time, so a burst cannot all pass the count below.
  perform pg_advisory_xact_lock(hashtextextended('makola.device_pair', 0));
  delete from private.device_pairing_failures where failed_at < now() - interval '1 hour';
  if (select count(*) from private.device_pairing_failures where failed_at > now() - interval '10 minutes') >= 30 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  if v_code !~ '^[2-9A-HJKMNP-Z]{8}$' then
    insert into private.device_pairing_failures default values;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  select * into v_row from private.device_pairing_codes
  where code_prefix = left(v_code, 4) and expires_at > now()
  for update;
  if v_row.device_id is null then
    insert into private.device_pairing_failures default values;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if v_row.attempts >= 5 then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;
  if v_row.code_hash <> extensions.digest(v_code, 'sha256') then
    update private.device_pairing_codes set attempts = attempts + 1 where device_id = v_row.device_id;
    insert into private.device_pairing_failures default values;
    return jsonb_build_object('ok', false, 'error', case when v_row.attempts + 1 >= 5 then 'locked' else 'invalid' end);
  end if;

  select * into v from public.devices where id = v_row.device_id for update;
  if v.status <> 'pending_pairing' then
    delete from private.device_pairing_codes where device_id = v.id;
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;
  if p_expected_kind is not null and v.kind <> p_expected_kind then
    return jsonb_build_object('ok', false, 'error', 'wrong_kind', 'kind', v.kind);
  end if;

  v_token := private.new_device_token();
  v_info := jsonb_strip_nulls(jsonb_build_object(
    'user_agent', left(p_platform_info ->> 'user_agent', 300),
    'screen', left(p_platform_info ->> 'screen', 40)));
  update public.devices
  set status = 'active', token_hash = extensions.digest(v_token, 'sha256'), token_rotated_at = now(),
      token_hash_previous = null, previous_valid_until = null, rotate_requested_at = null,
      signal_topic = private.random_topic(), paired_at = now(), last_seen_at = now(),
      platform_info = coalesce(v_info, '{}')
  where id = v.id
  returning * into v;
  delete from private.device_pairing_codes where device_id = v.id;

  perform set_config('makola.device_id', v.id::text, true);
  perform private.audit('device.paired', 'device', v.id, null, jsonb_build_object('status', 'active'),
                        null, v.location_id);
  return jsonb_build_object('ok', true, 'token', v_token, 'device_id', v.id, 'kind', v.kind, 'name', v.name);
end;
$_$;


ALTER FUNCTION "api"."device_pair"("p_code" "text", "p_platform_info" "jsonb", "p_expected_kind" "public"."device_kind") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."device_rotate_token"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.require_device(null);
  v_token text := private.new_device_token();
begin
  update public.devices
  set token_hash_previous = token_hash, previous_valid_until = now() + interval '24 hours',
      token_hash = extensions.digest(v_token, 'sha256'), token_rotated_at = now(), rotate_requested_at = null,
      signal_topic = private.random_topic()
  where id = v.id;
  perform private.audit('device.token_rotated', 'device', v.id, null, null, null, v.location_id);
  return jsonb_build_object('token', v_token);
end;
$$;


ALTER FUNCTION "api"."device_rotate_token"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."division_orders"("p" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_outlets uuid[] := private.my_outlets('orders.view');
  v_outlet uuid;
  v_statuses public.fulfillment_status[];
  v_since timestamptz;
  v_limit integer;
begin
  perform private.assert_keys(coalesce(p, '{}'), array['division_location_id', 'statuses', 'since', 'limit'], 'filters');
  v_outlet := private.juuid(p, 'division_location_id');
  v_since := coalesce(private.jtimestamp(p, 'since'), now() - interval '24 hours');
  v_limit := least(greatest(coalesce(private.jint(p, 'limit'), 100), 1), 200);
  if p ? 'statuses' then
    if exists (select 1 from jsonb_array_elements_text(private.jarray(p, 'statuses', 8)) s
               where not s = any (enum_range(null::public.fulfillment_status)::text[])) then
      raise exception 'MAKOLA_INVALID_INPUT: unknown status' using errcode = 'P0001';
    end if;
    select array_agg(s::public.fulfillment_status) into v_statuses
    from jsonb_array_elements_text(p -> 'statuses') s;
  end if;
  if v_outlet is not null then
    if not v_outlet = any (v_outlets) then
      raise exception 'MAKOLA_FORBIDDEN: you cannot see this outlet''s orders' using errcode = 'P0001';
    end if;
    v_outlets := array[v_outlet];
  end if;

  return coalesce((
    select jsonb_agg(x.j order by x.placed_at, x.label)
    from (
      select o.placed_at, g.label,
             private.group_json(g.id, true) || jsonb_build_object(
               'order_id', o.id, 'order_ref', o.order_ref, 'display_number', o.display_number,
               'channel', o.channel, 'placed_at', o.placed_at, 'contact_name', o.contact_name,
               'customer_note', o.customer_note, 'related_order_id', o.related_order_id,
               'other_groups', (select count(*) from public.fulfillment_groups x
                                where x.order_id = o.id and x.id <> g.id)) as j
      from public.fulfillment_groups g
      join public.orders o on o.id = g.order_id
      where g.division_location_id = any (v_outlets)
        and (v_statuses is null or g.status = any (v_statuses))
        and (o.placed_at >= v_since or g.status not in ('completed', 'cancelled'))
        and (not o.pay_online or o.paid_online_at is not null)  -- ADR-074
      -- Open groups first, then the newest: what is cut is the oldest finished work.
      order by (g.status in ('completed', 'cancelled')), o.placed_at desc, g.label desc
      limit v_limit
    ) x), '[]');
end;
$$;


ALTER FUNCTION "api"."division_orders"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."end_my_session_family"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_family uuid;
  v_staff uuid;
begin
  if not private.is_staff_jwt() then
    raise exception 'MAKOLA_FORBIDDEN: not a staff session' using errcode = 'P0001';
  end if;

  select ss.family_id, f.staff_member_id into v_family, v_staff
  from private.staff_sessions ss
  join private.staff_session_families f on f.id = ss.family_id
  join auth.sessions s on s.id = ss.session_id
  where ss.session_id = private.jwt_session_id() and s.user_id = (select auth.uid());

  if v_family is null then
    delete from auth.sessions where id = private.jwt_session_id() and user_id = (select auth.uid());
    return;
  end if;

  perform private.end_session_family(v_family, 'sign_out');
  perform private.audit('staff.signed_out', 'staff_member', v_staff, null,
                        jsonb_build_object('family_id', v_family));
end;
$$;


ALTER FUNCTION "api"."end_my_session_family"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."expire_card_payment"("p_payment_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.payments;
begin
  select * into v from public.payments where id = p_payment_id and method = 'card_online' for update;
  if v.id is null or v.status <> 'pending' or v.expires_at > now() or v.provider_reference is not null then
    return jsonb_build_object('expired', false);
  end if;
  perform private.cancel_unpaid_card_order(v.order_id, 'Payment not completed');
  delete from private.card_payment_checks where payment_id = v.id;
  return jsonb_build_object('expired', true);
end;
$$;


ALTER FUNCTION "api"."expire_card_payment"("p_payment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."extra_permission_needs"("p_staff_member_id" "uuid", "p_permission_key" "text", "p_division_id" "uuid", "p_location_id" "uuid", "p_expires_at" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS "text"[]
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform private.require_staff_admin();
  return (
    select coalesce(array_agg(p.label order by cardinality(p.apps), p.label), '{}')
    from public.permissions p
    where p.key <> p_permission_key
      and p.key = any (private.with_needed_permissions(
        array[p_permission_key],
        private.staff_holds_at(p_staff_member_id, p_division_id, p_location_id, p_expires_at)))
  );
end;
$$;


ALTER FUNCTION "api"."extra_permission_needs"("p_staff_member_id" "uuid", "p_permission_key" "text", "p_division_id" "uuid", "p_location_id" "uuid", "p_expires_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."first_admin_needed"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select not exists (select 1 from public.staff_members where status <> 'invited');
$$;


ALTER FUNCTION "api"."first_admin_needed"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."get_order_by_token"("p_token" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_id uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'MAKOLA_INVALID_INPUT: not an order token' using errcode = 'P0001';
  end if;
  select id into v_id from public.orders where public_token_hash = extensions.digest(p_token, 'sha256');
  if v_id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such order' using errcode = 'P0001';
  end if;
  return private.customer_order_view(v_id);
end;
$_$;


ALTER FUNCTION "api"."get_order_by_token"("p_token" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."grant_staff_permission"("p_staff_member_id" "uuid", "p_permission_key" "text", "p_division_id" "uuid", "p_location_id" "uuid", "p_reason" "text", "p_expires_at" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.staff_members;
  p public.permissions;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_id uuid;
begin
  perform private.require_staff_admin();
  v := private.staff_target(p_staff_member_id);
  if v.status = 'deactivated' then
    raise exception 'MAKOLA_INVALID_INPUT: this account is deactivated' using errcode = 'P0001';
  end if;
  select * into p from public.permissions where key = p_permission_key;
  if p.key is null then
    raise exception 'MAKOLA_INVALID_INPUT: unknown permission' using errcode = 'P0001';
  end if;
  if p.admin_only then
    raise exception 'MAKOLA_INVALID_INPUT: only the admin role has that permission' using errcode = 'P0001';
  end if;
  if char_length(v_reason) not between 1 and 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason of up to 300 characters' using errcode = 'P0001';
  end if;
  if p_expires_at is not null and (p_expires_at <= now() or p_expires_at > now() + interval '366 days') then
    raise exception 'MAKOLA_INVALID_INPUT: the end date is in the next year' using errcode = 'P0001';
  end if;
  if p.cross_division and p_division_id is not null then
    raise exception 'MAKOLA_INVALID_INPUT: this permission covers every division; choose no division'
      using errcode = 'P0001';
  end if;
  if p_division_id is not null and not exists (select 1 from public.divisions where id = p_division_id) then
    raise exception 'MAKOLA_INVALID_INPUT: unknown division' using errcode = 'P0001';
  end if;
  if p_location_id is not null and not exists (select 1 from public.locations where id = p_location_id and is_active) then
    raise exception 'MAKOLA_INVALID_INPUT: unknown location' using errcode = 'P0001';
  end if;
  insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, location_id,
                                              granted_by, reason, expires_at)
  values (v.id, p.key, p_division_id, p_location_id, private.my_staff_id(), v_reason, p_expires_at)
  returning id into v_id;
  perform private.audit('staff.permission_granted', 'staff_member', v.id, null,
                        jsonb_build_object('grant_id', v_id, 'permission', p.key, 'division_id', p_division_id,
                                           'location_id', p_location_id, 'reason', v_reason,
                                           'expires_at', p_expires_at),
                        p_division_id, p_location_id);
  perform private.add_companion_grants(v_id);
  return v_id;
end;
$$;


ALTER FUNCTION "api"."grant_staff_permission"("p_staff_member_id" "uuid", "p_permission_key" "text", "p_division_id" "uuid", "p_location_id" "uuid", "p_reason" "text", "p_expires_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."health"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'database', 'ok',
    'jobs', case when exists (
        select 1 from cron.job j
        where j.schedule = '* * * * *' and j.active
          and not exists (select 1 from cron.job_run_details d
                          where d.jobid = j.jobid and d.status = 'succeeded'
                            and d.end_time > now() - interval '5 minutes'))
      or exists (select 1 from public.notification_outbox n
                 where n.status = 'queued' and n.send_after < now() - interval '15 minutes')
      then 'late' else 'ok' end);
$$;


ALTER FUNCTION "api"."health"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."hide_kds_group"("p_group_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_group public.fulfillment_groups;
  v_location uuid;
  v_staff uuid;
begin
  select g.* into v_group from public.fulfillment_groups g where g.id = p_group_id;
  select dl.location_id into v_location from public.division_locations dl where dl.id = v_group.division_location_id;
  if v_group.id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such ticket' using errcode = 'P0001';
  end if;
  v_staff := private.require_display_manager(v_location, v_group.division_location_id, 'kds_display');
  if not private.kds_hideable(v_group) then
    raise exception 'MAKOLA_INVALID_INPUT: only Ready tickets, or ones in the kitchen for 12 hours, can be hidden'
      using errcode = 'P0001';
  end if;
  insert into public.kds_hidden_groups (group_id, status_at_hide, hidden_by)
  values (v_group.id, v_group.status, v_staff)
  on conflict (group_id) do update
    set status_at_hide = excluded.status_at_hide, hidden_at = now(), hidden_by = excluded.hidden_by;
  perform private.signal_outlet_screens(v_group.division_location_id);
  perform private.audit('kds.ticket_hidden', 'fulfillment_group', v_group.id, null,
                        jsonb_build_object('status', v_group.status), null, v_location);
end;
$$;


ALTER FUNCTION "api"."hide_kds_group"("p_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."kds_board"("p_known" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.require_device('kds.view');
  v_screen public.kds_screens;
  v_outlet public.division_locations;
begin
  select * into v_screen from public.kds_screens where device_id = v.id;
  select * into v_outlet from public.division_locations where id = v.division_location_id;
  v_screen.sound_on_new := coalesce(v_outlet.kds_sound_on_new, true);
  v_screen.show_held_scheduled := coalesce(v_outlet.kds_show_upcoming, true);
  v_screen.ready_visible_minutes := coalesce(v_outlet.kds_ready_visible_minutes, 10);
  return private.kds_board(v.division_location_id, v_screen, p_known)
    || jsonb_build_object('device', jsonb_build_object(
         'id', v.id, 'name', v.name, 'signal_topic', v.signal_topic,
         'can_act', 'kds.transition' = any (v.capabilities) and coalesce(v_screen.mode, 'interactive') = 'interactive',
         'can_complete', 'kds.complete' = any (v.capabilities) and coalesce(v_screen.allow_complete, false),
         'mode', coalesce(v_screen.mode, 'interactive'),
         'layout', case when v_screen.layout::text = 'list' then 'list' else 'board' end,
         'orientation', coalesce(v_screen.orientation, 'auto'),
         'start_fullscreen', coalesce(v_screen.start_fullscreen, false),
         'kiosk', coalesce(v_screen.kiosk, false),
         'rotate_due', v.rotate_requested_at is not null or v.token_rotated_at < now() - interval '30 days'));
end;
$$;


ALTER FUNCTION "api"."kds_board"("p_known" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."kds_board_staff"("p_division_location_id" "uuid", "p_known" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if private.my_staff_id() is null or not private.has_permission('orders.view', p_division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no access to this outlet' using errcode = 'P0001';
  end if;
  return private.kds_board(p_division_location_id, null, p_known);
end;
$$;


ALTER FUNCTION "api"."kds_board_staff"("p_division_location_id" "uuid", "p_known" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."kds_pick"("p_item_id" "uuid", "p_picked" boolean) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.require_device('kds.transition');
  v_item public.order_items;
  v_group public.fulfillment_groups;
begin
  if p_picked is null then
    raise exception 'MAKOLA_INVALID_INPUT: say whether the item is picked' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.kds_screens s where s.device_id = v.id and s.mode = 'interactive') then
    raise exception 'MAKOLA_FORBIDDEN: a display-only screen cannot tick items' using errcode = 'P0001';
  end if;
  select * into v_item from public.order_items where id = p_item_id;
  select * into v_group from public.fulfillment_groups where id = v_item.fulfillment_group_id for update;
  if v_group.id is null or v_group.division_location_id is distinct from v.division_location_id then
    raise exception 'MAKOLA_NOT_FOUND: no such item on this screen' using errcode = 'P0001';
  end if;
  if v_group.status not in ('accepted', 'preparing') then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: items are ticked while the order is being packed'
      using errcode = 'P0001';
  end if;

  if p_picked then
    insert into public.kds_item_picks (order_item_id, fulfillment_group_id, device_id)
    values (v_item.id, v_group.id, v.id)
    on conflict (order_item_id) do nothing;
  else
    delete from public.kds_item_picks where order_item_id = v_item.id;
  end if;
  perform private.signal_group(v_group.id);
  return jsonb_build_object('item_id', v_item.id, 'picked', p_picked);
end;
$$;


ALTER FUNCTION "api"."kds_pick"("p_item_id" "uuid", "p_picked" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."kds_start"("p_group_id" "uuid", "p_expected_version" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.require_device('kds.transition');
  v_group public.fulfillment_groups;
begin
  select * into v_group from public.fulfillment_groups where id = p_group_id;
  if v_group.id is null or v_group.division_location_id is distinct from v.division_location_id then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if v_group.status = 'pending' then
    perform private.transition_fulfillment(p_group_id, 'accepted', p_expected_version, null);
    select * into v_group from public.fulfillment_groups where id = p_group_id;
    return private.transition_fulfillment(p_group_id, 'preparing', v_group.version, null);
  end if;
  return private.transition_fulfillment(p_group_id, 'preparing', p_expected_version, null);
end;
$$;


ALTER FUNCTION "api"."kds_start"("p_group_id" "uuid", "p_expected_version" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."kds_transition"("p_group_id" "uuid", "p_to" "public"."fulfillment_status", "p_expected_version" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.require_device('kds.transition');
begin
  if p_to = 'cancelled' then
    raise exception 'MAKOLA_FORBIDDEN: a kitchen display cannot cancel orders' using errcode = 'P0001';
  end if;
  if p_to = 'completed' and not ('kds.complete' = any (v.capabilities) and exists (
       select 1 from public.kds_screens s where s.device_id = v.id and s.allow_complete)) then
    raise exception 'MAKOLA_FORBIDDEN: this screen does not hand orders over' using errcode = 'P0001';
  end if;
  return private.transition_fulfillment(p_group_id, p_to, p_expected_version, null);
end;
$$;


ALTER FUNCTION "api"."kds_transition"("p_group_id" "uuid", "p_to" "public"."fulfillment_status", "p_expected_version" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."kitchen_queue"("p_location_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if private.my_staff_id() is null or p_location_id is null
     or not (p_location_id = any (private.my_locations('devices.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: viewing devices needs devices.view at this location' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'now', now(),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'label', g.label, 'number', o.display_number, 'status', g.status,
        'outlet', dv.name, 'customer', private.short_name(o.contact_name),
        'since', coalesce(g.released_at, o.placed_at),
        'acknowledged', g.status <> 'pending',
        'hideable', private.kds_hideable(g),
        'hidden_at', h.hidden_at,
        'hidden_by', (select sm.display_name from public.staff_members sm where sm.id = h.hidden_by))
        order by coalesce(g.released_at, o.placed_at), g.id)
      from public.fulfillment_groups g
      join public.orders o on o.id = g.order_id
      join public.division_locations dl on dl.id = g.division_location_id
      join public.divisions dv on dv.id = dl.division_id
      left join public.kds_hidden_groups h on h.group_id = g.id and h.status_at_hide = g.status
      where dl.location_id = p_location_id
        and exists (select 1 from public.devices d where d.division_location_id = dl.id and d.kind = 'kds_display')
        and (g.status in ('pending', 'accepted', 'preparing')
             or (g.status = 'ready' and g.ready_at > now() - interval '24 hours'))), '[]'::jsonb));
end;
$$;


ALTER FUNCTION "api"."kitchen_queue"("p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."kitchen_settings"("p_division_location_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
    'sound_on_new', v.kds_sound_on_new, 'show_upcoming', v.kds_show_upcoming,
    'ready_visible_minutes', v.kds_ready_visible_minutes,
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


ALTER FUNCTION "api"."kitchen_settings"("p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."list_devices"("p_location_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if private.my_staff_id() is null or p_location_id is null
     or not (p_location_id = any (private.my_locations('devices.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: viewing devices needs devices.view at this location' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', d.id, 'kind', d.kind, 'name', d.name, 'status', d.status,
      'division_location_id', d.division_location_id, 'outlet', dv.name,
      'capabilities', d.capabilities, 'last_seen_at', d.last_seen_at, 'paired_at', d.paired_at,
      'revoked_at', d.revoked_at, 'revoke_reason', d.revoke_reason, 'app_version', d.app_version,
      'user_agent', d.platform_info ->> 'user_agent', 'created_at', d.created_at,
      'rotate_requested_at', d.rotate_requested_at, 'token_rotated_at', d.token_rotated_at,
      'pairing_expires_at', (select c.expires_at from private.device_pairing_codes c
                             where c.device_id = d.id and c.expires_at > now()),
      'screen', (select jsonb_build_object(
                   'id', s.id, 'allow_complete', s.allow_complete, 'show_held_scheduled', s.show_held_scheduled,
                   'sound_on_new', s.sound_on_new, 'ready_visible_minutes', s.ready_visible_minutes,
                   'show_channels', s.show_channels, 'mode', s.mode,
                   'layout', case when s.layout::text = 'list' then 'list' else 'board' end,
                   'orientation', s.orientation, 'start_fullscreen', s.start_fullscreen,
                   'kiosk', s.kiosk)
                 from public.kds_screens s where s.device_id = d.id))
      order by d.status = 'revoked', d.created_at)
    from public.devices d
    left join public.division_locations dl on dl.id = d.division_location_id
    left join public.divisions dv on dv.id = dl.division_id
    where d.location_id = p_location_id
  ), '[]'::jsonb);
end;
$$;


ALTER FUNCTION "api"."list_devices"("p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."live_banners"("p_division_code" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(jsonb_agg(x.banner order by x.sort_order, x.created_at), '[]'::jsonb)
  from (
    select b.sort_order, b.created_at, jsonb_strip_nulls(jsonb_build_object(
      'id', b.id, 'title', b.title, 'body', b.body, 'image_path', b.image_path,
      'button_label', case when coalesce(o.id, c.id) is not null then b.button_label end,
      'offering_id', o.id, 'category_slug', c.slug)) as banner
    from public.promo_banners b
    join public.divisions d on d.id = b.division_id and d.code = p_division_code and d.is_active
    left join public.division_offerings o on o.id = b.link_offering_id and o.status = 'active' and o.available_online
    left join public.categories c on c.id = b.link_category_id and c.is_visible and c.archived_at is null
    where b.is_active and b.archived_at is null
      and (b.starts_at is null or b.starts_at <= now()) and (b.ends_at is null or b.ends_at > now())
    order by b.sort_order, b.created_at
    limit 3
  ) x;
$$;


ALTER FUNCTION "api"."live_banners"("p_division_code" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."location_details"("p_division_location_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations;
  l public.locations;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.view'))::uuid[])
             or v.id = any ((select private.my_outlets('orders.view'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: viewing the business details needs settings.view or orders.view at this outlet'
      using errcode = 'P0001';
  end if;
  select * into l from public.locations where id = v.location_id;
  return jsonb_build_object(
    'location_id', l.id,
    'name', l.name,
    'phone_e164', l.phone_e164,
    'contact_email', l.contact_email,
    'address_line1', l.address_line1,
    'address_line2', l.address_line2,
    'city', l.city,
    'region', l.region,
    'postal_code', l.postal_code,
    'country', l.country,
    'timezone', l.timezone,
    'currency', v.currency,
    'time_zones', to_jsonb(private.us_time_zones()),
    'can_edit', private.can_edit_location(l.id));
end;
$$;


ALTER FUNCTION "api"."location_details"("p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."move_banner"("p_id" "uuid", "p_direction" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_division uuid;
  v_ids uuid[];
  v_pos integer;
  v_other integer;
begin
  select division_id into v_division from public.promo_banners where id = p_id and archived_at is null;
  if v_division is null then
    raise exception 'MAKOLA_NOT_FOUND: banner not found' using errcode = 'P0001';
  end if;
  perform private.require_promotions(v_division, 'promotions.manage');
  if p_direction is null or p_direction not in (-1, 1) then
    raise exception 'MAKOLA_INVALID_INPUT: direction is -1 or 1' using errcode = 'P0001';
  end if;
  select array_agg(id order by sort_order, created_at) into v_ids
  from public.promo_banners where division_id = v_division and archived_at is null;
  v_pos := array_position(v_ids, p_id);
  v_other := v_pos + p_direction;
  if v_other < 1 or v_other > cardinality(v_ids) then
    return;
  end if;
  v_ids[v_pos] := v_ids[v_other];
  v_ids[v_other] := p_id;
  update public.promo_banners b set sort_order = x.n - 1, updated_at = now()
  from unnest(v_ids) with ordinality x(id, n)
  where b.id = x.id and b.sort_order <> x.n - 1;
  perform private.audit('promotion.banner.move', 'promo_banner', p_id, null,
                        jsonb_build_object('direction', p_direction), v_division);
end;
$$;


ALTER FUNCTION "api"."move_banner"("p_id" "uuid", "p_direction" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."my_access"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'account_type', case when private.is_staff_jwt() then 'staff'
                         when (select auth.uid()) is not null then 'customer'
                         else 'anonymous' end,
    'aal', (select auth.jwt()) ->> 'aal',
    'staff', (
      select jsonb_build_object(
        'id', sm.id,
        'username', sm.username,
        'display_name', sm.display_name,
        'status', sm.status,
        'must_change_password', sm.must_change_password,
        'session_fresh', private.staff_session_is_fresh()
      )
      from public.staff_members sm
      where sm.auth_user_id = (select auth.uid()) and private.is_staff_jwt()
    ),
    'outlets', coalesce((
      select jsonb_agg(o order by o ->> 'division_code', o ->> 'location_id')
      from (
        select jsonb_build_object(
          'division_location_id', g.division_location_id,
          'division_id', g.division_id,
          'division_code', d.code,
          'location_id', g.location_id,
          'permissions', jsonb_agg(distinct g.permission_key)
        ) as o
        from private.my_grants() g
        join public.divisions d on d.id = g.division_id
        group by g.division_location_id, g.division_id, d.code, g.location_id
      ) x
    ), '[]'::jsonb),
    'platform_permissions', coalesce((
      select jsonb_agg(distinct g.permission_key)
      from private.my_grants() g
      where g.all_divisions and g.all_locations
    ), '[]'::jsonb)
  );
$$;


ALTER FUNCTION "api"."my_access"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."my_order"("p_order_ref" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select private.customer_order_view(private.my_order_id(p_order_ref));
$$;


ALTER FUNCTION "api"."my_order"("p_order_ref" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."my_orders"("p_limit" integer DEFAULT 20) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_customer uuid := private.my_customer_id();
begin
  if v_customer is null then
    raise exception 'MAKOLA_FORBIDDEN: sign in to see your orders' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(x.row order by x.placed_at desc)
    from (
      select o.placed_at, jsonb_build_object(
        'order_ref', o.order_ref, 'display_number', o.display_number, 'status', o.status,
        'payment_status', o.payment_status, 'placed_at', o.placed_at,
        -- What it costs now; a cancelled order keeps the total it had.
        'total_cents', case when exists (select 1 from public.fulfillment_groups g
                                         where g.order_id = o.id and (g.status <> 'cancelled' or g.charge_kept))
                            then private.order_owed_cents(o.id) else o.total_cents end,
        'item_count', (select coalesce(sum(i.quantity), 0) from public.order_items i
                       join public.fulfillment_groups g on g.id = i.fulfillment_group_id where g.order_id = o.id),
        'summary', (select string_agg(i.product_name, ', ' order by g.label, i.line_number)
                    from public.order_items i
                    join public.fulfillment_groups g on g.id = i.fulfillment_group_id where g.order_id = o.id),
        'divisions', (select jsonb_agg(distinct d.name) from public.fulfillment_groups g
                      join public.divisions d on d.id = g.division_id where g.order_id = o.id)) as row
      from public.orders o
      where o.customer_id = any (private.my_customer_ids()) and o.channel = 'online'
      order by o.placed_at desc
      limit least(greatest(coalesce(p_limit, 20), 1), 100)
    ) x
  ), '[]'::jsonb);
end;
$$;


ALTER FUNCTION "api"."my_orders"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."my_rewards"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_customer uuid := private.my_customer_id();
begin
  if v_customer is null then
    raise exception 'MAKOLA_FORBIDDEN: sign in to see your points' using errcode = 'P0001';
  end if;
  return jsonb_build_object('programs', coalesce((
    select jsonb_agg(jsonb_build_object(
      'division_code', d.code, 'division_name', d.name, 'is_active', rp.is_active,
      'points_per_dollar', rp.points_per_dollar, 'reward_points', rp.reward_points,
      'reward_value_cents', rp.reward_value_cents,
      'balance', private.reward_balance(v_customer, d.id),
      'expires_at', case when private.reward_balance(v_customer, d.id) > 0
                         then private.reward_expires_at(v_customer, d.id) end,
      'activity', coalesce((
        select jsonb_agg(jsonb_build_object('kind', a.kind, 'points', a.points, 'created_at', a.created_at,
                                            'order_ref', a.order_ref) order by a.created_at desc)
        from (select l.kind, l.points, l.created_at, o.order_ref
              from public.reward_ledger l left join public.orders o on o.id = l.order_id
              where l.customer_id = v_customer and l.division_id = d.id
              order by l.created_at desc limit 20) a), '[]'::jsonb))
      order by d.code)
    from public.reward_programs rp
    join public.divisions d on d.id = rp.division_id and d.is_active
    where rp.is_active or exists (select 1 from public.reward_ledger l
                                  where l.customer_id = v_customer and l.division_id = d.id)), '[]'::jsonb));
end;
$$;


ALTER FUNCTION "api"."my_rewards"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."my_staff_session"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'staff_member_id', sm.id,
    'username', sm.username,
    'display_name', sm.display_name,
    'status', sm.status,
    'must_change_password', sm.must_change_password,
    'family_id', f.id,
    'started_at', f.started_at,
    'expires_at', f.started_at + interval '12 hours',
    'app', ss.app,
    'mfa_verified', private.staff_mfa_ok(),
    'mfa_required', exists (select 1 from private.staff_member_grants(sm.id) g where g.requires_mfa)
  )
  from public.staff_members sm
  join private.staff_session_families f on f.id = private.my_session_family()
  join private.staff_sessions ss on ss.session_id = private.jwt_session_id()
  where sm.id = private.my_live_staff_member() and f.staff_member_id = sm.id;
$$;


ALTER FUNCTION "api"."my_staff_session"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."my_workspaces"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with me as (
    select sm.id, sm.default_workspace_key, sm.default_division_id, sm.default_location_id
    from public.staff_members sm
    where sm.id = private.my_live_staff_member() and sm.status = 'active'
  ),
  by_role as (
    select r.workspace_key, r.division_id, r.location_id
    from me cross join lateral private.workspace_instances_from(me.id, private.staff_mfa_ok(), true) r
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', w.key,
      'app', w.app,
      'path', w.path,
      'label', w.label,
      'description', w.description,
      'division_id', i.division_id,
      'division_code', d.code,
      'division_name', d.name,
      'location_id', i.location_id,
      'location_name', l.name,
      'status', case w.availability when 'live' then 'available' else 'planned' end,
      'is_default', me.default_workspace_key = w.key
                    and me.default_division_id is not distinct from i.division_id
                    and me.default_location_id is not distinct from i.location_id,
      'via_role', exists (
        select 1 from by_role b
        where b.workspace_key = i.workspace_key
          and b.division_id is not distinct from i.division_id
          and b.location_id is not distinct from i.location_id)
    ) order by w.sort_order, d.code nulls first, l.name nulls first), '[]'::jsonb)
  from me
  cross join lateral private.staff_workspace_instances(me.id, private.staff_mfa_ok()) i
  join public.workspaces w on w.key = i.workspace_key
  left join public.divisions d on d.id = i.division_id
  left join public.locations l on l.id = i.location_id;
$$;


ALTER FUNCTION "api"."my_workspaces"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."order_detail"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order public.orders;
  v_outlets uuid[];
  v_staff_id uuid := private.my_staff_id();
  v_allowed boolean;
begin
  select * into v_order from public.orders where id = p_order_id;
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
  v_allowed := v_order.id is not null and (
    (v_order.customer_id is not null and v_order.customer_id = any (private.my_customer_ids()))
    or v_order.location_id = any ((select private.my_locations('orders.view.all'))::uuid[])
    or (v_outlets <@ private.my_outlets('pos.access') and v_outlets <@ private.my_outlets('orders.view'))
    or (v_staff_id is not null and v_order.assisted_by_staff_id = v_staff_id)
  );
  if not coalesce(v_allowed, false) then
    raise exception 'MAKOLA_FORBIDDEN: no such order' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'id', v_order.id, 'order_ref', v_order.order_ref, 'display_number', v_order.display_number,
    'location_id', v_order.location_id, 'channel', v_order.channel, 'origin_app', v_order.origin_app,
    'status', v_order.status, 'payment_status', v_order.payment_status, 'placed_at', v_order.placed_at,
    'contact_name', v_order.contact_name, 'contact_email', v_order.contact_email,
    'contact_phone', v_order.contact_phone_e164, 'customer_note', v_order.customer_note,
    'related_order_id', v_order.related_order_id,
    'subtotal_cents', v_order.subtotal_cents, 'discount_cents', v_order.discount_cents,
    'tax_cents', v_order.tax_cents, 'fee_cents', v_order.fee_cents, 'tip_cents', v_order.tip_cents,
    'total_cents', v_order.total_cents,
    'groups', (select jsonb_agg(private.group_json(g.id, v_staff_id is not null) order by g.label)
               from public.fulfillment_groups g where g.order_id = v_order.id),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'method', y.method, 'status', y.status,
                                                              'amount_cents', y.amount_cents) order by y.created_at),
                                 '[]')
                 from public.payments y where y.order_id = v_order.id)
  );
end;
$$;


ALTER FUNCTION "api"."order_detail"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."order_payments"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_outlets uuid[];
  v_order public.orders;
  v_card public.payments;
begin
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
  if private.my_staff_id() is null or v_outlets is null
     or not (v_outlets && private.my_outlets('orders.view') or v_outlets && private.my_outlets('payments.view')) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot see this order''s payments' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = p_order_id;
  select * into v_card from public.payments
  where order_id = p_order_id and method = 'card_online' and status = 'succeeded'
  order by succeeded_at desc limit 1;

  return jsonb_build_object(
    'order_id', v_order.id,
    'pay_online', v_order.pay_online,
    'payment_status', v_order.payment_status,
    'total_cents', v_order.total_cents,
    'owed_cents', private.order_owed_cents(v_order.id),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', p.id, 'method', p.method, 'status', p.status, 'amount_cents', p.amount_cents,
                   'currency', p.currency, 'card_brand', p.card_brand, 'card_last4', p.card_last4, 'wallet', p.wallet,
                   'provider_state', p.provider_state, 'livemode', p.livemode, 'expires_at', p.expires_at,
                   'failure_message', p.failure_message, 'created_at', p.created_at, 'succeeded_at', p.succeeded_at,
                   'collected_by', (select s.display_name from public.staff_members s where s.id = p.collected_by_staff_id))
                   order by p.created_at), '[]')
                 from public.payments p where p.order_id = p_order_id),
    'refunds', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', r.id, 'kind', r.kind, 'status', r.status, 'amount_cents', r.amount_cents,
                  'currency', r.currency, 'reason', r.reason, 'failure_message', r.failure_message,
                  'part', (select d.name from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
                           where g.id = r.fulfillment_group_id),
                  'requested_by', (select s.display_name from public.staff_members s where s.id = r.requested_by_staff_id),
                  'created_at', r.created_at, 'settled_at', r.settled_at,
                  'attempts', a.attempts, 'last_error', a.last_error,
                  'stuck', r.status = 'failed' or (r.status in ('requested', 'sent') and coalesce(a.attempts, 0) >= 3))
                  order by r.created_at), '[]')
                from public.refunds r left join private.refund_attempts a on a.refund_id = r.id
                where r.order_id = p_order_id),
    'disputes', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', d.id, 'status', d.status, 'reason', d.reason, 'amount_cents', d.amount_cents,
                   'opened_at', d.opened_at) order by d.opened_at), '[]')
                 from public.payment_disputes d where d.order_id = p_order_id),
    'refundable_cents', case when v_card.id is null then 0
                             else greatest(v_card.amount_cents - private.refund_committed(v_card.id), 0) end,
    'can_refund', v_card.id is not null and v_outlets <@ private.my_outlets('payments.refund'),
    -- The parts this person may refund on their own (ADR-090): each up to what it still holds.
    'refundable_parts', case when v_card.id is null then '[]'::jsonb else (
      select coalesce(jsonb_agg(jsonb_build_object(
               'group_id', g.id, 'division', d.name,
               'refundable_cents', greatest(least(
                 v_card.amount_cents - private.refund_committed(v_card.id),
                 g.total_cents - (select r.total_cents from private.group_removed(g.id) r)
                 - coalesce((select sum(f.amount_cents) from public.refunds f
                             where f.fulfillment_group_id = g.id and f.order_item_removal_id is null
                               and f.status in ('requested', 'sent', 'succeeded')), 0)), 0))
             order by g.label), '[]'::jsonb)
      from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
      where g.order_id = p_order_id and g.division_location_id = any (private.my_outlets('payments.refund'))) end
  );
end;
$$;


ALTER FUNCTION "api"."order_payments"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."outlet_order"("p_group_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_outlets uuid[];
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_group from public.fulfillment_groups where id = p_group_id;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = v_group.order_id;
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = v_order.id;

  return private.group_json(v_group.id, true) || jsonb_build_object(
    'order_id', v_order.id,
    'order_ref', v_order.order_ref,
    'display_number', v_order.display_number,
    'channel', v_order.channel,
    'origin_app', v_order.origin_app,
    'placed_at', v_order.placed_at,
    'released_at', v_group.released_at,
    'started_at', v_group.started_at,
    'cancel_reason', v_group.cancel_reason,
    'collect_by', private.collect_by(v_group),
    'paid_at_counter', exists (select 1 from public.payments p where p.order_id = v_order.id
                               and p.status = 'succeeded' and p.method <> 'card_online'),
    'contact_name', v_order.contact_name,
    'contact_phone', v_order.contact_phone_e164,
    'customer_note', v_order.customer_note,
    'payment_status', v_order.payment_status,
    'related_order_id', v_order.related_order_id,
    'addon_to', (select r.display_number from public.orders r where r.id = v_order.related_order_id),
    'timezone', (select l.timezone from public.locations l where l.id = v_order.location_id),
    'other_groups', (select count(*) from public.fulfillment_groups x where x.order_id = v_order.id and x.id <> v_group.id),
    'other_items', (select coalesce(sum(1), 0) from public.order_items i
                    join public.fulfillment_groups x on x.id = i.fulfillment_group_id
                    where x.order_id = v_order.id and x.id <> v_group.id),
    -- The whole order is paid at once (FR-S-07); only someone who may take payment
    -- for every outlet in it sees the amount due.
    'can_take_payment', v_order.status <> 'cancelled'
                        and v_order.payment_status in ('unpaid', 'pending', 'partially_paid')
                        and v_outlets <@ private.my_outlets('orders.fulfill'),
    'amount_due_cents', case when v_outlets <@ private.my_outlets('orders.fulfill') then
                          private.order_due_cents(v_order.id) end,
    'require_payment_before_handover', (select dl.require_payment_before_handover from public.division_locations dl
                                        where dl.id = v_group.division_location_id),
    'can', jsonb_build_object(
      'fulfill', private.has_permission('orders.fulfill', v_group.division_location_id),
      'cancel', private.has_permission('orders.cancel', v_group.division_location_id),
      'cancel_after_accept', private.has_permission('orders.cancel.after_accept', v_group.division_location_id)),
    'events', (select coalesce(jsonb_agg(jsonb_build_object(
                 'at', e.created_at, 'type', e.event_type, 'from', e.from_status, 'to', e.to_status, 'note', e.note,
                 'actor', case e.actor_kind
                            when 'staff' then coalesce((select s.display_name from public.staff_members s
                                                        where s.id = e.actor_id), 'Staff')
                            when 'customer' then 'Customer'
                            when 'device' then 'Kitchen display'
                            else 'System' end)
                 -- Events of one transaction share created_at: placement comes first.
                 order by e.created_at, case e.event_type when 'placed' then 0 when 'group_created' then 1 else 2 end,
                          e.id), '[]')
               from public.order_events e
               where e.order_id = v_order.id and (e.fulfillment_group_id is null or e.fulfillment_group_id = v_group.id))
  );
end;
$$;


ALTER FUNCTION "api"."outlet_order"("p_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."outlet_settings"("p_division_location_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations;
  v_location public.locations;
  v_tz text;
  v_today date;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.view'))::uuid[])
             or v.id = any ((select private.my_outlets('orders.view'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: viewing outlet settings needs settings.view or orders.view at this outlet'
      using errcode = 'P0001';
  end if;
  select * into v_location from public.locations l where l.id = v.location_id;
  v_tz := v_location.timezone;
  v_today := (now() at time zone v_tz)::date;

  return jsonb_build_object(
    'division_location_id', v.id,
    'timezone', v_tz,
    'today', v_today,
    'can_edit', v.id = any ((select private.my_outlets('settings.edit'))::uuid[]),
    'can_pause', v.id = any ((select private.my_outlets('settings.edit'))::uuid[])
                 or v.id = any ((select private.my_outlets('orders.pause_online'))::uuid[]),
    'online_ordering_enabled', v.online_ordering_enabled,
    'pos_enabled', v.pos_enabled,
    'allow_guest_checkout', v.allow_guest_checkout,
    'prep_minutes_min', v.prep_minutes_min,
    'prep_minutes_max', v.prep_minutes_max,
    'last_order_cutoff_minutes', v.last_order_cutoff_minutes,
    'customer_cancel_window_minutes', v.customer_cancel_window_minutes,
    'collection_deadline_minutes', v.collection_deadline_minutes,
    'require_payment_before_handover', v.require_payment_before_handover,
    'allowed_pos_methods', to_jsonb(v.allowed_pos_methods),
    'auto_accept_online', v.auto_accept_online,  -- 0049
    'auto_accept_pos', v.auto_accept_pos,
    'location_id', v_location.id,
    'require_registered_pos_terminal', v_location.require_registered_pos_terminal,
    'can_edit_location', private.can_edit_location(v_location.id),
    'delivery_enabled', v.delivery_enabled,
    'card_payments_enabled', v.card_payments_enabled,  -- ADR-074
    'card_payment_minutes', v.card_payment_minutes,
    'delivery', jsonb_build_object(
      'origin_latitude', v.delivery_origin_latitude,
      'origin_longitude', v.delivery_origin_longitude,
      'minimum_cents', v.delivery_minimum_cents,
      'free_from_cents', v.free_delivery_threshold_cents,
      'tiers', (select coalesce(jsonb_agg(jsonb_build_object('up_to_miles', t.up_to_miles, 'fee_cents', t.fee_cents)
                                          order by t.up_to_miles), '[]'::jsonb)
                from public.delivery_fee_tiers t where t.division_location_id = v.id)),
    'paused', coalesce(v.ordering_paused_until > now(), false),
    'paused_until', case when v.ordering_paused_until > now() and v.ordering_paused_until <> 'infinity'
                         then v.ordering_paused_until end,
    'open_now', private.outlet_is_open(v.id, now()),
    'taking_orders_now', private.outlet_is_open(v.id, now())
                         and private.outlet_is_open(v.id, now() + make_interval(mins => v.last_order_cutoff_minutes)),
    'hours', (select coalesce(jsonb_agg(jsonb_build_object(
                'weekday', h.weekday, 'opens_at', private.hhmm(h.opens_at), 'closes_at', private.hhmm(h.closes_at))
                order by h.weekday, h.opens_at), '[]'::jsonb)
              from public.division_location_hours h where h.division_location_id = v.id),
    'special_days', (select coalesce(jsonb_agg(jsonb_build_object(
                       'date', d.date, 'is_closed', d.is_closed, 'note', d.note,
                       'hours', d.hours) order by d.date), '[]'::jsonb)
                     from (select s.date, bool_or(s.is_closed) as is_closed, max(s.note) as note,
                                  coalesce(jsonb_agg(jsonb_build_object(
                                    'opens_at', private.hhmm(s.opens_at), 'closes_at', private.hhmm(s.closes_at))
                                    order by s.opens_at) filter (where not s.is_closed), '[]'::jsonb) as hours
                           from public.division_location_special_hours s
                           where s.division_location_id = v.id and s.date >= v_today
                           group by s.date) d)
  );
end;
$$;


ALTER FUNCTION "api"."outlet_settings"("p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pause_online_ordering"("p_division_location_id" "uuid", "p_minutes" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations := private.require_online_pauser(p_division_location_id);
  v_until timestamptz;
begin
  if not v.online_ordering_enabled then
    raise exception 'MAKOLA_INVALID_INPUT: online ordering is off' using errcode = 'P0001';
  end if;
  if p_minutes is not null and p_minutes not between 5 and 720 then
    raise exception 'MAKOLA_INVALID_INPUT: pause for 5 minutes to 12 hours, or until you reopen' using errcode = 'P0001';
  end if;
  v_until := case when p_minutes is null then 'infinity'::timestamptz
                  else now() + make_interval(mins => p_minutes) end;
  update public.division_locations set ordering_paused_until = v_until where id = v.id;
  perform private.audit('outlet.ordering_paused', 'division_location', v.id,
                        jsonb_build_object('paused_until', v.ordering_paused_until),
                        jsonb_build_object('paused_until', v_until, 'minutes', p_minutes),
                        v.division_id, v.location_id);
  return jsonb_build_object('paused_until', case when p_minutes is null then null else v_until end);
end;
$$;


ALTER FUNCTION "api"."pause_online_ordering"("p_division_location_id" "uuid", "p_minutes" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."payments_attention"("p_division_location_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations;
  v_last timestamptz;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any (private.my_outlets('orders.view')) or v.id = any (private.my_outlets('payments.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot see this outlet''s payments' using errcode = 'P0001';
  end if;
  select last_run_at into v_last from private.payments_sweep_state;
  return jsonb_build_object(
    'card_payments_enabled', v.card_payments_enabled,
    'job_stalled', v.card_payments_enabled and (v_last is null or v_last < now() - interval '5 minutes'),
    'job_last_run_at', v_last,
    'items', (select coalesce(jsonb_agg(x.j order by x.at desc), '[]') from (
      select r.created_at as at, jsonb_build_object(
               'kind', 'refund', 'order_id', o.id, 'order_ref', o.order_ref, 'display_number', o.display_number,
               'group_id', (select g.id from public.fulfillment_groups g
                            where g.order_id = o.id and g.division_location_id = v.id limit 1),
               'amount_cents', r.amount_cents, 'status', r.status,
               'detail', coalesce(r.failure_message, a.last_error)) as j
      from public.refunds r
      join public.orders o on o.id = r.order_id
      left join private.refund_attempts a on a.refund_id = r.id
      where (r.status = 'failed' or (r.status in ('requested', 'sent') and coalesce(a.attempts, 0) >= 3))
        and exists (select 1 from public.fulfillment_groups g where g.order_id = o.id and g.division_location_id = v.id)
      union all
      select d.opened_at, jsonb_build_object(
               'kind', 'dispute', 'order_id', o.id, 'order_ref', o.order_ref, 'display_number', o.display_number,
               'group_id', (select g.id from public.fulfillment_groups g
                            where g.order_id = o.id and g.division_location_id = v.id limit 1),
               'amount_cents', d.amount_cents, 'status', d.status, 'detail', d.reason)
      from public.payment_disputes d
      join public.orders o on o.id = d.order_id
      where d.status not in ('won', 'lost', 'warning_closed', 'prevented')
        and exists (select 1 from public.fulfillment_groups g where g.order_id = o.id and g.division_location_id = v.id)
    ) x)
  );
end;
$$;


ALTER FUNCTION "api"."payments_attention"("p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pickup_times"("p_division" "text", "p_days" integer DEFAULT 3) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_dl public.division_locations;
  v_tz text;
  v_days integer := least(greatest(coalesce(p_days, 3), 1), 7);
  v_first timestamptz;
  v_paused boolean;
begin
  select dl.* into v_dl
  from public.division_locations dl
  join public.divisions d on d.id = dl.division_id and d.is_active
  join public.locations l on l.id = dl.location_id and l.is_active
  where d.code = p_division and dl.is_active and dl.online_ordering_enabled and dl.pickup_enabled
  order by dl.id limit 1;
  if v_dl.id is null then
    raise exception 'MAKOLA_ITEM_UNAVAILABLE: % does not take online pickup orders', p_division using errcode = 'P0001';
  end if;
  select timezone into v_tz from public.locations where id = v_dl.location_id;
  v_paused := coalesce(v_dl.ordering_paused_until > now(), false);

  -- The first slot: now + the longest prep time, rounded up to a quarter hour.
  v_first := to_timestamp(ceil(extract(epoch from now() + make_interval(mins => v_dl.prep_minutes_max)) / 900) * 900);

  return jsonb_build_object(
    'timezone', v_tz,
    'paused', v_paused,
    'asap', not v_paused
            and private.outlet_is_open(v_dl.id, now())
            and private.outlet_is_open(v_dl.id, now() + make_interval(mins => v_dl.last_order_cutoff_minutes)),
    'prep_minutes_min', v_dl.prep_minutes_min,
    'prep_minutes_max', v_dl.prep_minutes_max,
    'slots', (select coalesce(jsonb_agg(to_jsonb(t) order by t), '[]'::jsonb)
              from generate_series(v_first, now() + make_interval(days => v_days), interval '15 minutes') t
              where private.outlet_is_open(v_dl.id, t)
                and (v_dl.ordering_paused_until is null or t > v_dl.ordering_paused_until))
  );
end;
$$;


ALTER FUNCTION "api"."pickup_times"("p_division" "text", "p_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."place_order"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_options jsonb := private.order_options(p);
  v_key uuid := private.juuid(p, 'idempotency_key');
  v_expected bigint := private.jint(p, 'expected_total_cents');
  v_hash bytea := extensions.digest(p::text, 'sha256');
  v_ctx jsonb;
  v_cart jsonb;
  v_priced jsonb;
  v_existing private.order_requests;
  v_channel public.order_channel;
  v_online boolean;
  v_location public.locations;
  v_customer jsonb;
  v_customer_id uuid;
  v_guest boolean := false;
  v_staff_id uuid;
  v_contact_name text;
  v_contact_email text;
  v_contact_phone text;
  v_related uuid := private.juuid(p, 'related_order_id');
  v_rel public.orders;
  v_order_id uuid := public.uuid_v7();
  v_token text;
  v_business_date date;
  v_number integer;
  v_group jsonb;
  v_line jsonb;
  v_mod jsonb;
  v_group_id uuid;
  v_group_ids uuid[] := '{}'::uuid[];
  v_item_id uuid;
  v_status public.fulfillment_status;
  v_hold public.hold_reason;
  v_release timestamptz;
  v_line_no integer;
  v_actor record;
  v_mov record;
  v_pay_card boolean := v_options ->> 'payment' = 'card';  -- ADR-074
  v_card_ok boolean;
  v_pay_minutes integer;
  v_payment_id uuid;
begin
  if v_key is null then
    raise exception 'MAKOLA_INVALID_INPUT: idempotency_key is required' using errcode = 'P0001';
  end if;

  v_ctx := private.order_context(p);

  -- Idempotency (step 2): one request per (actor, key); same payload → same order.
  perform pg_advisory_xact_lock(hashtextextended((v_ctx ->> 'actor_key') || ':' || v_key, 0));
  select * into v_existing from private.order_requests
  where actor_key = v_ctx ->> 'actor_key' and idempotency_key = v_key;
  if v_existing.order_id is not null then
    if v_existing.payload_hash <> v_hash then
      raise exception 'MAKOLA_IDEMPOTENCY_CONFLICT: this key was used for a different order' using errcode = 'P0001';
    end if;
    return private.order_result(v_existing.order_id,
      case when (select customer_id is null or c.created_via = 'guest_checkout' and c.auth_user_id is null
                 from public.orders o left join public.customers c on c.id = o.customer_id
                 where o.id = v_existing.order_id) and v_ctx ->> 'channel' = 'online'
           then private.order_token(v_existing.order_id, v_key) end);
  end if;

  -- Manager approvals for cutoff overrides are used here, once (ADR-062); a failed
  -- order rolls their use back, and a retried key returned above never reaches here.
  v_ctx := v_ctx || jsonb_build_object('approved_overrides', private.cutoff_approvals(p, v_key, true));
  v_cart := private.resolve_cart(p, v_ctx);
  v_cart := private.apply_savings(v_cart, v_ctx, p, true);  -- offers, and the code or reward (ADR-079)
  v_priced := private.price_cart(v_cart, coalesce((v_cart #>> '{saving,amount_cents}')::bigint, 0),
                                 (v_options ->> 'tip_bps')::integer);

  if v_expected is not null and v_expected <> (v_priced ->> 'total_cents')::bigint then
    raise exception 'MAKOLA_PRICE_CHANGED: the total is now % cents', v_priced ->> 'total_cents'
      using errcode = 'P0001',
            detail = jsonb_build_object('total_cents', (v_priced ->> 'total_cents')::bigint)::text;
  end if;

  v_channel := (v_ctx ->> 'channel')::public.order_channel;
  v_online := v_channel = 'online';
  -- ADR-074: Pay now is online only, at outlets that take cards, from Stripe's minimum.
  if v_pay_card then
    if not v_online then
      raise exception 'MAKOLA_INVALID_INPUT: card payment here is for online orders' using errcode = 'P0001';
    end if;
    if (v_priced ->> 'total_cents')::bigint < 50 then
      raise exception 'MAKOLA_INVALID_INPUT: card payment needs a total of at least 0.50' using errcode = 'P0001';
    end if;
    select bool_and(dl.card_payments_enabled), min(dl.card_payment_minutes) into v_card_ok, v_pay_minutes
    from jsonb_array_elements(v_priced -> 'groups') g
    join public.division_locations dl on dl.id = (g ->> 'division_location_id')::uuid;
    if not coalesce(v_card_ok, false) then
      raise exception 'MAKOLA_FORBIDDEN: card payment is not available here' using errcode = 'P0001';
    end if;
  end if;
  v_staff_id := (v_ctx ->> 'staff_id')::uuid;
  v_customer_id := (v_ctx ->> 'customer_id')::uuid;
  v_customer := v_ctx -> 'customer';
  select * into v_location from public.locations where id = (v_ctx ->> 'location_id')::uuid;

  -- Contact details
  v_contact_name := private.jtext(v_customer, 'name', 120);
  v_contact_email := lower(private.jtext(v_customer, 'email', 254));
  v_contact_phone := private.jtext(v_customer, 'phone', 16);
  if v_contact_email is not null and v_contact_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'MAKOLA_INVALID_INPUT: customer.email is not an email address' using errcode = 'P0001';
  end if;
  if v_contact_phone is not null and v_contact_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'MAKOLA_INVALID_INPUT: customer.phone must be in E.164 form' using errcode = 'P0001';
  end if;

  -- Customer (step 8)
  if v_customer_id is not null then
    select coalesce(v_contact_name, c.full_name), coalesce(v_contact_email, c.email::text),
           coalesce(v_contact_phone, c.phone_e164)
    into v_contact_name, v_contact_email, v_contact_phone
    from public.customers c where c.id = v_customer_id;
  elsif v_online then
    v_guest := true;
    if exists (select 1 from jsonb_array_elements(v_cart -> 'groups') g
               where not (g ->> 'allow_guest_checkout')::boolean) then
      raise exception 'MAKOLA_FORBIDDEN: sign in to order here' using errcode = 'P0001';
    end if;
    if v_contact_name is null or v_contact_email is null then
      raise exception 'MAKOLA_INVALID_INPUT: guests give a name and an email' using errcode = 'P0001';
    end if;
    -- Match an earlier guest record by email; accounts are never matched this way.
    select c.id into v_customer_id from public.customers c
    where c.email_normalized = v_contact_email and c.auth_user_id is null
      and c.created_via = 'guest_checkout' and c.merged_into_id is null
    order by c.created_at limit 1;
    if v_customer_id is null then
      insert into public.customers (full_name, email, phone_e164, created_via)
      values (v_contact_name, v_contact_email, v_contact_phone, 'guest_checkout')
      returning id into v_customer_id;
    elsif exists (select 1 from public.customers c where c.id = v_customer_id and c.blocked_at is not null) then
      raise exception 'MAKOLA_FORBIDDEN: this customer cannot place orders' using errcode = 'P0001';
    end if;
  elsif v_contact_email is not null or v_contact_phone is not null then
    -- A new customer record at the POS needs customers.create at the location.
    if not v_location.id = any ((select private.my_locations('customers.create'))::uuid[]) then
      raise exception 'MAKOLA_FORBIDDEN: you cannot create customers here' using errcode = 'P0001';
    end if;
    insert into public.customers (full_name, email, phone_e164, created_via)
    values (v_contact_name, v_contact_email, v_contact_phone, 'pos')
    returning id into v_customer_id;
  end if;

  -- Add-on orders (ADR-034, ADR-080): made at the till, for an order of this location that the
  -- kitchen has not finished. The add-on belongs to the original's customer and links to the
  -- first order of the chain.
  if v_related is not null then
    if v_ctx ->> 'origin_app' is distinct from 'pos' then
      raise exception 'MAKOLA_INVALID_INPUT: items are added to an order at the till' using errcode = 'P0001';
    end if;
    select * into v_rel from public.orders o where o.id = v_related and o.location_id = v_location.id;
    if v_rel.id is null or v_rel.status = 'cancelled' then
      raise exception 'MAKOLA_INVALID_INPUT: that order is not open here' using errcode = 'P0001';
    end if;
    if not exists (select 1 from public.fulfillment_groups g
                   where g.order_id = v_rel.id and g.status in ('held', 'pending', 'accepted', 'preparing')) then
      raise exception 'MAKOLA_INVALID_INPUT: order % is ready or closed; start a new order', v_rel.display_number
        using errcode = 'P0001';
    end if;
    v_related := coalesce(v_rel.related_order_id, v_rel.id);
    if v_rel.customer_id is not null then
      v_customer_id := v_rel.customer_id;
    end if;
    v_contact_name := coalesce(v_rel.contact_name, v_contact_name);
    v_contact_email := coalesce(v_rel.contact_email, v_contact_email);
    v_contact_phone := coalesce(v_rel.contact_phone_e164, v_contact_phone);
  end if;

  -- Number (ADR-025, ADR-076): per location and local business date, in this
  -- deployment's range (cloud 5001–8999, site 1001–4999).
  v_business_date := (now() at time zone v_location.timezone)::date;
  v_number := private.next_daily_number(v_location.id, v_business_date);

  v_token := private.order_token(v_order_id, v_key);

  insert into public.orders (
    id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash, customer_id,
    channel, origin_app, assisted_by_staff_id, related_order_id, status, payment_status,
    contact_name, contact_email, contact_phone_e164,
    subtotal_cents, discount_cents, tax_cents, fee_cents, tip_cents, total_cents, customer_note, pay_online
  ) values (
    v_order_id,
    v_location.order_prefix || '-' || to_char(v_business_date, 'YYMMDD') || '-' || v_number,
    v_location.id, v_business_date, v_number, v_number::text, extensions.digest(v_token, 'sha256'), v_customer_id,
    v_channel, (v_ctx ->> 'origin_app')::public.origin_app, v_staff_id, v_related, 'placed', 'unpaid',
    v_contact_name, v_contact_email, v_contact_phone,
    (v_priced ->> 'subtotal_cents')::bigint, (v_priced ->> 'discount_cents')::bigint,
    (v_priced ->> 'tax_cents')::bigint, (v_priced ->> 'fee_cents')::bigint, (v_priced ->> 'tip_cents')::bigint,
    (v_priced ->> 'total_cents')::bigint, private.jtext(p, 'customer_note', 500), v_pay_card
  );

  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id)
  values (v_order_id, 'placed', 'placed', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id);

  -- The code or reward the order used (ADR-079); the points are spent now.
  if v_cart #>> '{saving,status}' = 'applied' then
    insert into public.order_savings (order_id, division_id, kind, promo_code_id, code, points, amount_cents)
    values (v_order_id, (v_cart #>> '{saving,division_id}')::uuid, v_cart #>> '{saving,kind}',
            (v_cart #>> '{saving,promo_code_id}')::uuid, v_cart #>> '{saving,code}',
            (v_cart #>> '{saving,points}')::integer, (v_cart #>> '{saving,amount_cents}')::bigint);
    if v_cart #>> '{saving,kind}' = 'reward' then
      insert into public.reward_ledger (customer_id, division_id, kind, points, order_id)
      values ((v_cart #>> '{saving,customer_id}')::uuid, (v_cart #>> '{saving,division_id}')::uuid, 'redeem',
              -(v_cart #>> '{saving,points}')::integer, v_order_id);
    end if;
  end if;

  -- Groups, items, modifiers (step 9) and hold or release (step 10)
  for v_group in select value from jsonb_array_elements(v_priced -> 'groups') loop
    v_hold := null;
    v_release := now();
    if v_group ->> 'method' = 'counter_handover' then
      v_status := 'completed';
    elsif (v_group ->> 'scheduled_for') is not null
          and (v_group ->> 'scheduled_for')::timestamptz
              > now() + make_interval(mins => (v_group ->> 'prep_minutes_max')::integer) then
      v_status := 'held';
      v_hold := 'scheduled';
      v_release := (v_group ->> 'scheduled_for')::timestamptz
                   - make_interval(mins => (v_group ->> 'prep_minutes_max')::integer);
    elsif (v_group ->> 'auto_accept')::boolean then
      v_status := 'accepted';
    else
      v_status := 'pending';
    end if;
    -- ADR-074: held until paid; release_at keeps the scheduled release, if any.
    if v_pay_card and v_status <> 'completed' then
      v_status := 'held';
      v_hold := 'awaiting_payment';
    end if;

    insert into public.fulfillment_groups (
      order_id, division_location_id, division_id, label, method, status, hold_reason, scheduled_for, release_at,
      delivery_address, subtotal_cents, discount_cents, tax_cents, fee_cents, tip_cents, total_cents,
      prep_estimate_minutes, released_at, accepted_at, completed_at
    ) values (
      v_order_id, (v_group ->> 'division_location_id')::uuid, (v_group ->> 'division_id')::uuid,
      v_number || '-' || (v_group ->> 'short_label'), (v_group ->> 'method')::public.fulfillment_method,
      v_status, v_hold, (v_group ->> 'scheduled_for')::timestamptz, v_release,
      nullif(v_group -> 'delivery_address', 'null'::jsonb),
      (v_group ->> 'subtotal_cents')::bigint, (v_group ->> 'discount_cents')::bigint,
      (v_group ->> 'tax_cents')::bigint, (v_group ->> 'fee_cents')::bigint, (v_group ->> 'tip_cents')::bigint,
      (v_group ->> 'total_cents')::bigint,
      case when v_status <> 'completed' then (v_group ->> 'prep_minutes_max')::integer end,
      case when v_status <> 'held' then now() end,
      case when v_status in ('accepted', 'completed') then now() end,
      case when v_status = 'completed' then now() end
    )
    returning id into v_group_id;
    v_group_ids := v_group_ids || v_group_id;

    insert into public.order_events (order_id, fulfillment_group_id, event_type, to_status, actor_kind, actor_id,
                                     device_id, note)
    values (v_order_id, v_group_id, 'group_created', v_status::text, v_actor.actor_kind, v_actor.actor_id,
            v_actor.device_id, case when v_hold is not null then 'held: ' || v_hold end);

    if v_cart -> 'cutoff_overrides' @> to_jsonb(v_group ->> 'division_location_id') then
      insert into public.order_events (order_id, fulfillment_group_id, event_type, actor_kind, actor_id, device_id,
                                       note)
      values (v_order_id, v_group_id, 'cutoff_overridden', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
              (select 'Approved by ' || sm.display_name
               from jsonb_array_elements(v_ctx -> 'approved_overrides') a
               join public.staff_members sm on sm.id = (a ->> 'approver')::uuid
               where a ->> 'division_location_id' = v_group ->> 'division_location_id'));
    end if;

    v_line_no := 0;
    for v_line in
      select value from jsonb_array_elements(v_priced -> 'lines')
      where (value ->> 'group_index')::integer = (v_group ->> 'index')::integer
      order by (value ->> 'index')::integer
    loop
      v_line_no := v_line_no + 1;
      insert into public.order_items (
        fulfillment_group_id, line_number, division_id, product_id, variant_id, offering_id, offering_price_id,
        product_name, variant_name, kitchen_name, sold_by, unit_of_measure, quantity, unit_price_cents,
        modifiers_unit_cents, line_subtotal_cents, line_discount_cents, order_discount_alloc_cents, taxable_cents,
        tax_category_code, tax_rate_bps, tax_cents, line_total_cents, requires_preparation, prep_station_id, notes,
        pricing_details
      ) values (
        v_group_id, v_line_no, (v_line ->> 'division_id')::uuid, (v_line ->> 'product_id')::uuid,
        (v_line ->> 'variant_id')::uuid, (v_line ->> 'offering_id')::uuid, (v_line ->> 'offering_price_id')::uuid,
        v_line ->> 'product_name', v_line ->> 'variant_name', v_line ->> 'kitchen_name',
        (v_line ->> 'sold_by')::public.sold_by, (v_line ->> 'unit_of_measure')::public.uom,
        (v_line ->> 'quantity')::numeric, (v_line ->> 'unit_price_cents')::bigint,
        (v_line ->> 'modifiers_unit_cents')::bigint, (v_line ->> 'line_subtotal_cents')::bigint,
        (v_line ->> 'line_discount_cents')::bigint, (v_line ->> 'order_discount_alloc_cents')::bigint,
        (v_line ->> 'taxable_cents')::bigint, v_line ->> 'tax_category_code', (v_line ->> 'tax_rate_bps')::integer,
        (v_line ->> 'tax_cents')::bigint, (v_line ->> 'line_total_cents')::bigint,
        (v_line ->> 'requires_preparation')::boolean, (v_line ->> 'prep_station_id')::uuid, v_line ->> 'notes',
        jsonb_strip_nulls(jsonb_build_object('compare_at_cents', v_line -> 'compare_at_cents',
                                             'offer', v_line -> 'offer')))
      returning id into v_item_id;

      for v_mod in select value from jsonb_array_elements(v_line -> 'modifiers') loop
        insert into public.order_item_modifiers (order_item_id, modifier_group_id, modifier_option_id, group_name,
                                                 option_name, kitchen_name, price_delta_cents)
        values (v_item_id, (v_mod ->> 'group_id')::uuid, (v_mod ->> 'option_id')::uuid, v_mod ->> 'group_name',
                v_mod ->> 'option_name', v_mod ->> 'kitchen_name', (v_mod ->> 'price_delta_cents')::bigint);
      end loop;
    end loop;
  end loop;

  -- Inventory (step 7): sale movements in a fixed order to avoid deadlocks.
  for v_mov in
    select i.id, i.variant_id, i.quantity, ol.inventory_location_id, o.inventory_mode
    from public.order_items i
    join public.fulfillment_groups g on g.id = i.fulfillment_group_id
    join public.division_offerings o on o.id = i.offering_id
    join public.offering_locations ol on ol.offering_id = o.id and ol.division_location_id = g.division_location_id
    where g.order_id = v_order_id and o.inventory_mode <> 'untracked'
    order by ol.inventory_location_id, i.variant_id, i.id
  loop
    perform private.apply_movement(v_mov.inventory_location_id, v_mov.variant_id, -v_mov.quantity, 'sale',
                                   v_mov.inventory_mode = 'tracked_allow_negative', v_mov.id);
  end loop;

  -- Payment (step 11): Pay now (ADR-074) or pay at pickup.
  if v_pay_card then
    insert into public.payments (order_id, method, status, amount_cents, provider, expires_at)
    values (v_order_id, 'card_online', 'pending', (v_priced ->> 'total_cents')::bigint, 'stripe',
            now() + make_interval(mins => v_pay_minutes))
    returning id into v_payment_id;
    insert into private.card_payment_checks (payment_id, next_check_at)
    values (v_payment_id, now() + make_interval(mins => v_pay_minutes));
  elsif v_online and (v_priced ->> 'total_cents')::bigint > 0 then
    insert into public.payments (order_id, method, status, amount_cents)
    values (v_order_id, 'pay_at_pickup', 'pending', (v_priced ->> 'total_cents')::bigint);
  end if;
  perform private.refresh_payment_status(v_order_id);
  perform private.refresh_order_status(v_order_id);

  insert into private.order_requests (actor_key, idempotency_key, payload_hash, order_id)
  values (v_ctx ->> 'actor_key', v_key, v_hash, v_order_id);

  -- Side effects in the same transaction (step 12). A Pay now order has none until it
  -- is paid (private.release_paid_order, ADR-074).
  if v_contact_email is not null and not v_pay_card then
    insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id)
    values ('order_confirmation', v_contact_email, jsonb_build_object('order_id', v_order_id),
            'order_confirmation:' || v_order_id, v_order_id);
  end if;
  if not v_pay_card then
    perform private.route_print_jobs('on_submit', v_order_id);
  end if;
  for v_group_id in select unnest(v_group_ids) loop
    exit when v_pay_card;
    if exists (select 1 from public.fulfillment_groups where id = v_group_id and status = 'accepted') then
      perform private.route_print_jobs('on_accept', v_order_id, v_group_id);
    end if;
    perform private.signal_group(v_group_id);
  end loop;

  return private.order_result(v_order_id, case when v_guest then v_token end);
end;
$_$;


ALTER FUNCTION "api"."place_order"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pos_catalogue"("p_location_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_outlets uuid[];
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  select coalesce(array_agg(dl.id), '{}') into v_outlets
  from public.division_locations dl
  where dl.id = any (private.my_outlets('pos.order.create')) and dl.location_id = p_location_id
    and dl.is_active and dl.pos_enabled;

  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(item order by (item ->> 'division_code'), (item ->> 'is_featured')::boolean desc,
                                     (item ->> 'sort_order')::integer, item ->> 'name')
      from (
        select jsonb_build_object(
          'offering_id', s.offering_id,
          'division_location_id', s.division_location_id,
          'division_id', s.division_id,
          'division_code', s.division_code,
          'product_id', s.product_id,
          'name', min(s.name),
          'image_path', min(s.image_path),
          'category_ids', to_jsonb(min(s.category_ids)),
          'is_featured', bool_or(s.is_featured),
          'sort_order', min(s.sort_order),
          'variants', jsonb_agg(jsonb_build_object(
            'variant_id', s.variant_id,
            'name', s.variant_name,
            'is_default', s.is_default_variant,
            'sold_by', s.sold_by,
            'unit', s.unit_of_measure,
            'price_cents', s.price_cents,
            'compare_at_cents', s.compare_at_cents,
            'offer_label', s.offer_label,
            'offer_unit_discount_cents', s.offer_unit_discount_cents,
            'is_available', s.is_available,
            'barcode', v.barcode,
            'stock', (select lv.on_hand - lv.reserved
                      from public.offering_locations ol
                      join public.division_offerings o on o.id = ol.offering_id and o.inventory_mode = 'tracked'
                      join public.inventory_levels lv on lv.inventory_location_id = ol.inventory_location_id
                                                     and lv.variant_id = s.variant_id
                      where ol.offering_id = s.offering_id and ol.division_location_id = s.division_location_id))
            order by s.variant_sort_order),
          'modifier_groups', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', mg.id, 'name', mg.name,
              'min_select', coalesce(omg.min_override, mg.min_select),
              'max_select', coalesce(omg.max_override, mg.max_select),
              'options', coalesce((
                select jsonb_agg(jsonb_build_object('id', mo.id, 'name', mo.name,
                                                    'price_delta_cents', mo.price_delta_cents,
                                                    'is_default', mo.is_default)
                                 order by mo.sort_order)
                from public.modifier_options mo
                where mo.group_id = mg.id and mo.archived_at is null and mo.is_available), '[]'::jsonb))
              order by omg.sort_order)
            from public.offering_modifier_groups omg
            join public.modifier_groups mg on mg.id = omg.group_id and mg.archived_at is null
            where omg.offering_id = s.offering_id), '[]'::jsonb)) as item
        from public.sellable_items s
        join public.product_variants v on v.id = s.variant_id
        where s.division_location_id = any (v_outlets) and s.available_pos
        group by s.offering_id, s.division_location_id, s.division_id, s.division_code, s.product_id
      ) x), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'division_code', d.code, 'name', c.name, 'icon', c.icon)
                       order by d.code, c.sort_order, c.name)
      from public.categories c
      join public.divisions d on d.id = c.division_id
      join public.division_locations dl on dl.division_id = d.id and dl.id = any (v_outlets)
      where c.is_visible and c.archived_at is null and c.parent_id is null), '[]'::jsonb));
end;
$$;


ALTER FUNCTION "api"."pos_catalogue"("p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pos_find_customers"("p_location_id" "uuid", "p_query" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_query text := btrim(coalesce(p_query, ''));
  v_digits text := regexp_replace(v_query, '[^0-9]', '', 'g');
begin
  if private.my_staff_id() is null
     or not coalesce(p_location_id = any (private.my_locations('customers.view')), false) then
    raise exception 'MAKOLA_FORBIDDEN: looking up customers needs customers.view here' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  if char_length(v_query) < 2 or char_length(v_query) > 80 then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.full_name, 'phone', c.phone_e164, 'email', c.email,
                                        'blocked', c.blocked_at is not null)
                     order by c.full_name)
    from (
      select c.* from public.customers c
      where c.merged_into_id is null
        and ((char_length(v_digits) >= 4 and v_digits = regexp_replace(v_query, '[\s()+.-]', '', 'g')
              and c.phone_e164 like '%' || v_digits || '%')
             or c.full_name ilike '%' || replace(replace(v_query, '%', ''), '_', '') || '%')
      order by c.full_name
      limit 8
    ) c), '[]'::jsonb);
end;
$$;


ALTER FUNCTION "api"."pos_find_customers"("p_location_id" "uuid", "p_query" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pos_lock"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  update private.staff_sessions set pos_active_at = '-infinity'
  where session_id = (private.my_pos_session()).session_id;
end;
$$;


ALTER FUNCTION "api"."pos_lock"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pos_order"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id;
  if private.my_staff_id() is null or v_order.id is null or not private.can_see_pos_order(v_order) then
    raise exception 'MAKOLA_FORBIDDEN: no such order' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  return private.pos_order_json(p_order_id);
end;
$$;


ALTER FUNCTION "api"."pos_order"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pos_orders"("p" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_staff uuid := private.my_staff_id();
  v_location uuid := private.juuid(p, 'location_id');
  v_all boolean := coalesce(private.jtext(p, 'scope', 10) = 'all', false);
  v_unpaid boolean := coalesce(private.jbool(p, 'unpaid'), false);
  v_q text := nullif(btrim(coalesce(private.jtext(p, 'q', 80), '')), '');
  v_today date;
begin
  if v_staff is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  perform private.assert_keys(p, array['location_id', 'scope', 'unpaid', 'q'], 'a POS order query');
  if v_location is null or not v_location = any (
       select dl.location_id from public.division_locations dl where dl.id = any (private.my_outlets('pos.access'))) then
    raise exception 'MAKOLA_FORBIDDEN: no POS access at this location' using errcode = 'P0001';
  end if;
  if v_all and not v_location = any (private.my_locations('orders.view.all')) then
    raise exception 'MAKOLA_FORBIDDEN: only supervisors see every POS order' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  select (now() at time zone l.timezone)::date into v_today from public.locations l where l.id = v_location;

  return coalesce((
    select jsonb_agg(private.pos_order_json(o.id) order by o.placed_at desc)
    from (
      select o.id, o.placed_at from public.orders o
      where o.location_id = v_location and o.business_date = v_today and o.channel in ('pos', 'phone')
        and (v_all or o.assisted_by_staff_id = v_staff)
        and (not v_unpaid or (o.status <> 'cancelled' and o.payment_status in ('unpaid', 'pending', 'partially_paid')))
        and (v_q is null or o.display_number = v_q or o.order_ref ilike '%' || v_q || '%'
             or o.contact_name ilike '%' || v_q || '%'
             or (char_length(regexp_replace(v_q, '[^0-9]', '', 'g')) >= 4
                 and o.contact_phone_e164 like '%' || regexp_replace(v_q, '[^0-9]', '', 'g') || '%'))
      order by o.placed_at desc
      limit 200
    ) o), '[]'::jsonb);
end;
$$;


ALTER FUNCTION "api"."pos_orders"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pos_register"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_staff uuid := private.my_staff_id();
  v_outlets uuid[] := private.my_outlets('pos.order.create');
  v_token text := private.request_device_token();
  v_hash bytea;
  v_device public.devices;
  v_state text := 'none';
  v_location uuid;
  v_session private.staff_sessions := private.my_pos_session();
begin
  if v_staff is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;

  if v_token is not null then
    v_hash := extensions.digest(v_token, 'sha256');
    select * into v_device from public.devices
    where kind = 'pos_terminal'
      and (token_hash = v_hash
           or (token_hash_previous = v_hash and previous_valid_until > now() and status = 'active'));
    v_state := case when v_device.id is null then 'unknown'
                    when v_device.status = 'revoked' then 'revoked'
                    when v_device.status = 'active' then 'active'
                    else 'unknown' end;
    if v_state = 'active' and (v_device.last_seen_at is null or v_device.last_seen_at < now() - interval '30 seconds') then
      update public.devices set last_seen_at = now() where id = v_device.id;
    end if;
  end if;

  v_location := case when v_state = 'active' then v_device.location_id end;
  if v_location is null then
    select dl.location_id into v_location from public.division_locations dl
    where dl.id = any (v_outlets) order by dl.location_id limit 1;
  end if;

  return jsonb_build_object(
    'server_now', now(),
    'idle_minutes', private.pos_idle_minutes(),
    'locked', coalesce(v_session.pos_active_at < now() - make_interval(mins => private.pos_idle_minutes()), false),
    'staff', (select jsonb_build_object('id', s.id, 'name', s.display_name, 'username', s.username)
              from public.staff_members s where s.id = v_staff),
    'location', (select jsonb_build_object('id', l.id, 'name', l.name, 'timezone', l.timezone,
                                           'terminal_required', l.require_registered_pos_terminal)
                 from public.locations l where l.id = v_location),
    'terminal_state', v_state,
    'terminal', case when v_state = 'active'
                     then jsonb_build_object('id', v_device.id, 'name', v_device.name) end,
    'can_find_customers', coalesce(v_location = any (private.my_locations('customers.view')), false),
    'can_create_customers', coalesce(v_location = any (private.my_locations('customers.create')), false),
    'can_view_all', coalesce(v_location = any (private.my_locations('orders.view.all')), false),
    'outlets', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', dl.id,
        'division_id', d.id,
        'division_code', d.code,
        'division_name', d.name,
        'short_label', d.short_label,
        'methods', to_jsonb(dl.allowed_pos_methods),
        'prep_minutes_min', dl.prep_minutes_min,
        'prep_minutes_max', dl.prep_minutes_max,
        'open', private.outlet_is_open(dl.id, now())
                and private.outlet_is_open(dl.id, now() + make_interval(mins => dl.last_order_cutoff_minutes)),
        'can_override_cutoff', private.has_permission('pos.order.override_cutoff', dl.id),
        'can_record_payment', private.has_permission('pos.payment.record', dl.id),
        'can_void', private.has_permission('pos.order.void_unpaid', dl.id),
        -- Pickup times for the next 14 days, from the longest prep time, every 15 minutes.
        'slots', (select coalesce(jsonb_agg(to_jsonb(t) order by t), '[]'::jsonb)
                  from generate_series(
                         to_timestamp(ceil(extract(epoch from now() + make_interval(mins => dl.prep_minutes_max)) / 900)
                                      * 900),
                         now() + interval '14 days', interval '15 minutes') t
                  where 'pickup'::public.fulfillment_method = any (dl.allowed_pos_methods) and private.outlet_is_open(dl.id, t)))
        order by d.code)
      from public.division_locations dl
      join public.divisions d on d.id = dl.division_id and d.is_active
      where dl.id = any (v_outlets) and dl.location_id = v_location and dl.is_active and dl.pos_enabled), '[]'::jsonb));
end;
$$;


ALTER FUNCTION "api"."pos_register"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pos_touch"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v private.staff_sessions := private.my_pos_session();
begin
  if v.session_id is null then
    raise exception 'MAKOLA_FORBIDDEN: POS sessions only' using errcode = 'P0001';
  end if;
  perform private.require_pos_unlocked();
  update private.staff_sessions set pos_active_at = now() where session_id = v.session_id;
end;
$$;


ALTER FUNCTION "api"."pos_touch"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pos_unlock"("p_session_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  update private.staff_sessions set pos_active_at = now() where session_id = p_session_id and app = 'pos';
  if not found then
    raise exception 'MAKOLA_FORBIDDEN: not a POS session' using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "api"."pos_unlock"("p_session_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."pos_void_unpaid"("p_order_id" "uuid", "p_reason" "text", "p_approval_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order public.orders;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_group public.fulfillment_groups;
  v_actor record;
  v_mov record;
  v_missing uuid[];
  v_approval_outlet uuid;
  v_approver uuid;
  v_approver_name text;
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or v_order.channel not in ('pos', 'phone') then
    raise exception 'MAKOLA_FORBIDDEN: only POS and phone orders are voided here' using errcode = 'P0001';
  end if;
  -- The outlets where the cashier cannot void alone: a manager approves those (ADR-062).
  select array_agg(distinct g.division_location_id) into v_missing
  from public.fulfillment_groups g
  where g.order_id = p_order_id and not private.has_permission('pos.order.void_unpaid', g.division_location_id);
  perform private.pos_terminal(v_order.location_id);
  perform private.require_pos_unlocked();
  if v_reason is null or char_length(v_reason) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason of up to 300 characters' using errcode = 'P0001';
  end if;
  if v_order.status = 'cancelled' or v_order.payment_status = 'voided' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: the order is already cancelled' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.payments where order_id = p_order_id and status = 'succeeded') then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: the order has a payment; it cannot be voided'
      using errcode = 'P0001';
  end if;

  if v_missing is not null then
    if p_approval_id is null then
      raise exception 'MAKOLA_APPROVAL_REQUIRED: voiding this order needs a manager''s approval' using errcode = 'P0001';
    end if;
    select a.division_location_id into v_approval_outlet from public.approvals a
    where a.id = p_approval_id
      and a.division_location_id in (select division_location_id from public.fulfillment_groups where order_id = p_order_id);
    v_approver := private.consume_approval(p_approval_id, 'pos.order.void_unpaid', 'order', p_order_id,
                                           coalesce(v_approval_outlet, '00000000-0000-0000-0000-000000000000'::uuid));
    if exists (select 1 from unnest(v_missing) m(dl)
               where not exists (select 1 from private.staff_member_grants(v_approver) g
                                 where g.permission_key = 'pos.order.void_unpaid' and g.division_location_id = m.dl)) then
      raise exception 'MAKOLA_FORBIDDEN: the approver cannot void every part of this order' using errcode = 'P0001';
    end if;
    select display_name into v_approver_name from public.staff_members where id = v_approver;
  end if;

  select * into v_actor from private.event_actor();
  for v_group in
    select * from public.fulfillment_groups
    where order_id = p_order_id and status not in ('cancelled', 'completed') order by label for update
  loop
    update public.fulfillment_groups set
      status = 'cancelled', hold_reason = null, version = version + 1,
      cancelled_at = now(), cancel_reason = 'Voided: ' || v_reason
    where id = v_group.id;
    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                     actor_id, device_id, note)
    values (p_order_id, v_group.id, 'status_changed', v_group.status::text, 'cancelled', v_actor.actor_kind,
            v_actor.actor_id, v_actor.device_id, 'Voided: ' || v_reason);
    for v_mov in
      select m.inventory_location_id, m.variant_id, m.quantity, m.order_item_id
      from public.inventory_movements m
      join public.order_items i on i.id = m.order_item_id
      where i.fulfillment_group_id = v_group.id and m.reason = 'sale'
      order by m.inventory_location_id, m.variant_id, m.order_item_id
    loop
      perform private.apply_movement(v_mov.inventory_location_id, v_mov.variant_id, -v_mov.quantity, 'return',
                                     true, v_mov.order_item_id, 'voided');
    end loop;
    perform private.route_print_jobs('on_cancel', p_order_id, v_group.id);
  end loop;

  update public.payments set status = 'cancelled', updated_at = now()
  where order_id = p_order_id and status = 'pending';
  update public.orders set payment_status = 'voided' where id = p_order_id;
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id, note)
  values (p_order_id, 'voided', 'voided', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          v_reason || coalesce(' (approved by ' || v_approver_name || ')', ''));
  perform private.refresh_order_status(p_order_id);
  perform private.audit('order.voided', 'order', p_order_id, jsonb_build_object('payment_status', v_order.payment_status),
                        jsonb_build_object('payment_status', 'voided', 'reason', v_reason, 'approved_by', v_approver),
                        null, v_order.location_id);
  for v_group in select * from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group.id);
  end loop;
  return private.pos_order_json(p_order_id);
end;
$$;


ALTER FUNCTION "api"."pos_void_unpaid"("p_order_id" "uuid", "p_reason" "text", "p_approval_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."promotions"("p_division_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform private.require_promotions(p_division_id, 'promotions.view');
  return jsonb_build_object(
    'division', (select jsonb_build_object('id', d.id, 'code', d.code, 'name', d.name)
                 from public.divisions d where d.id = p_division_id),
    'can_manage', private.promotions_allowed(p_division_id, 'promotions.manage'),
    'offers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'label', o.label, 'kind', o.kind, 'value', o.value, 'applies_to', o.applies_to,
        'starts_at', o.starts_at, 'ends_at', o.ends_at, 'is_active', o.is_active,
        'state', private.promotion_state(o.is_active, o.starts_at, o.ends_at),
        'category_ids', coalesce((select jsonb_agg(t.category_id order by t.id) from public.offer_targets t
                                  where t.offer_id = o.id and t.category_id is not null), '[]'::jsonb),
        'offering_ids', coalesce((select jsonb_agg(t.offering_id order by t.id) from public.offer_targets t
                                  where t.offer_id = o.id and t.offering_id is not null), '[]'::jsonb),
        'updated_at', o.updated_at) order by o.created_at desc)
      from public.offers o where o.division_id = p_division_id and o.archived_at is null), '[]'::jsonb),
    'codes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'code', c.code::text, 'kind', c.kind, 'value', c.value, 'min_order_cents', c.min_order_cents,
        'max_uses', c.max_uses, 'uses_per_customer', c.uses_per_customer,
        'starts_at', c.starts_at, 'ends_at', c.ends_at, 'is_active', c.is_active,
        'state', case when c.max_uses is not null and u.live >= c.max_uses and c.is_active then 'used_up'
                      else private.promotion_state(c.is_active, c.starts_at, c.ends_at) end,
        'uses', u.live, 'locked', u.ever > 0, 'updated_at', c.updated_at) order by c.created_at desc)
      from public.promo_codes c
      cross join lateral (
        select count(*) filter (where o.status <> 'cancelled') as live, count(*) as ever
        from public.order_savings s join public.orders o on o.id = s.order_id
        where s.promo_code_id = c.id) u
      where c.division_id = p_division_id and c.archived_at is null), '[]'::jsonb),
    'banners', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'title', b.title, 'body', b.body, 'image_path', b.image_path,
        'button_label', b.button_label, 'link_kind', b.link_kind,
        'link_offering_id', b.link_offering_id, 'link_category_id', b.link_category_id,
        'starts_at', b.starts_at, 'ends_at', b.ends_at, 'is_active', b.is_active,
        'state', private.promotion_state(b.is_active, b.starts_at, b.ends_at),
        'updated_at', b.updated_at) order by b.sort_order, b.created_at)
      from public.promo_banners b where b.division_id = p_division_id and b.archived_at is null), '[]'::jsonb),
    'program', (select jsonb_build_object(
        'is_active', rp.is_active, 'points_per_dollar', rp.points_per_dollar, 'reward_points', rp.reward_points,
        'reward_value_cents', rp.reward_value_cents, 'updated_at', rp.updated_at,
        'members', (select count(distinct l.customer_id) from public.reward_ledger l
                    where l.division_id = p_division_id),
        'points_out', (select coalesce(sum(l.points), 0) from public.reward_ledger l
                       where l.division_id = p_division_id))
      from public.reward_programs rp where rp.division_id = p_division_id),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort_order, c.name)
      from public.categories c
      where c.division_id = p_division_id and c.archived_at is null), '[]'::jsonb),
    'dishes', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'name', coalesce(o.display_name, p.name))
                       order by coalesce(o.display_name, p.name))
      from public.division_offerings o join public.products p on p.id = o.product_id
      where o.division_id = p_division_id and o.archived_at is null and o.status <> 'archived'), '[]'::jsonb));
end;
$$;


ALTER FUNCTION "api"."promotions"("p_division_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."quote_cart"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_options jsonb := private.order_options(p);
  v_ctx jsonb := private.order_context(p);
  v_cart jsonb;
  v_priced jsonb;
begin
  -- Approvals are checked, not used: the order uses them (ADR-062).
  v_ctx := v_ctx || jsonb_build_object('approved_overrides',
                                      private.cutoff_approvals(p, private.juuid(p, 'idempotency_key'), false));
  v_cart := private.apply_savings(private.resolve_cart(p, v_ctx), v_ctx, p, false);
  v_priced := private.price_cart(v_cart, coalesce((v_cart #>> '{saving,amount_cents}')::bigint, 0),
                                 (v_options ->> 'tip_bps')::integer);
  return jsonb_build_object(
    'currency', 'USD',
    'location_id', v_ctx -> 'location_id',
    'subtotal_cents', v_priced -> 'subtotal_cents',
    'discount_cents', v_priced -> 'discount_cents',
    'tax_cents', v_priced -> 'tax_cents',
    'fee_cents', v_priced -> 'fee_cents',
    'tip_cents', v_priced -> 'tip_cents',
    'total_cents', v_priced -> 'total_cents',
    'savings', private.savings_summary(v_cart, v_priced),
    'groups', (select jsonb_agg(jsonb_build_object(
        'division_id', g -> 'division_id', 'method', g -> 'method', 'scheduled_for', g -> 'scheduled_for',
        'subtotal_cents', g -> 'subtotal_cents', 'discount_cents', g -> 'discount_cents', 'tax_cents', g -> 'tax_cents',
        'fee_cents', g -> 'fee_cents', 'tip_cents', g -> 'tip_cents', 'total_cents', g -> 'total_cents'))
      from jsonb_array_elements(v_priced -> 'groups') g),
    'lines', (select jsonb_agg(jsonb_build_object(
        'offering_id', l -> 'offering_id', 'variant_id', l -> 'variant_id', 'name', l -> 'product_name',
        'variant_name', l -> 'variant_name', 'quantity', l -> 'quantity', 'unit_price_cents', l -> 'unit_price_cents',
        'compare_at_cents', l -> 'compare_at_cents', 'modifiers_unit_cents', l -> 'modifiers_unit_cents',
        'line_subtotal_cents', l -> 'line_subtotal_cents', 'line_discount_cents', l -> 'line_discount_cents',
        'offer_label', l #> '{offer,label}', 'tax_cents', l -> 'tax_cents',
        'line_total_cents', l -> 'line_total_cents') order by (l ->> 'index')::integer)
      from jsonb_array_elements(v_priced -> 'lines') l)
  );
end;
$$;


ALTER FUNCTION "api"."quote_cart"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."receive_stock"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_item record;
  v_qty numeric;
  v_cost bigint := private.jint(p, 'unit_cost_cents');
  v_note text := nullif(btrim(private.jtext(p, 'note', 500)), '');
  v_before public.inventory_levels;
  v_after numeric;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'quantity', 'unit_cost_cents', 'note'],
                              'stock received');
  select * into v_item from private.stock_item(v_outlet, v_variant, 'inventory.receive');
  v_qty := private.stock_quantity(p, 'quantity', 'the quantity received');
  if v_qty <= 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the quantity received is more than 0' using errcode = 'P0001';
  end if;
  if v_cost is not null and (v_cost < 0 or v_cost > 10000000) then
    raise exception 'MAKOLA_INVALID_INPUT: the unit cost is between $0 and $100,000' using errcode = 'P0001';
  end if;
  v_before := private.lock_level(v_item.inventory_location_id, v_variant);
  perform private.apply_movement(v_item.inventory_location_id, v_variant, v_qty, 'receipt', true, null, v_note, v_cost);
  v_after := v_before.on_hand + v_qty;
  perform private.audit('inventory.received', 'inventory_level', v_variant,
                        jsonb_build_object('on_hand', v_before.on_hand),
                        jsonb_build_object('item', v_item.name, 'received', v_qty, 'on_hand', v_after,
                                           'unit_cost_cents', v_cost, 'note', v_note),
                        v_item.division_id, v_item.location_id);
  return jsonb_build_object('on_hand', v_after);
end;
$_$;


ALTER FUNCTION "api"."receive_stock"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."record_counter_payment"("p_order_id" "uuid", "p_method" "public"."payment_method", "p_amount_cents" bigint, "p_received_cents" bigint DEFAULT NULL::bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order public.orders;
  v_outlets uuid[];
  v_outstanding bigint;
  v_payment_id uuid;
  v_staff_id uuid := private.my_staff_id();
  v_status public.order_payment_status;
  v_actor record;
  v_group uuid;
begin
  if v_staff_id is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  if p_method not in ('cash', 'card_present') then
    raise exception 'MAKOLA_INVALID_INPUT: counter payments are cash or card_present' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
  if v_order.id is null or not coalesce(
       v_outlets <@ private.my_outlets('orders.fulfill') or v_outlets <@ private.my_outlets('pos.payment.record'), false)
  then
    raise exception 'MAKOLA_FORBIDDEN: you cannot take payment for this order' using errcode = 'P0001';
  end if;
  -- Counter staff take payment on a registered terminal; fulfilment staff may also
  -- take it in Admin (M2.5). A terminal in the request is recorded either way.
  perform private.pos_terminal(v_order.location_id, not v_outlets <@ private.my_outlets('orders.fulfill'));
  perform private.require_pos_unlocked();
  if v_order.status = 'cancelled' or v_order.payment_status = 'voided' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: the order is cancelled' using errcode = 'P0001';
  end if;
  if v_order.pay_online and v_order.paid_online_at is null then  -- ADR-074
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order is waiting for its online payment' using errcode = 'P0001';
  end if;

  -- What is owed now: cancelled parts and items taken out are not paid for (ADR-090).
  v_outstanding := private.order_due_cents(p_order_id);
  if v_outstanding <= 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the order is already paid' using errcode = 'P0001';
  end if;
  if p_amount_cents is distinct from v_outstanding then
    raise exception 'MAKOLA_INVALID_INPUT: the payment must be the full % cents', v_outstanding using errcode = 'P0001';
  end if;
  if p_method = 'cash' and (p_received_cents is null or p_received_cents < p_amount_cents) then
    raise exception 'MAKOLA_INVALID_INPUT: cash received must cover the amount' using errcode = 'P0001';
  end if;
  if p_method <> 'cash' and p_received_cents is not null then
    raise exception 'MAKOLA_INVALID_INPUT: only cash has an amount received' using errcode = 'P0001';
  end if;

  insert into public.payments (order_id, method, status, amount_cents, collected_by_staff_id, received_cents,
                               change_cents, succeeded_at)
  values (p_order_id, p_method, 'succeeded', p_amount_cents, v_staff_id, p_received_cents,
          p_received_cents - p_amount_cents, now())
  returning id into v_payment_id;
  update public.payments set status = 'cancelled'
  where order_id = p_order_id and method = 'pay_at_pickup' and status = 'pending';

  v_status := private.refresh_payment_status(p_order_id);
  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, event_type, to_status, actor_kind, actor_id, device_id, note)
  values (p_order_id, 'payment_recorded', v_status::text, v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          p_method::text);
  perform private.audit('payment.record', 'payment', v_payment_id, null,
                        jsonb_build_object('order_id', p_order_id, 'method', p_method, 'amount_cents', p_amount_cents),
                        null, v_order.location_id);
  perform private.route_print_jobs('on_payment', p_order_id);
  for v_group in select id from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group);
  end loop;

  return jsonb_build_object('payment_id', v_payment_id, 'payment_status', v_status,
                            'change_cents', p_received_cents - p_amount_cents);
end;
$$;


ALTER FUNCTION "api"."record_counter_payment"("p_order_id" "uuid", "p_method" "public"."payment_method", "p_amount_cents" bigint, "p_received_cents" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."record_refund_attempt"("p_refund_id" "uuid", "p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.refunds;
  v_attempts integer;
  v_status public.refund_status;
begin
  select * into v from public.refunds where id = p_refund_id for update;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no refund %', p_refund_id using errcode = 'P0001';
  end if;
  update private.refund_attempts set attempts = attempts + 1, updated_at = now()
  where refund_id = v.id returning attempts into v_attempts;

  if private.jbool(p, 'ok') then
    if private.jint(p, 'amount') is distinct from v.amount_cents then
      raise exception 'MAKOLA_INVALID_INPUT: Stripe refunded a different amount' using errcode = 'P0001';
    end if;
    v_status := private.refund_status_from_provider(private.jtext(p, 'status', 40));
    if v.status in ('succeeded', 'failed', 'canceled') and v_status = 'sent' then
      v_status := v.status;
    end if;
    update public.refunds set
      status = v_status,
      provider_reference = coalesce(provider_reference, private.jtext(p, 'provider_reference', 255)),
      failure_message = case when v_status in ('failed', 'canceled')
                             then coalesce(private.jtext(p, 'failure', 300), 'Refused by Stripe') end,
      sent_at = coalesce(sent_at, now()),
      settled_at = case when v_status = 'succeeded' then coalesce(settled_at, now()) end
    where id = v.id returning * into v;
    update private.refund_attempts set last_error = null,
      next_attempt_at = case when v_status = 'sent' then now() + interval '1 hour' else 'infinity' end
    where refund_id = v.id;
  else
    -- Retried with the same idempotency key, backing off to six hours. A refusal
    -- Stripe calls final stops the retries and shows the refund to staff.
    update private.refund_attempts set
      last_error = coalesce(private.jtext(p, 'error', 300), 'Stripe could not be reached'),
      next_attempt_at = case when private.jbool(p, 'final') then 'infinity'
                             else now() + least(interval '6 hours', make_interval(mins => power(2, least(v_attempts, 9))::integer)) end
    where refund_id = v.id;
    if private.jbool(p, 'final') then
      update public.refunds set status = 'failed',
        failure_message = coalesce(private.jtext(p, 'error', 300), 'Refused by Stripe')
      where id = v.id returning * into v;
    end if;
  end if;
  perform private.refresh_payment_status(v.order_id);
  perform private.signal_order(v.order_id);
  return jsonb_build_object('refund_id', v.id, 'status', v.status, 'attempts', v_attempts);
end;
$$;


ALTER FUNCTION "api"."record_refund_attempt"("p_refund_id" "uuid", "p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."record_session_mfa"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_family uuid := private.my_session_family();
begin
  if v_family is null or coalesce((select auth.jwt()) ->> 'aal', '') <> 'aal2' then
    raise exception 'MAKOLA_MFA_REQUIRED: verify the authenticator code first' using errcode = 'P0001';
  end if;
  update private.staff_session_families set mfa_verified_at = now()
  where id = v_family and mfa_verified_at is null;
end;
$$;


ALTER FUNCTION "api"."record_session_mfa"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."redeem_workspace_handoff"("p_secret" "text", "p_target_app" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_handoff private.workspace_handoffs;
  v_staff public.staff_members;
  v_family private.staff_session_families;
  v_email text;
begin
  if p_secret is null or p_secret !~ '^[0-9a-f]{64}$' then
    raise exception 'MAKOLA_HANDOFF_INVALID: malformed secret' using errcode = 'P0001';
  end if;

  update private.workspace_handoffs h
  set used_at = now()
  where h.secret_hash = extensions.digest(p_secret, 'sha256')
    and h.used_at is null
    and h.expires_at > now()
  returning * into v_handoff;

  if v_handoff.id is null or v_handoff.target_app is distinct from p_target_app then
    raise exception 'MAKOLA_HANDOFF_INVALID: unknown, used, expired or for another application'
      using errcode = 'P0001';
  end if;

  select * into v_family from private.staff_session_families f
  where f.id = v_handoff.family_id and f.ended_at is null and f.started_at > now() - interval '12 hours';
  select * into v_staff from public.staff_members sm
  where sm.id = v_family.staff_member_id and sm.status = 'active';
  if v_family.id is null or v_staff.id is null or not exists (
    select 1 from private.staff_workspace_instances(v_staff.id, v_family.mfa_verified_at is not null) i
    join public.workspaces w on w.key = i.workspace_key and w.availability = 'live'
    where i.workspace_key = v_handoff.workspace_key
      and i.division_id is not distinct from v_handoff.division_id
      and i.location_id is not distinct from v_handoff.location_id
  ) then
    raise exception 'MAKOLA_HANDOFF_INVALID: session ended or workspace no longer authorized'
      using errcode = 'P0001';
  end if;

  select u.email into v_email from auth.users u where u.id = v_staff.auth_user_id;

  return jsonb_build_object(
    'family_id', v_family.id,
    'staff_member_id', v_staff.id,
    'auth_user_id', v_staff.auth_user_id,
    'login_email', v_email,
    'workspace_key', v_handoff.workspace_key,
    'division_id', v_handoff.division_id,
    'division_code', (select d.code from public.divisions d where d.id = v_handoff.division_id),
    'location_id', v_handoff.location_id
  );
end;
$_$;


ALTER FUNCTION "api"."redeem_workspace_handoff"("p_secret" "text", "p_target_app" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."reissue_pairing_code"("p_device_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  if v.status = 'revoked' then
    raise exception 'MAKOLA_INVALID_INPUT: a revoked device cannot be paired again; add a new one' using errcode = 'P0001';
  end if;
  if v.status = 'active' then
    perform realtime.send(jsonb_build_object('kind', 'device_changed'), 'signal', 'sig:' || v.signal_topic, false);
  end if;
  update public.devices
  set status = 'pending_pairing', token_hash = null, token_hash_previous = null, previous_valid_until = null,
      signal_topic = private.random_topic(), rotate_requested_at = null
  where id = v.id;
  perform private.audit('device.pairing_code_issued', 'device', v.id, jsonb_build_object('status', v.status),
                        jsonb_build_object('status', 'pending_pairing'), null, v.location_id);
  return private.issue_pairing_code(v.id);
end;
$$;


ALTER FUNCTION "api"."reissue_pairing_code"("p_device_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."release_group_now"("p_group_id" "uuid", "p_expected_version" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_dl public.division_locations;
  v_to public.fulfillment_status;
  v_actor record;
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_group from public.fulfillment_groups where id = p_group_id for update;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if not private.has_permission('orders.fulfill', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot start orders here' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_group.version then
    raise exception 'MAKOLA_STALE: group % is % at version %', v_group.label, v_group.status, v_group.version
      using errcode = 'P0001',
            detail = jsonb_build_object('status', v_group.status, 'version', v_group.version)::text;
  end if;
  if v_group.status <> 'held' or v_group.hold_reason is distinct from 'scheduled' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: % is not scheduled', v_group.label using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = v_group.order_id;
  select * into v_dl from public.division_locations where id = v_group.division_location_id;
  v_to := case when (v_order.channel = 'online' and v_dl.auto_accept_online)
                    or (v_order.channel <> 'online' and v_dl.auto_accept_pos)
               then 'accepted' else 'pending' end::public.fulfillment_status;

  update public.fulfillment_groups set
    status = v_to, hold_reason = null, released_at = now(), release_at = now(), version = version + 1,
    accepted_at = case when v_to = 'accepted' then now() end
  where id = v_group.id
  returning * into v_group;

  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                   actor_id, device_id, note)
  values (v_group.order_id, v_group.id, 'released', 'held', v_to::text, v_actor.actor_kind, v_actor.actor_id,
          v_actor.device_id, 'Started early');
  perform private.route_print_jobs('on_release', v_group.order_id, v_group.id);
  if v_to = 'accepted' then
    perform private.route_print_jobs('on_accept', v_group.order_id, v_group.id);
  end if;
  perform private.refresh_order_status(v_group.order_id);
  perform private.signal_group(v_group.id);
  return jsonb_build_object('id', v_group.id, 'status', v_group.status, 'version', v_group.version);
end;
$$;


ALTER FUNCTION "api"."release_group_now"("p_group_id" "uuid", "p_expected_version" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."remove_order_item"("p_item_id" "uuid", "p_quantity" numeric, "p_reason" "text", "p_expected_version" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_staff uuid := private.my_staff_id();
  v_item public.order_items;
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_done numeric;
  v_left numeric;
  v_after numeric;
  v_disc bigint := 0;
  v_sub bigint;
  v_off bigint;
  v_tax bigint;
  v_id uuid;
  v_actor record;
  v_refund bigint;
  v_label text;
begin
  if v_staff is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_item from public.order_items where id = p_item_id;
  select * into v_group from public.fulfillment_groups where id = v_item.fulfillment_group_id for update;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such item' using errcode = 'P0001';
  end if;
  if not private.has_permission('orders.fulfill', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot change this order' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_group.version then
    raise exception 'MAKOLA_STALE: group % is % at version %', v_group.label, v_group.status, v_group.version
      using errcode = 'P0001',
            detail = jsonb_build_object('status', v_group.status, 'version', v_group.version)::text;
  end if;
  if v_group.status not in ('held', 'pending', 'accepted', 'preparing', 'ready') then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this part is already handed over or cancelled' using errcode = 'P0001';
  end if;
  if v_group.hold_reason = 'awaiting_payment' then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order is waiting for its online payment' using errcode = 'P0001';
  end if;
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason (3–300 characters)' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = v_group.order_id for update;
  if exists (select 1 from public.payments p
             where p.order_id = v_order.id and p.status = 'succeeded' and p.method <> 'card_online') then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order is already paid at the counter, so nothing can be taken out'
      using errcode = 'P0001';
  end if;

  select coalesce(sum(r.quantity), 0) into v_done from public.order_item_removals r where r.order_item_id = v_item.id;
  v_left := v_item.quantity - v_done;
  if v_left <= 0 then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this item is already taken out' using errcode = 'P0001';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > v_left then
    raise exception 'MAKOLA_INVALID_INPUT: take out between 1 and % of this item', v_left using errcode = 'P0001';
  end if;
  if v_item.unit_of_measure = 'each' and p_quantity <> trunc(p_quantity) then
    raise exception 'MAKOLA_INVALID_INPUT: take out whole items' using errcode = 'P0001';
  end if;
  if v_item.unit_of_measure <> 'each' and p_quantity <> v_left then
    raise exception 'MAKOLA_INVALID_INPUT: an item sold by weight is taken out whole' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.order_items i
    where i.fulfillment_group_id = v_group.id
      and i.quantity - coalesce((select sum(r.quantity) from public.order_item_removals r where r.order_item_id = i.id), 0)
          - case when i.id = v_item.id then p_quantity else 0 end > 0) then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: nothing would be left in this part: cancel it instead'
      using errcode = 'P0001';
  end if;

  -- The line's amounts for the units taken out so far, less those already taken out.
  v_after := v_done + p_quantity;
  v_disc := v_item.line_discount_cents + v_item.order_discount_alloc_cents;
  v_sub := round(v_item.line_subtotal_cents * v_after / v_item.quantity)
           - round(v_item.line_subtotal_cents * v_done / v_item.quantity);
  v_off := round(v_disc * v_after / v_item.quantity) - round(v_disc * v_done / v_item.quantity);
  v_tax := round(v_item.tax_cents * v_after / v_item.quantity) - round(v_item.tax_cents * v_done / v_item.quantity);

  insert into public.order_item_removals (order_id, fulfillment_group_id, order_item_id, quantity, subtotal_cents,
                                          discount_cents, tax_cents, total_cents, reason, staff_id)
  values (v_order.id, v_group.id, v_item.id, p_quantity, v_sub, v_off, v_tax, v_sub - v_off + v_tax, v_reason, v_staff)
  returning id into v_id;

  update public.fulfillment_groups set version = version + 1 where id = v_group.id returning * into v_group;

  v_label := case when v_item.unit_of_measure = 'each' then trim(to_char(p_quantity, 'FM999990')) || ' × '
                  else '' end || v_item.product_name
             || case when v_item.variant_name <> 'Regular' then ' (' || v_item.variant_name || ')' else '' end;
  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, fulfillment_group_id, event_type, actor_kind, actor_id, device_id, note)
  values (v_order.id, v_group.id, 'item_removed', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          left(v_label || ': ' || v_reason, 300));
  perform private.audit('order.item_removed', 'order_item', v_item.id,
                        jsonb_build_object('quantity', v_left),
                        jsonb_build_object('removed', p_quantity, 'total_cents', v_sub - v_off + v_tax,
                                           'reason', v_reason, 'order_id', v_order.id),
                        v_group.division_id, v_order.location_id);

  v_refund := private.refund_excess(v_order.id, v_group.id, v_id, 'Taken out: ' || v_label);
  perform private.refresh_payment_status(v_order.id);
  perform private.queue_order_adjusted(v_order.id);
  perform private.signal_group(v_group.id);
  return jsonb_build_object('removal_id', v_id, 'group_id', v_group.id, 'version', v_group.version,
                            'total_cents', v_sub - v_off + v_tax, 'refund_cents', v_refund);
end;
$$;


ALTER FUNCTION "api"."remove_order_item"("p_item_id" "uuid", "p_quantity" numeric, "p_reason" "text", "p_expected_version" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."rename_device"("p_device_id" "uuid", "p_name" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.device_row(p_device_id);
  v_name text := btrim(coalesce(p_name, ''));
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  if char_length(v_name) not between 1 and 60 then
    raise exception 'MAKOLA_INVALID_INPUT: give the device a name of up to 60 characters' using errcode = 'P0001';
  end if;
  update public.devices set name = v_name where id = v.id;
  update public.kds_screens set name = v_name where device_id = v.id;
  perform private.audit('device.renamed', 'device', v.id, jsonb_build_object('name', v.name),
                        jsonb_build_object('name', v_name), null, v.location_id);
end;
$$;


ALTER FUNCTION "api"."rename_device"("p_device_id" "uuid", "p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."reorder_categories"("p_division_id" "uuid", "p_ids" "uuid"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if p_division_id is null or not private.has_division_permission('catalogue.edit', p_division_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(coalesce(p_ids, '{}'::uuid[])) i(id)
             where not exists (select 1 from public.categories c where c.id = i.id and c.division_id = p_division_id)) then
    raise exception 'MAKOLA_INVALID_INPUT: a category belongs to another division' using errcode = 'P0001';
  end if;
  update public.categories c set sort_order = o.ord::integer - 1
  from unnest(p_ids) with ordinality as o(id, ord)
  where c.id = o.id;
  perform private.audit('catalogue.categories_reordered', 'division', p_division_id, null,
    jsonb_build_object('order', to_jsonb(p_ids)), p_division_id, null);
end;
$$;


ALTER FUNCTION "api"."reorder_categories"("p_division_id" "uuid", "p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."request_device_rotation"("p_device_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  if v.status <> 'active' then
    raise exception 'MAKOLA_INVALID_INPUT: only a paired device has a token to rotate' using errcode = 'P0001';
  end if;
  update public.devices set rotate_requested_at = now() where id = v.id;
  perform private.audit('device.rotation_requested', 'device', v.id, null, null, null, v.location_id);
end;
$$;


ALTER FUNCTION "api"."request_device_rotation"("p_device_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."request_refund"("p_order_id" "uuid", "p_reason" "text", "p_group_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_outlets uuid[];
  v_group public.fulfillment_groups;
  v_order public.orders;
  v_pay public.payments;
  v_remaining bigint;
  v_id uuid;
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  if p_group_id is null then
    select array_agg(division_location_id) into v_outlets from public.fulfillment_groups where order_id = p_order_id;
  else
    select * into v_group from public.fulfillment_groups where id = p_group_id and order_id = p_order_id;
    v_outlets := case when v_group.id is null then null else array[v_group.division_location_id] end;
  end if;
  if v_outlets is null or not v_outlets <@ private.my_outlets('payments.refund') then
    raise exception 'MAKOLA_FORBIDDEN: refunds need payments.refund for this order' using errcode = 'P0001';
  end if;
  if not private.recent_totp(300) then
    raise exception 'MAKOLA_STEP_UP_REQUIRED: enter a code from your authenticator app' using errcode = 'P0001';
  end if;
  if char_length(v_reason) not between 3 and 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason (3–300 characters)' using errcode = 'P0001';
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  select * into v_pay from public.payments
  where order_id = p_order_id and method = 'card_online' and status = 'succeeded'
  order by succeeded_at desc limit 1 for update;
  if v_pay.id is null then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order has no card payment to refund' using errcode = 'P0001';
  end if;
  v_remaining := v_pay.amount_cents - private.refund_committed(v_pay.id);
  if v_group.id is not null then
    -- The part's own total, less what was taken out of it and what was refunded for it.
    v_remaining := least(v_remaining,
                         v_group.total_cents - (select r.total_cents from private.group_removed(v_group.id) r)
                         - coalesce((select sum(f.amount_cents) from public.refunds f
                                     where f.fulfillment_group_id = v_group.id
                                       and f.order_item_removal_id is null
                                       and f.status in ('requested', 'sent', 'succeeded')), 0));
  end if;
  if v_remaining <= 0 then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this payment is already refunded' using errcode = 'P0001';
  end if;

  v_id := private.queue_part_refund(v_pay, 'staff', v_remaining, v_reason, private.my_staff_id(), v_group.id, null);
  perform private.audit('payment.refund_requested', 'payment', v_pay.id, null,
                        jsonb_build_object('order_id', p_order_id, 'refund_id', v_id, 'amount_cents', v_remaining,
                                           'reason', v_reason, 'fulfillment_group_id', v_group.id),
                        v_group.division_id, v_order.location_id);
  perform private.refresh_payment_status(p_order_id);
  perform private.signal_order(p_order_id);
  return jsonb_build_object('refund_id', v_id, 'amount_cents', v_remaining);
end;
$$;


ALTER FUNCTION "api"."request_refund"("p_order_id" "uuid", "p_reason" "text", "p_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."restore_kds_group"("p_group_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_group public.fulfillment_groups;
  v_location uuid;
begin
  select g.* into v_group from public.fulfillment_groups g where g.id = p_group_id;
  select dl.location_id into v_location from public.division_locations dl where dl.id = v_group.division_location_id;
  if v_group.id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such ticket' using errcode = 'P0001';
  end if;
  perform private.require_display_manager(v_location, v_group.division_location_id, 'kds_display');
  delete from public.kds_hidden_groups where group_id = v_group.id;
  perform private.signal_outlet_screens(v_group.division_location_id);
  perform private.audit('kds.ticket_restored', 'fulfillment_group', v_group.id, null,
                        jsonb_build_object('status', v_group.status), null, v_location);
end;
$$;


ALTER FUNCTION "api"."restore_kds_group"("p_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."resume_online_ordering"("p_division_location_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations := private.require_online_pauser(p_division_location_id);
begin
  if v.ordering_paused_until is null or v.ordering_paused_until <= now() then
    update public.division_locations set ordering_paused_until = null where id = v.id and ordering_paused_until is not null;
    return;
  end if;
  update public.division_locations set ordering_paused_until = null where id = v.id;
  perform private.audit('outlet.ordering_resumed', 'division_location', v.id,
                        jsonb_build_object('paused_until', v.ordering_paused_until), null,
                        v.division_id, v.location_id);
end;
$$;


ALTER FUNCTION "api"."resume_online_ordering"("p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."revoke_device"("p_device_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.device_row(p_device_id);
  v_staff uuid := private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v.status = 'revoked' then
    return;
  end if;
  if v_reason is null or char_length(v_reason) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: give a reason of up to 300 characters' using errcode = 'P0001';
  end if;
  -- Data-free: the screen refetches, and its next request answers DEVICE_REVOKED.
  perform realtime.send(jsonb_build_object('kind', 'device_changed'), 'signal', 'sig:' || v.signal_topic, false);
  update public.devices
  set status = 'revoked', revoked_at = now(), revoked_by = v_staff, revoke_reason = v_reason,
      token_hash_previous = null, previous_valid_until = null, signal_topic = private.random_topic()
  where id = v.id;
  delete from private.device_pairing_codes where device_id = v.id;
  perform private.audit('device.revoked', 'device', v.id, jsonb_build_object('status', v.status),
                        jsonb_build_object('status', 'revoked', 'reason', v_reason), null, v.location_id);
end;
$$;


ALTER FUNCTION "api"."revoke_device"("p_device_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."revoke_staff_permission"("p_grant_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  g public.staff_permission_grants;
  x public.staff_permission_grants;
  v_gone text[] := '{}'::text[];
begin
  perform private.require_staff_admin();
  select * into g from public.staff_permission_grants where id = p_grant_id and revoked_at is null;
  if g.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such permission' using errcode = 'P0001';
  end if;
  perform private.staff_target(g.staff_member_id);
  for x in
    update public.staff_permission_grants set revoked_at = now(), revoked_by = private.my_staff_id()
    where (id = g.id or added_with = g.id) and revoked_at is null
    returning *
  loop
    v_gone := v_gone || x.permission_key;
    perform private.audit('staff.permission_revoked', 'staff_member', x.staff_member_id,
                          jsonb_build_object('grant_id', x.id, 'permission', x.permission_key), null,
                          x.division_id, x.location_id);
  end loop;
  -- Another extra permission may have been relying on one of them: it gets its own.
  for x in
    select * from public.staff_permission_grants
    where staff_member_id = g.staff_member_id and revoked_at is null and added_with is null
      and (expires_at is null or expires_at > now())
    order by created_at, id
  loop
    perform private.add_companion_grants(x.id, v_gone);
  end loop;
end;
$$;


ALTER FUNCTION "api"."revoke_staff_permission"("p_grant_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."revoke_staff_role"("p_assignment_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  a public.staff_role_assignments;
  v_role text;
begin
  perform private.require_staff_admin();
  select * into a from public.staff_role_assignments where id = p_assignment_id and revoked_at is null;
  if a.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such role' using errcode = 'P0001';
  end if;
  perform private.staff_target(a.staff_member_id);
  select key into v_role from public.roles where id = a.role_id;
  if v_role = 'platform_admin' and private.is_last_platform_admin(a.staff_member_id)
     and (select count(*) from public.staff_role_assignments x join public.roles r on r.id = x.role_id
          where x.staff_member_id = a.staff_member_id and x.revoked_at is null and r.key = 'platform_admin') = 1 then
    raise exception 'MAKOLA_INVALID_INPUT: this is the last admin; make someone else an admin first'
      using errcode = 'P0001';
  end if;
  update public.staff_role_assignments set revoked_at = now(), revoked_by = private.my_staff_id() where id = a.id;
  perform private.audit('staff.role_revoked', 'staff_member', a.staff_member_id,
                        jsonb_build_object('assignment_id', a.id, 'role', v_role,
                                           'division_id', a.division_id, 'location_id', a.location_id),
                        null, a.division_id, a.location_id);
end;
$$;


ALTER FUNCTION "api"."revoke_staff_role"("p_assignment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."sales_report"("p_division_location_id" "uuid", "p_from" "date", "p_to" "date") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select private.sales_report_for(array[p_division_location_id], p_from, p_to);
$$;


ALTER FUNCTION "api"."sales_report"("p_division_location_id" "uuid", "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."sales_report_together"("p_outlet_ids" "uuid"[], "p_from" "date", "p_to" "date") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select private.sales_report_for(p_outlet_ids, p_from, p_to);
$$;


ALTER FUNCTION "api"."sales_report_together"("p_outlet_ids" "uuid"[], "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_auto_accept"("p_division_location_id" "uuid", "p_online" boolean, "p_pos" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations;
begin
  select * into v from public.division_locations where id = p_division_location_id for update;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.edit'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: changing auto-accept needs settings.edit at this outlet' using errcode = 'P0001';
  end if;
  if p_online is null or p_pos is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose whether new orders are accepted automatically' using errcode = 'P0001';
  end if;
  if v.auto_accept_online = p_online and v.auto_accept_pos = p_pos then
    return;
  end if;
  update public.division_locations set auto_accept_online = p_online, auto_accept_pos = p_pos where id = v.id;
  perform private.audit('outlet.auto_accept_saved', 'division_location', v.id,
    jsonb_build_object('auto_accept_online', v.auto_accept_online, 'auto_accept_pos', v.auto_accept_pos),
    jsonb_build_object('auto_accept_online', p_online, 'auto_accept_pos', p_pos),
    v.division_id, v.location_id);
end;
$$;


ALTER FUNCTION "api"."save_auto_accept"("p_division_location_id" "uuid", "p_online" boolean, "p_pos" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_banner"("p" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_before public.promo_banners;
  v_division uuid;
  v_title text := btrim(private.jtext(p, 'title', 60));
  v_body text := nullif(btrim(private.jtext(p, 'body', 140)), '');
  v_image text := private.jtext(p, 'image_path', 200);
  v_link text := coalesce(private.jtext(p, 'link_kind', 10), 'none');
  v_button text := nullif(btrim(private.jtext(p, 'button_label', 24)), '');
  v_offering uuid := private.juuid(p, 'link_offering_id');
  v_category uuid := private.juuid(p, 'link_category_id');
  v_dates record;
begin
  perform private.assert_keys(p, array['id', 'division_id', 'title', 'body', 'image_path', 'button_label', 'link_kind',
                                       'link_offering_id', 'link_category_id', 'starts_at', 'ends_at', 'is_active'],
                              'a banner');
  if v_id is not null then
    select * into v_before from public.promo_banners where id = v_id and archived_at is null;
    if v_before.id is null then
      raise exception 'MAKOLA_NOT_FOUND: banner not found' using errcode = 'P0001';
    end if;
    v_division := v_before.division_id;
  else
    v_division := private.juuid(p, 'division_id');
  end if;
  perform private.require_promotions(v_division, 'promotions.manage');
  if v_title is null or v_title = '' then
    raise exception 'MAKOLA_INVALID_INPUT: a banner needs a headline' using errcode = 'P0001';
  end if;
  if v_image is not null and v_image not like 'banners/' || v_division || '/%' then
    raise exception 'MAKOLA_INVALID_INPUT: upload the banner photo again' using errcode = 'P0001';
  end if;
  if v_link not in ('none', 'dish', 'category') then
    raise exception 'MAKOLA_INVALID_INPUT: a button opens a dish or a category' using errcode = 'P0001';
  end if;
  if v_link = 'none' then
    v_button := null;
    v_offering := null;
    v_category := null;
  else
    if v_button is null then
      raise exception 'MAKOLA_INVALID_INPUT: give the button a label' using errcode = 'P0001';
    end if;
    if v_link = 'dish' then
      v_category := null;
      if not exists (select 1 from public.division_offerings o
                     where o.id = v_offering and o.division_id = v_division and o.archived_at is null) then
        raise exception 'MAKOLA_INVALID_INPUT: choose one of this menu''s dishes' using errcode = 'P0001';
      end if;
    else
      v_offering := null;
      if not exists (select 1 from public.categories c
                     where c.id = v_category and c.division_id = v_division and c.archived_at is null) then
        raise exception 'MAKOLA_INVALID_INPUT: choose one of this menu''s categories' using errcode = 'P0001';
      end if;
    end if;
  end if;
  select * into v_dates from private.promotion_dates(p);

  if v_id is null then
    insert into public.promo_banners (division_id, title, body, image_path, button_label, link_kind, link_offering_id,
                                      link_category_id, sort_order, starts_at, ends_at, is_active, created_by)
    values (v_division, v_title, v_body, v_image, v_button, v_link, v_offering, v_category,
            coalesce((select max(sort_order) + 1 from public.promo_banners where division_id = v_division), 0),
            v_dates.starts_at, v_dates.ends_at, coalesce(private.jbool(p, 'is_active'), true), private.my_staff_id())
    returning id into v_id;
  else
    update public.promo_banners
    set title = v_title, body = v_body, image_path = v_image, button_label = v_button, link_kind = v_link,
        link_offering_id = v_offering, link_category_id = v_category, starts_at = v_dates.starts_at,
        ends_at = v_dates.ends_at, is_active = coalesce(private.jbool(p, 'is_active'), is_active), updated_at = now()
    where id = v_id;
  end if;
  perform private.assert_banner_room(v_division);

  perform private.audit(case when v_before.id is null then 'promotion.banner.create' else 'promotion.banner.update' end,
                        'promo_banner', v_id, to_jsonb(v_before),
                        (select to_jsonb(b) from public.promo_banners b where b.id = v_id), v_division);
  return v_id;
end;
$$;


ALTER FUNCTION "api"."save_banner"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_card_payments"("p_division_location_id" "uuid", "p_enabled" boolean, "p_minutes" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
begin
  if p_enabled is null or p_minutes is null or p_minutes not between 10 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: time to pay must be 10–120 minutes' using errcode = 'P0001';
  end if;
  if p_enabled and not exists (select 1 from vault.decrypted_secrets where name = 'payments_sweep_url')
                or p_enabled and not exists (select 1 from vault.decrypted_secrets where name = 'payments_sweep_secret') then
    raise exception 'MAKOLA_NOT_CONFIGURED: the payments job is not set up, so unpaid orders could not expire'
      using errcode = 'P0001';
  end if;
  update public.division_locations set card_payments_enabled = p_enabled, card_payment_minutes = p_minutes
  where id = v.id;
  perform private.audit('outlet.card_payments_saved', 'division_location', v.id,
                        jsonb_build_object('enabled', v.card_payments_enabled, 'minutes', v.card_payment_minutes),
                        jsonb_build_object('enabled', p_enabled, 'minutes', p_minutes), v.division_id, v.location_id);
  perform private.signal_outlet_screens(v.id);
  return api.outlet_settings(v.id);
end;
$$;


ALTER FUNCTION "api"."save_card_payments"("p_division_location_id" "uuid", "p_enabled" boolean, "p_minutes" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_category"("p" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_id uuid := private.juuid(p, 'id');
  v_category public.categories;
  v_division uuid;
  v_name text := btrim(coalesce(private.jtext(p, 'name', 60), ''));
  v_icon text := nullif(btrim(coalesce(private.jtext(p, 'icon', 40), '')), '');
  v_visible boolean := coalesce(private.jbool(p, 'is_visible'), true);
  v_base text;
  v_slug text;
  v_n integer := 1;
begin
  perform private.assert_keys(coalesce(p, '{}'), array['id', 'division_id', 'name', 'icon', 'is_visible'], 'category');
  if v_id is not null then
    select * into v_category from public.categories where id = v_id for update;
    if not found then
      raise exception 'MAKOLA_NOT_FOUND: no such category' using errcode = 'P0001';
    end if;
    v_division := v_category.division_id;
  else
    v_division := private.juuid(p, 'division_id');
  end if;
  if v_division is null or not private.has_division_permission('catalogue.edit', v_division) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if v_name = '' then
    raise exception 'MAKOLA_INVALID_INPUT: give the category a name' using errcode = 'P0001';
  end if;
  if v_icon is not null and v_icon !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'MAKOLA_INVALID_INPUT: unknown icon' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.categories c
             where c.division_id = v_division and c.archived_at is null
               and lower(c.name) = lower(v_name) and c.id is distinct from v_id) then
    raise exception 'MAKOLA_INVALID_INPUT: there is already a category with that name' using errcode = 'P0001';
  end if;

  if v_id is null then
    v_base := left(trim(both '-' from regexp_replace(lower(v_name), '[^a-z0-9]+', '-', 'g')), 50);
    if v_base = '' then
      v_base := 'category';
    end if;
    v_slug := v_base;
    while exists (select 1 from public.categories c where c.division_id = v_division and c.slug = v_slug) loop
      v_n := v_n + 1;
      v_slug := v_base || '-' || v_n;
    end loop;
    insert into public.categories (division_id, slug, name, icon, is_visible, sort_order)
    values (v_division, v_slug, v_name, v_icon, v_visible,
            coalesce((select max(sort_order) + 1 from public.categories where division_id = v_division), 0))
    returning * into v_category;
  else
    update public.categories set name = v_name, icon = v_icon, is_visible = v_visible
    where id = v_id returning * into v_category;
  end if;

  perform private.audit(case when v_id is null then 'catalogue.category_created' else 'catalogue.category_saved' end,
    'category', v_category.id, null,
    jsonb_build_object('name', v_name, 'icon', v_icon, 'is_visible', v_visible), v_division, null);
  return v_category.id;
end;
$_$;


ALTER FUNCTION "api"."save_category"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_delivery_settings"("p_division_location_id" "uuid", "p" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
  v_lat numeric;
  v_lng numeric;
  v_tiers jsonb;
  v_before jsonb;
  v_after jsonb;
begin
  perform private.assert_keys(p, array['origin_latitude', 'origin_longitude', 'tiers', 'minimum_cents', 'free_from_cents'],
                              'delivery settings');
  if jsonb_typeof(p -> 'origin_latitude') not in ('number', 'null') or jsonb_typeof(p -> 'origin_longitude') not in ('number', 'null')
     or (jsonb_typeof(p -> 'origin_latitude') = 'null') <> (jsonb_typeof(p -> 'origin_longitude') = 'null') then
    raise exception 'MAKOLA_INVALID_INPUT: give both the latitude and the longitude, or neither' using errcode = 'P0001';
  end if;
  v_lat := (p ->> 'origin_latitude')::numeric;
  v_lng := (p ->> 'origin_longitude')::numeric;
  if v_lat not between -90 and 90 or v_lng not between -180 and 180 then
    raise exception 'MAKOLA_INVALID_INPUT: the latitude runs from -90 to 90 and the longitude from -180 to 180'
      using errcode = 'P0001';
  end if;
  if jsonb_typeof(p -> 'minimum_cents') <> 'number' or (p ->> 'minimum_cents') !~ '^[0-9]+$'
     or (p ->> 'minimum_cents')::numeric > 10000000 then
    raise exception 'MAKOLA_INVALID_INPUT: the minimum order is 0 to 100000 dollars, in cents' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p -> 'free_from_cents') not in ('number', 'null')
     or (jsonb_typeof(p -> 'free_from_cents') = 'number'
         and ((p ->> 'free_from_cents') !~ '^[0-9]+$' or (p ->> 'free_from_cents')::numeric > 10000000)) then
    raise exception 'MAKOLA_INVALID_INPUT: free delivery starts at 0 to 100000 dollars, in cents, or never'
      using errcode = 'P0001';
  end if;
  if jsonb_typeof(p -> 'tiers') <> 'array' or jsonb_array_length(p -> 'tiers') > 10 then
    raise exception 'MAKOLA_INVALID_INPUT: give up to ten distance tiers' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p -> 'tiers') t
             where jsonb_typeof(t) <> 'object' or exists (select 1 from jsonb_object_keys(t) k
                                                         where k not in ('up_to_miles', 'fee_cents'))
                or jsonb_typeof(t -> 'up_to_miles') <> 'number' or jsonb_typeof(t -> 'fee_cents') <> 'number'
                or (t ->> 'up_to_miles')::numeric <= 0 or (t ->> 'up_to_miles')::numeric > 50
                or round((t ->> 'up_to_miles')::numeric, 2) <> (t ->> 'up_to_miles')::numeric
                or (t ->> 'fee_cents') !~ '^[0-9]+$' or (t ->> 'fee_cents')::numeric > 100000) then
    raise exception 'MAKOLA_INVALID_INPUT: each tier is up to 50 miles (two decimals) with a fee of 0 to 1000 dollars'
      using errcode = 'P0001';
  end if;
  if (select count(distinct (t ->> 'up_to_miles')::numeric) from jsonb_array_elements(p -> 'tiers') t)
     <> jsonb_array_length(p -> 'tiers') then
    raise exception 'MAKOLA_INVALID_INPUT: two tiers cannot end at the same distance' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p -> 'tiers') > 0 and v_lat is null then
    raise exception 'MAKOLA_INVALID_INPUT: set where deliveries start before adding tiers' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('up_to_miles', (t ->> 'up_to_miles')::numeric(5, 2),
                                               'fee_cents', (t ->> 'fee_cents')::bigint)
                            order by (t ->> 'up_to_miles')::numeric), '[]'::jsonb)
  into v_tiers from jsonb_array_elements(p -> 'tiers') t;

  v_before := jsonb_build_object(
    'origin_latitude', v.delivery_origin_latitude, 'origin_longitude', v.delivery_origin_longitude,
    'minimum_cents', v.delivery_minimum_cents, 'free_from_cents', v.free_delivery_threshold_cents,
    'tiers', (select coalesce(jsonb_agg(jsonb_build_object('up_to_miles', t.up_to_miles, 'fee_cents', t.fee_cents)
                                        order by t.up_to_miles), '[]'::jsonb)
              from public.delivery_fee_tiers t where t.division_location_id = v.id));
  v_after := jsonb_build_object(
    'origin_latitude', v_lat::numeric(9, 6), 'origin_longitude', v_lng::numeric(9, 6),
    'minimum_cents', (p ->> 'minimum_cents')::bigint, 'free_from_cents', (p ->> 'free_from_cents')::bigint,
    'tiers', v_tiers);
  if v_before = v_after then
    return;
  end if;

  update public.division_locations
  set delivery_origin_latitude = v_lat, delivery_origin_longitude = v_lng,
      delivery_minimum_cents = (p ->> 'minimum_cents')::bigint,
      free_delivery_threshold_cents = (p ->> 'free_from_cents')::bigint
  where id = v.id;
  delete from public.delivery_fee_tiers where division_location_id = v.id;
  insert into public.delivery_fee_tiers (division_location_id, up_to_miles, fee_cents)
  select v.id, (t ->> 'up_to_miles')::numeric, (t ->> 'fee_cents')::bigint from jsonb_array_elements(v_tiers) t;

  perform private.audit('outlet.delivery_saved', 'division_location', v.id, v_before, v_after,
                        v.division_id, v.location_id);
end;
$_$;


ALTER FUNCTION "api"."save_delivery_settings"("p_division_location_id" "uuid", "p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_kds_screen"("p_device_id" "uuid", "p_allow_complete" boolean, "p_show_held_scheduled" boolean, "p_sound_on_new" boolean, "p_ready_visible_minutes" integer, "p_show_channels" "public"."order_channel"[] DEFAULT NULL::"public"."order_channel"[], "p_mode" "text" DEFAULT NULL::"text", "p_layout" "text" DEFAULT NULL::"text", "p_orientation" "text" DEFAULT NULL::"text", "p_start_fullscreen" boolean DEFAULT NULL::boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.device_row(p_device_id);
  v_before jsonb;
  v_screen public.kds_screens;
  v_mode text;
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  if v.kind <> 'kds_display' then
    raise exception 'MAKOLA_INVALID_INPUT: only Kitchen displays have screen settings' using errcode = 'P0001';
  end if;
  if p_ready_visible_minutes is null or p_ready_visible_minutes not between 1 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: keep ready orders on screen for 1 to 120 minutes' using errcode = 'P0001';
  end if;
  if p_mode is not null and p_mode not in ('interactive', 'display') then
    raise exception 'MAKOLA_INVALID_INPUT: a screen is interactive or display only' using errcode = 'P0001';
  end if;
  if p_layout is not null and p_layout not in ('lanes', 'list') then
    raise exception 'MAKOLA_INVALID_INPUT: the layout is the board or the list' using errcode = 'P0001';
  end if;
  if p_orientation is not null and p_orientation not in ('auto', 'landscape', 'portrait') then
    raise exception 'MAKOLA_INVALID_INPUT: the orientation is auto, landscape or portrait' using errcode = 'P0001';
  end if;
  select * into v_screen from public.kds_screens s where s.device_id = v.id;
  v_before := to_jsonb(v_screen);
  v_mode := coalesce(p_mode, v_screen.mode, 'interactive');
  update public.kds_screens
  set allow_complete = coalesce(p_allow_complete, false) and v_mode = 'interactive',
      show_held_scheduled = coalesce(p_show_held_scheduled, true),
      sound_on_new = coalesce(p_sound_on_new, true),
      ready_visible_minutes = p_ready_visible_minutes,
      show_channels = nullif(p_show_channels, '{}'),
      mode = v_mode,
      layout = coalesce(p_layout::public.kds_layout, layout),
      orientation = coalesce(p_orientation, orientation),
      start_fullscreen = coalesce(p_start_fullscreen, start_fullscreen)
  where device_id = v.id;
  -- What the screen may do is a capability as well as a setting: display only
  -- has no actions; handing over needs the switch too.
  update public.devices
  set capabilities = array(
        select distinct c from unnest(
          array_remove(array_remove(capabilities, 'kds.transition'::public.device_capability),
                       'kds.complete'::public.device_capability)
          || case when v_mode = 'interactive' then array['kds.transition'::public.device_capability]
                  else '{}'::public.device_capability[] end
          || case when v_mode = 'interactive' and coalesce(p_allow_complete, false)
                  then array['kds.complete'::public.device_capability]
                  else '{}'::public.device_capability[] end) c
        order by c)
  where id = v.id;
  perform realtime.send(jsonb_build_object('kind', 'board_changed'), 'signal', 'sig:' || v.signal_topic, false);
  perform private.audit('device.screen_saved', 'device', v.id, v_before,
                        (select to_jsonb(s) from public.kds_screens s where s.device_id = v.id), null, v.location_id);
end;
$$;


ALTER FUNCTION "api"."save_kds_screen"("p_device_id" "uuid", "p_allow_complete" boolean, "p_show_held_scheduled" boolean, "p_sound_on_new" boolean, "p_ready_visible_minutes" integer, "p_show_channels" "public"."order_channel"[], "p_mode" "text", "p_layout" "text", "p_orientation" "text", "p_start_fullscreen" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_kitchen_settings"("p_division_location_id" "uuid", "p_auto_accept_online" boolean, "p_auto_accept_pos" boolean, "p_warning_minutes" integer, "p_late_minutes" integer, "p_scheduled_lead_minutes" integer, "p_alert_minutes" integer, "p_alert_recipients" "uuid"[], "p_sound_on_new" boolean, "p_show_upcoming" boolean, "p_ready_visible_minutes" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations;
  v_recipients uuid[] := array(select distinct unnest(coalesce(p_alert_recipients, '{}')));
  v_before jsonb;
  v_online boolean;
  v_pos boolean;
begin
  select * into v from public.division_locations where id = p_division_location_id for update;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.edit'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: editing Kitchen settings needs settings.edit at this outlet' using errcode = 'P0001';
  end if;
  v_online := coalesce(p_auto_accept_online, v.auto_accept_online);
  v_pos := coalesce(p_auto_accept_pos, v.auto_accept_pos);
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
  if p_sound_on_new is null or p_show_upcoming is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose the chime and whether scheduled orders show' using errcode = 'P0001';
  end if;
  if p_ready_visible_minutes is null or p_ready_visible_minutes not between 1 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: keep ready orders on screen for 1 to 120 minutes' using errcode = 'P0001';
  end if;

  v_before := jsonb_build_object(
    'auto_accept_online', v.auto_accept_online, 'auto_accept_pos', v.auto_accept_pos,
    'warning_minutes', v.kds_warning_minutes, 'late_minutes', v.kds_late_minutes,
    'scheduled_lead_minutes', v.kds_scheduled_lead_minutes, 'alert_minutes', v.kds_alert_minutes,
    'alert_recipients', (select coalesce(jsonb_agg(r.staff_member_id order by r.staff_member_id), '[]'::jsonb)
                         from public.kitchen_alert_recipients r where r.division_location_id = v.id),
    'sound_on_new', v.kds_sound_on_new, 'show_upcoming', v.kds_show_upcoming,
    'ready_visible_minutes', v.kds_ready_visible_minutes);

  update public.division_locations
  set auto_accept_online = v_online, auto_accept_pos = v_pos,
      kds_warning_minutes = p_warning_minutes, kds_late_minutes = p_late_minutes,
      kds_scheduled_lead_minutes = p_scheduled_lead_minutes, kds_alert_minutes = p_alert_minutes,
      kds_sound_on_new = p_sound_on_new, kds_show_upcoming = p_show_upcoming,
      kds_ready_visible_minutes = p_ready_visible_minutes
  where id = v.id;
  delete from public.kitchen_alert_recipients
  where division_location_id = v.id and staff_member_id <> all (v_recipients);
  insert into public.kitchen_alert_recipients (division_location_id, staff_member_id)
  select v.id, r.id from unnest(v_recipients) r(id)
  on conflict do nothing;

  perform private.signal_outlet_screens(v.id);
  perform private.audit('outlet.kitchen_settings_saved', 'division_location', v.id, v_before,
    jsonb_build_object('auto_accept_online', v_online, 'auto_accept_pos', v_pos,
                       'warning_minutes', p_warning_minutes, 'late_minutes', p_late_minutes,
                       'scheduled_lead_minutes', p_scheduled_lead_minutes, 'alert_minutes', p_alert_minutes,
                       'alert_recipients', to_jsonb(v_recipients),
                       'sound_on_new', p_sound_on_new, 'show_upcoming', p_show_upcoming,
                       'ready_visible_minutes', p_ready_visible_minutes),
    v.division_id, v.location_id);
end;
$$;


ALTER FUNCTION "api"."save_kitchen_settings"("p_division_location_id" "uuid", "p_auto_accept_online" boolean, "p_auto_accept_pos" boolean, "p_warning_minutes" integer, "p_late_minutes" integer, "p_scheduled_lead_minutes" integer, "p_alert_minutes" integer, "p_alert_recipients" "uuid"[], "p_sound_on_new" boolean, "p_show_upcoming" boolean, "p_ready_visible_minutes" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_location_details"("p_division_location_id" "uuid", "p_details" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v public.division_locations;
  l public.locations;
  v_phone text := nullif(btrim(p_details ->> 'phone_e164'), '');
  v_email text := nullif(lower(btrim(p_details ->> 'contact_email')), '');
  v_line1 text := nullif(btrim(p_details ->> 'address_line1'), '');
  v_line2 text := nullif(btrim(p_details ->> 'address_line2'), '');
  v_city text := nullif(btrim(p_details ->> 'city'), '');
  v_region text := upper(nullif(btrim(p_details ->> 'region'), ''));
  v_postal text := nullif(btrim(p_details ->> 'postal_code'), '');
  v_tz text := nullif(btrim(p_details ->> 'timezone'), '');
  v_before jsonb;
  v_after jsonb;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.id is null or not private.can_edit_location(v.location_id) then
    raise exception 'MAKOLA_FORBIDDEN: changing the business details needs settings.edit at every outlet of the location'
      using errcode = 'P0001';
  end if;
  if p_details is null or jsonb_typeof(p_details) <> 'object' then
    raise exception 'MAKOLA_INVALID_INPUT: give the business details' using errcode = 'P0001';
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'MAKOLA_INVALID_INPUT: enter a valid phone number' using errcode = 'P0001';
  end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'MAKOLA_INVALID_INPUT: enter a valid email address' using errcode = 'P0001';
  end if;
  if v_line1 is null or length(v_line1) > 120 or length(coalesce(v_line2, '')) > 120 then
    raise exception 'MAKOLA_INVALID_INPUT: enter the street address (up to 120 characters)' using errcode = 'P0001';
  end if;
  if v_city is null or length(v_city) > 80 then
    raise exception 'MAKOLA_INVALID_INPUT: enter the city' using errcode = 'P0001';
  end if;
  if v_region is null or v_region !~ '^[A-Z]{2}$' then
    raise exception 'MAKOLA_INVALID_INPUT: enter the state as two letters, for example TX' using errcode = 'P0001';
  end if;
  if v_postal is null or v_postal !~ '^[0-9]{5}(-[0-9]{4})?$' then
    raise exception 'MAKOLA_INVALID_INPUT: enter a 5-digit ZIP code' using errcode = 'P0001';
  end if;
  if v_tz is null or not (v_tz = any (private.us_time_zones())) then
    raise exception 'MAKOLA_INVALID_INPUT: choose a US time zone' using errcode = 'P0001';
  end if;

  select * into l from public.locations where id = v.location_id for update;
  v_before := jsonb_build_object('phone_e164', l.phone_e164, 'contact_email', l.contact_email,
    'address_line1', l.address_line1, 'address_line2', l.address_line2, 'city', l.city, 'region', l.region,
    'postal_code', l.postal_code, 'timezone', l.timezone);
  v_after := jsonb_build_object('phone_e164', v_phone, 'contact_email', v_email,
    'address_line1', v_line1, 'address_line2', v_line2, 'city', v_city, 'region', v_region,
    'postal_code', v_postal, 'timezone', v_tz);
  if v_before = v_after then
    return;
  end if;

  update public.locations set phone_e164 = v_phone, contact_email = v_email, address_line1 = v_line1,
    address_line2 = v_line2, city = v_city, region = v_region, postal_code = v_postal, timezone = v_tz,
    updated_at = now()
  where id = l.id;
  perform private.audit('location.details_saved', 'location', l.id, v_before, v_after, null, l.id);
end;
$_$;


ALTER FUNCTION "api"."save_location_details"("p_division_location_id" "uuid", "p_details" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_modifier_group"("p" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_group public.modifier_groups;
  v_division uuid;
  v_name text := btrim(coalesce(private.jtext(p, 'name', 80), ''));
  v_min integer := coalesce(private.jint(p, 'min_select'), 0)::integer;
  v_max integer := coalesce(private.jint(p, 'max_select'), 1)::integer;
  v_options jsonb := coalesce(p -> 'options', '[]'::jsonb);
  v_option jsonb;
  v_option_id uuid;
  v_existing public.modifier_options;
  v_kept uuid[] := '{}'::uuid[];
  v_price bigint;
  v_order integer := 0;
  v_defaults integer := 0;
  v_price_changed boolean := false;
begin
  perform private.assert_keys(coalesce(p, '{}'),
    array['id', 'division_id', 'name', 'min_select', 'max_select', 'options'], 'option group');
  if v_id is not null then
    select * into v_group from public.modifier_groups where id = v_id for update;
    if not found then
      raise exception 'MAKOLA_NOT_FOUND: no such option group' using errcode = 'P0001';
    end if;
    v_division := v_group.division_id;
  else
    v_division := private.juuid(p, 'division_id');
  end if;
  if v_division is null or not private.has_division_permission('catalogue.edit', v_division) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
      using errcode = 'P0001';
  end if;
  if v_name = '' then
    raise exception 'MAKOLA_INVALID_INPUT: give the group a name' using errcode = 'P0001';
  end if;
  if v_min < 0 or v_max < 1 or v_min > v_max or v_max > 50 then
    raise exception 'MAKOLA_INVALID_INPUT: choose between 0 and 50, with the minimum no more than the maximum'
      using errcode = 'P0001';
  end if;
  if jsonb_typeof(v_options) <> 'array' or jsonb_array_length(v_options) = 0 or jsonb_array_length(v_options) > 50 then
    raise exception 'MAKOLA_INVALID_INPUT: add 1 to 50 options' using errcode = 'P0001';
  end if;
  if v_min > jsonb_array_length(v_options) then
    raise exception 'MAKOLA_INVALID_INPUT: the group asks for more choices than it has options' using errcode = 'P0001';
  end if;
  if (select count(distinct lower(btrim(o ->> 'name'))) from jsonb_array_elements(v_options) o)
     <> jsonb_array_length(v_options) then
    raise exception 'MAKOLA_INVALID_INPUT: option names must differ' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into public.modifier_groups (division_id, name, selection, min_select, max_select)
    values (v_division, v_name, case when v_max > 1 then 'multiple' else 'single' end::public.modifier_selection,
            v_min, v_max)
    returning * into v_group;
  else
    update public.modifier_groups
    set name = v_name, min_select = v_min, max_select = v_max, archived_at = null,
        selection = case when v_max > 1 then 'multiple' else 'single' end::public.modifier_selection
    where id = v_id
    returning * into v_group;
  end if;

  for v_option in select value from jsonb_array_elements(v_options)
  loop
    perform private.assert_keys(v_option,
      array['id', 'name', 'kitchen_name', 'price_delta_cents', 'is_default', 'is_available'], 'option');
    v_option_id := private.juuid(v_option, 'id');
    v_price := coalesce(private.jint(v_option, 'price_delta_cents'), 0);
    if v_price < 0 or v_price > 1000000 then
      raise exception 'MAKOLA_INVALID_INPUT: an extra price is between 0 and 10000.00' using errcode = 'P0001';
    end if;
    if btrim(coalesce(v_option ->> 'name', '')) = '' then
      raise exception 'MAKOLA_INVALID_INPUT: give each option a name' using errcode = 'P0001';
    end if;
    if coalesce(private.jbool(v_option, 'is_default'), false) then
      v_defaults := v_defaults + 1;
    end if;
    if v_option_id is not null then
      select * into v_existing from public.modifier_options where id = v_option_id and group_id = v_group.id;
      if not found then
        raise exception 'MAKOLA_INVALID_INPUT: an option belongs to another group' using errcode = 'P0001';
      end if;
      v_price_changed := v_price_changed or v_existing.price_delta_cents <> v_price;
      update public.modifier_options
      set name = btrim(left(v_option ->> 'name', 80)),
          kitchen_name = nullif(btrim(left(coalesce(v_option ->> 'kitchen_name', ''), 24)), ''),
          price_delta_cents = v_price,
          is_default = coalesce(private.jbool(v_option, 'is_default'), false),
          is_available = coalesce(private.jbool(v_option, 'is_available'), true),
          sort_order = v_order, archived_at = null
      where id = v_option_id;
    else
      v_price_changed := v_price_changed or v_price <> 0;
      insert into public.modifier_options
        (group_id, name, kitchen_name, price_delta_cents, is_default, is_available, sort_order)
      values (v_group.id, btrim(left(v_option ->> 'name', 80)),
              nullif(btrim(left(coalesce(v_option ->> 'kitchen_name', ''), 24)), ''), v_price,
              coalesce(private.jbool(v_option, 'is_default'), false),
              coalesce(private.jbool(v_option, 'is_available'), true), v_order)
      returning id into v_option_id;
    end if;
    v_kept := v_kept || v_option_id;
    v_order := v_order + 1;
  end loop;

  if v_defaults > v_max then
    raise exception 'MAKOLA_INVALID_INPUT: more options are preselected than may be chosen' using errcode = 'P0001';
  end if;
  -- An extra price set or changed needs catalogue.price too (as a product price does).
  if v_price_changed then
    perform private.require_price_permission(v_division, null);
  end if;

  update public.modifier_options set archived_at = now()
  where group_id = v_group.id and archived_at is null and id <> all (v_kept);

  perform private.audit(case when v_id is null then 'catalogue.option_group_created'
                             else 'catalogue.option_group_saved' end,
    'modifier_group', v_group.id, null,
    jsonb_build_object('name', v_name, 'min_select', v_min, 'max_select', v_max, 'options', v_options),
    v_division, null);
  return v_group.id;
end;
$$;


ALTER FUNCTION "api"."save_modifier_group"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_offer"("p" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_before public.offers;
  v_division uuid;
  v_label text := btrim(private.jtext(p, 'label', 40));
  v_applies text := private.jtext(p, 'applies_to', 20);
  v_amount record;
  v_dates record;
  v_targets uuid[];
  v_after jsonb;
begin
  perform private.assert_keys(p, array['id', 'division_id', 'label', 'kind', 'value', 'applies_to', 'category_ids',
                                       'offering_ids', 'starts_at', 'ends_at', 'is_active'], 'an offer');
  if v_id is not null then
    select * into v_before from public.offers where id = v_id and archived_at is null;
    if v_before.id is null then
      raise exception 'MAKOLA_NOT_FOUND: offer not found' using errcode = 'P0001';
    end if;
    v_division := v_before.division_id;
  else
    v_division := private.juuid(p, 'division_id');
  end if;
  perform private.require_promotions(v_division, 'promotions.manage');
  if v_label is null or v_label = '' then
    raise exception 'MAKOLA_INVALID_INPUT: give the offer a name customers will see' using errcode = 'P0001';
  end if;
  if v_applies is null or v_applies not in ('all', 'categories', 'dishes') then
    raise exception 'MAKOLA_INVALID_INPUT: an offer is for all dishes, some categories or some dishes'
      using errcode = 'P0001';
  end if;
  select * into v_amount from private.promotion_amount(p);
  select * into v_dates from private.promotion_dates(p);
  if v_applies = 'categories' then
    select coalesce(array_agg(distinct c.id), '{}') into v_targets
    from jsonb_array_elements_text(coalesce(private.jarray(p, 'category_ids', 100), '[]'::jsonb)) e(x)
    join public.categories c on c.id = e.x::uuid and c.division_id = v_division and c.archived_at is null;
    if cardinality(v_targets) <> jsonb_array_length(coalesce(private.jarray(p, 'category_ids', 100), '[]'::jsonb))
       or cardinality(v_targets) = 0 then
      raise exception 'MAKOLA_INVALID_INPUT: choose at least one of this menu''s categories' using errcode = 'P0001';
    end if;
  elsif v_applies = 'dishes' then
    select coalesce(array_agg(distinct o.id), '{}') into v_targets
    from jsonb_array_elements_text(coalesce(private.jarray(p, 'offering_ids', 200), '[]'::jsonb)) e(x)
    join public.division_offerings o on o.id = e.x::uuid and o.division_id = v_division and o.archived_at is null;
    if cardinality(v_targets) <> jsonb_array_length(coalesce(private.jarray(p, 'offering_ids', 200), '[]'::jsonb))
       or cardinality(v_targets) = 0 then
      raise exception 'MAKOLA_INVALID_INPUT: choose at least one of this menu''s dishes' using errcode = 'P0001';
    end if;
  end if;

  if v_id is null then
    insert into public.offers (division_id, label, kind, value, applies_to, starts_at, ends_at, is_active, created_by)
    values (v_division, v_label, v_amount.kind, v_amount.value, v_applies, v_dates.starts_at, v_dates.ends_at,
            coalesce(private.jbool(p, 'is_active'), true), private.my_staff_id())
    returning id into v_id;
  else
    update public.offers
    set label = v_label, kind = v_amount.kind, value = v_amount.value, applies_to = v_applies,
        starts_at = v_dates.starts_at, ends_at = v_dates.ends_at,
        is_active = coalesce(private.jbool(p, 'is_active'), is_active), updated_at = now()
    where id = v_id;
    delete from public.offer_targets where offer_id = v_id;
  end if;
  if v_applies = 'categories' then
    insert into public.offer_targets (offer_id, category_id) select v_id, unnest(v_targets);
  elsif v_applies = 'dishes' then
    insert into public.offer_targets (offer_id, offering_id) select v_id, unnest(v_targets);
  end if;

  select to_jsonb(o) || jsonb_build_object('targets', to_jsonb(v_targets)) into v_after
  from public.offers o where o.id = v_id;
  perform private.audit(case when v_before.id is null then 'promotion.offer.create' else 'promotion.offer.update' end,
                        'offer', v_id, to_jsonb(v_before), v_after, v_division);
  return v_id;
end;
$$;


ALTER FUNCTION "api"."save_offer"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_offering"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_off public.division_offerings;
  v_before jsonb;
  v_division uuid;
  v_division_code text;
  v_product uuid;
  v_status public.offering_status;
  x jsonb;
  v_variant uuid;
  v_location uuid;
  v_ids uuid[];
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'MAKOLA_INVALID_INPUT: payload must be an object' using errcode = 'P0001';
  end if;

  if v_id is not null then
    select * into v_off from public.division_offerings where id = v_id for update;
    if not found or not private.has_division_permission('catalogue.edit', v_off.division_id) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
        using errcode = 'P0001';
    end if;
    if (p ? 'division_id' and private.juuid(p, 'division_id') is distinct from v_off.division_id)
       or (p ? 'product_id' and private.juuid(p, 'product_id') is distinct from v_off.product_id)
       or p ? 'product' then
      raise exception 'MAKOLA_INVALID_INPUT: an offering''s division and product cannot change' using errcode = 'P0001';
    end if;
    v_before := to_jsonb(v_off);
    v_division := v_off.division_id;
    v_product := v_off.product_id;
  else
    v_division := private.juuid(p, 'division_id');
    if v_division is null then
      raise exception 'MAKOLA_INVALID_INPUT: division_id is required' using errcode = 'P0001';
    end if;
    if not private.has_division_permission('catalogue.edit', v_division) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
        using errcode = 'P0001';
    end if;
    if p ? 'product' and p ? 'product_id' then
      raise exception 'MAKOLA_INVALID_INPUT: give product or product_id, not both' using errcode = 'P0001';
    elsif p ? 'product' then
      v_product := private.create_product(p -> 'product', v_division);
    else
      v_product := private.juuid(p, 'product_id');
      if v_product is null or not exists (
        select 1 from public.products where id = v_product and archived_at is null
      ) then
        raise exception 'MAKOLA_INVALID_INPUT: product_id must name a current product' using errcode = 'P0001';
      end if;
      if exists (select 1 from public.division_offerings where division_id = v_division and product_id = v_product) then
        raise exception 'MAKOLA_INVALID_INPUT: this division already offers the product' using errcode = 'P0001';
      end if;
    end if;
    if private.juuid(p, 'tax_category_id') is null then
      raise exception 'MAKOLA_INVALID_INPUT: tax_category_id is required' using errcode = 'P0001';
    end if;
    insert into public.division_offerings (division_id, product_id, status, tax_category_id)
    values (v_division, v_product, 'draft', private.juuid(p, 'tax_category_id'))
    returning * into v_off;
  end if;

  select code into v_division_code from public.divisions where id = v_division;

  -- Plain fields
  update public.division_offerings o set
    available_online = case when p ? 'available_online' then private.jbool(p, 'available_online') else o.available_online end,
    available_pos = case when p ? 'available_pos' then private.jbool(p, 'available_pos') else o.available_pos end,
    display_name = case when p ? 'display_name' then private.jtext(p, 'display_name', 120) else o.display_name end,
    short_description = case when p ? 'short_description' then private.jtext(p, 'short_description', 500)
                             else o.short_description end,
    image_id = case when p ? 'image_id' then private.juuid(p, 'image_id') else o.image_id end,
    tax_category_id = case when p ? 'tax_category_id' then private.juuid(p, 'tax_category_id') else o.tax_category_id end,
    inventory_mode = case when p ? 'inventory_mode' then private.jtext(p, 'inventory_mode', 30)::public.inventory_mode
                          else o.inventory_mode end,
    is_featured = case when p ? 'is_featured' then private.jbool(p, 'is_featured') else o.is_featured end,
    sort_order = case when p ? 'sort_order' then private.jint(p, 'sort_order')::integer else o.sort_order end
  where o.id = v_off.id;

  -- Listing per outlet
  for x in select * from jsonb_array_elements(private.jarray(p, 'outlets', 50)) loop
    update public.offering_locations
    set is_listed = coalesce(private.jbool(x, 'is_listed'), true)
    where offering_id = v_off.id and division_location_id = private.juuid(x, 'division_location_id');
    if not found then
      raise exception 'MAKOLA_INVALID_INPUT: % is not an outlet of this division',
        x ->> 'division_location_id' using errcode = 'P0001';
    end if;
  end loop;

  -- Categories and modifier groups (the list replaces the current set)
  if p ? 'category_ids' then
    select coalesce(array_agg(value::uuid), '{}') into v_ids
    from jsonb_array_elements_text(private.jarray(p, 'category_ids', 50));
    delete from public.category_assignments where offering_id = v_off.id and category_id <> all (v_ids);
    insert into public.category_assignments (category_id, offering_id, sort_order)
    select c, v_off.id, 0 from unnest(v_ids) c on conflict do nothing;
  end if;
  if p ? 'modifier_group_ids' then
    select coalesce(array_agg(value::uuid), '{}') into v_ids
    from jsonb_array_elements_text(private.jarray(p, 'modifier_group_ids', 30));
    delete from public.offering_modifier_groups where offering_id = v_off.id and group_id <> all (v_ids);
    insert into public.offering_modifier_groups (offering_id, group_id, sort_order)
    select v_off.id, g, ord::integer from unnest(v_ids) with ordinality as t(g, ord)
    on conflict (offering_id, group_id) do update set sort_order = excluded.sort_order;
  end if;

  -- Kitchen preparation settings
  if v_division_code = 'kitchen' then
    insert into public.kitchen_offering_settings (offering_id) values (v_off.id) on conflict do nothing;
  end if;
  if p ? 'kitchen' then
    x := p -> 'kitchen';
    if jsonb_typeof(x) <> 'object' then
      raise exception 'MAKOLA_INVALID_INPUT: kitchen must be an object' using errcode = 'P0001';
    end if;
    update public.kitchen_offering_settings k set
      requires_preparation = case when x ? 'requires_preparation' then private.jbool(x, 'requires_preparation')
                                  else k.requires_preparation end,
      prep_minutes = case when x ? 'prep_minutes' then private.jint(x, 'prep_minutes')::integer else k.prep_minutes end,
      prep_station_code = case when x ? 'prep_station_code' then private.jtext(x, 'prep_station_code', 30)
                               else k.prep_station_code end,
      kitchen_name = case when x ? 'kitchen_name' then private.jtext(x, 'kitchen_name', 24) else k.kitchen_name end,
      is_batch_item = case when x ? 'is_batch_item' then private.jbool(x, 'is_batch_item') else k.is_batch_item end,
      allergens = case when x ? 'allergens'
                       then array(select jsonb_array_elements_text(private.jarray(x, 'allergens', 20)))
                       else k.allergens end
    where k.offering_id = v_off.id;
    if not found then
      raise exception 'MAKOLA_INVALID_SCOPE: kitchen settings apply only to Kitchen offerings' using errcode = 'P0001';
    end if;
  end if;

  -- Prices
  for x in select * from jsonb_array_elements(private.jarray(p, 'prices', 100)) loop
    v_variant := private.juuid(x, 'variant_id');
    if v_variant is null then
      select id into v_variant from public.product_variants
      where product_id = v_product and archived_at is null
        and lower(name) = lower(coalesce(private.jtext(x, 'variant_name', 80), 'Regular'));
    end if;
    if v_variant is null then
      raise exception 'MAKOLA_INVALID_INPUT: each price needs variant_id or a known variant_name' using errcode = 'P0001';
    end if;
    v_location := private.juuid(x, 'location_id');
    perform private.require_price_permission(v_division, v_location);
    perform private.set_price(v_off.id, v_variant, v_location, private.jint(x, 'price_cents'),
                              private.jint(x, 'compare_at_cents'),
                              (private.jtext(x, 'effective_from', 40))::timestamptz);
  end loop;

  -- Status last, so a new offering can be created active with its prices in one call
  if p ? 'status' then
    v_status := private.jtext(p, 'status', 20)::public.offering_status;
    if (v_status = 'archived' or v_off.status = 'archived') and v_status is distinct from v_off.status
       and not private.has_division_permission('catalogue.archive', v_division) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required' using errcode = 'P0001';
    end if;
    update public.division_offerings
    set status = v_status,
        archived_at = case when v_status = 'archived' then coalesce(archived_at, now()) end
    where id = v_off.id;
  end if;

  perform private.assert_offering_sellable(v_off.id);

  select * into v_off from public.division_offerings where id = v_off.id;
  perform private.audit(
    case when v_before is null then 'catalogue.offering_created' else 'catalogue.offering_updated' end,
    'division_offering', v_off.id, v_before, to_jsonb(v_off), v_division, null);

  return jsonb_build_object('offering_id', v_off.id, 'product_id', v_product);
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow then
    raise exception 'MAKOLA_INVALID_INPUT: a value has the wrong format (%)', sqlerrm using errcode = 'P0001';
end;
$$;


ALTER FUNCTION "api"."save_offering"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_outlet_hours"("p_division_location_id" "uuid", "p_hours" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
  v_before jsonb;
  v_after jsonb;
begin
  if p_hours is null or jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) > 21 then
    raise exception 'MAKOLA_INVALID_INPUT: give the opening times of the week' using errcode = 'P0001';
  end if;
  if exists (select 1 from jsonb_array_elements(p_hours) e
             where jsonb_typeof(e) <> 'object' or (e ->> 'weekday') is null
                or (e ->> 'weekday') !~ '^[0-6]$') then
    raise exception 'MAKOLA_INVALID_INPUT: every opening time needs a weekday from 0 (Sunday) to 6' using errcode = 'P0001';
  end if;

  -- Each day's ranges are checked on their own (in order, no overlaps, at most three).
  select coalesce(jsonb_agg(jsonb_build_object('weekday', d.day, 'opens_at', private.hhmm(r.opens_at),
                                               'closes_at', private.hhmm(r.closes_at)) order by d.day, r.opens_at),
                  '[]'::jsonb)
  into v_after
  from generate_series(0, 6) d(day)
  cross join lateral private.hour_ranges(coalesce((select jsonb_agg(e - 'weekday') from jsonb_array_elements(p_hours) e
                                                   where (e ->> 'weekday')::integer = d.day), '[]'::jsonb)) r;

  select coalesce(jsonb_agg(jsonb_build_object('weekday', h.weekday, 'opens_at', private.hhmm(h.opens_at),
                                               'closes_at', private.hhmm(h.closes_at)) order by h.weekday, h.opens_at),
                  '[]'::jsonb)
  into v_before from public.division_location_hours h where h.division_location_id = v.id;
  if v_before = v_after then
    return;
  end if;

  delete from public.division_location_hours where division_location_id = v.id;
  insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
  select v.id, (e ->> 'weekday')::smallint, (e ->> 'opens_at')::time, (e ->> 'closes_at')::time
  from jsonb_array_elements(v_after) e;

  perform private.audit('outlet.hours_saved', 'division_location', v.id, jsonb_build_object('hours', v_before),
                        jsonb_build_object('hours', v_after), v.division_id, v.location_id);
end;
$_$;


ALTER FUNCTION "api"."save_outlet_hours"("p_division_location_id" "uuid", "p_hours" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_outlet_ordering"("p_division_location_id" "uuid", "p" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
  v_keys text[] := array['online_ordering_enabled', 'pos_enabled', 'allow_guest_checkout', 'prep_minutes_min',
                         'prep_minutes_max', 'last_order_cutoff_minutes', 'customer_cancel_window_minutes',
                         'collection_deadline_minutes', 'require_payment_before_handover', 'allowed_pos_methods'];
  v_key text;
  v_methods public.fulfillment_method[];
  v_before jsonb;
  v_after jsonb;
begin
  perform private.assert_keys(p, v_keys, 'outlet settings');
  foreach v_key in array v_keys loop
    if not p ? v_key or p -> v_key = 'null'::jsonb then
      raise exception 'MAKOLA_INVALID_INPUT: % is missing', replace(v_key, '_', ' ') using errcode = 'P0001';
    end if;
  end loop;
  foreach v_key in array array['online_ordering_enabled', 'pos_enabled', 'allow_guest_checkout',
                               'require_payment_before_handover'] loop
    if jsonb_typeof(p -> v_key) <> 'boolean' then
      raise exception 'MAKOLA_INVALID_INPUT: % must be on or off', replace(v_key, '_', ' ') using errcode = 'P0001';
    end if;
  end loop;
  foreach v_key in array array['prep_minutes_min', 'prep_minutes_max', 'last_order_cutoff_minutes',
                               'customer_cancel_window_minutes', 'collection_deadline_minutes'] loop
    if jsonb_typeof(p -> v_key) <> 'number' or (p ->> v_key) !~ '^[0-9]+$' then
      raise exception 'MAKOLA_INVALID_INPUT: % must be a whole number of minutes', replace(v_key, '_', ' ')
        using errcode = 'P0001';
    end if;
  end loop;

  if (p ->> 'prep_minutes_min')::numeric not between 0 and 1440
     or (p ->> 'prep_minutes_max')::numeric not between 1 and 1440
     or (p ->> 'prep_minutes_min')::numeric > (p ->> 'prep_minutes_max')::numeric then
    raise exception 'MAKOLA_INVALID_INPUT: the prep estimate runs from 0 to 1440 minutes, shortest first'
      using errcode = 'P0001';
  end if;
  if (p ->> 'last_order_cutoff_minutes')::numeric not between 0 and 240 then
    raise exception 'MAKOLA_INVALID_INPUT: last orders are 0 to 240 minutes before closing' using errcode = 'P0001';
  end if;
  if (p ->> 'customer_cancel_window_minutes')::numeric not between 0 and 120 then
    raise exception 'MAKOLA_INVALID_INPUT: customers can cancel for 0 to 120 minutes' using errcode = 'P0001';
  end if;
  if (p ->> 'collection_deadline_minutes')::numeric not between 15 and 1440 then
    raise exception 'MAKOLA_INVALID_INPUT: a ready order waits 15 to 1440 minutes' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p -> 'allowed_pos_methods') <> 'array'
     or exists (select 1 from jsonb_array_elements(p -> 'allowed_pos_methods') m
                where jsonb_typeof(m) <> 'string' or m #>> '{}' not in ('pickup', 'counter_handover')) then
    raise exception 'MAKOLA_INVALID_INPUT: the till offers pickup and counter handover only' using errcode = 'P0001';
  end if;
  v_methods := array(select distinct (m #>> '{}')::public.fulfillment_method
                     from jsonb_array_elements(p -> 'allowed_pos_methods') m order by 1);
  if cardinality(v_methods) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: choose how the till hands orders over' using errcode = 'P0001';
  end if;
  -- Delivery is not offered here (Q-03); an outlet selling online needs pickup.
  if (p ->> 'online_ordering_enabled')::boolean and not v.pickup_enabled and not v.delivery_enabled then
    raise exception 'MAKOLA_INVALID_INPUT: online ordering needs pickup' using errcode = 'P0001';
  end if;

  v_before := jsonb_build_object(
    'online_ordering_enabled', v.online_ordering_enabled, 'pos_enabled', v.pos_enabled,
    'allow_guest_checkout', v.allow_guest_checkout, 'prep_minutes_min', v.prep_minutes_min,
    'prep_minutes_max', v.prep_minutes_max, 'last_order_cutoff_minutes', v.last_order_cutoff_minutes,
    'customer_cancel_window_minutes', v.customer_cancel_window_minutes,
    'collection_deadline_minutes', v.collection_deadline_minutes,
    'require_payment_before_handover', v.require_payment_before_handover,
    'allowed_pos_methods', to_jsonb(v.allowed_pos_methods));
  v_after := jsonb_build_object(
    'online_ordering_enabled', (p ->> 'online_ordering_enabled')::boolean,
    'pos_enabled', (p ->> 'pos_enabled')::boolean,
    'allow_guest_checkout', (p ->> 'allow_guest_checkout')::boolean,
    'prep_minutes_min', (p ->> 'prep_minutes_min')::integer,
    'prep_minutes_max', (p ->> 'prep_minutes_max')::integer,
    'last_order_cutoff_minutes', (p ->> 'last_order_cutoff_minutes')::integer,
    'customer_cancel_window_minutes', (p ->> 'customer_cancel_window_minutes')::integer,
    'collection_deadline_minutes', (p ->> 'collection_deadline_minutes')::integer,
    'require_payment_before_handover', (p ->> 'require_payment_before_handover')::boolean,
    'allowed_pos_methods', to_jsonb(v_methods));
  if v_before = v_after then
    return;
  end if;

  update public.division_locations
  set online_ordering_enabled = (v_after ->> 'online_ordering_enabled')::boolean,
      pos_enabled = (v_after ->> 'pos_enabled')::boolean,
      allow_guest_checkout = (v_after ->> 'allow_guest_checkout')::boolean,
      prep_minutes_min = (v_after ->> 'prep_minutes_min')::integer,
      prep_minutes_max = (v_after ->> 'prep_minutes_max')::integer,
      last_order_cutoff_minutes = (v_after ->> 'last_order_cutoff_minutes')::integer,
      customer_cancel_window_minutes = (v_after ->> 'customer_cancel_window_minutes')::integer,
      collection_deadline_minutes = (v_after ->> 'collection_deadline_minutes')::integer,
      require_payment_before_handover = (v_after ->> 'require_payment_before_handover')::boolean,
      allowed_pos_methods = v_methods
  where id = v.id;

  perform private.audit('outlet.ordering_saved', 'division_location', v.id, v_before, v_after,
                        v.division_id, v.location_id);
end;
$_$;


ALTER FUNCTION "api"."save_outlet_ordering"("p_division_location_id" "uuid", "p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_product"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_product public.products;
  v_divisions uuid[];
  v_d uuid;
  v_slug text;
begin
  if jsonb_typeof(p) is distinct from 'object' or v_id is null then
    raise exception 'MAKOLA_INVALID_INPUT: id is required' using errcode = 'P0001';
  end if;
  select * into v_product from public.products where id = v_id for update;
  if not found then
    raise exception 'MAKOLA_FORBIDDEN: product not found or not editable' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(distinct o.division_id), '{}') into v_divisions
  from public.division_offerings o where o.product_id = v_id and o.archived_at is null;

  if cardinality(v_divisions) = 0 then
    if not private.has_division_permission('catalogue.edit', v_product.created_by_division_id) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required' using errcode = 'P0001';
    end if;
  elsif cardinality(v_divisions) = 1 then
    if not private.has_division_permission('catalogue.edit', v_divisions[1]) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.edit is required at every outlet of the division'
        using errcode = 'P0001';
    end if;
  else
    foreach v_d in array v_divisions loop
      if not private.has_division_permission('catalogue.shared.edit', v_d) then
        raise exception 'MAKOLA_FORBIDDEN: catalogue.shared.edit is required for every division offering this product'
          using errcode = 'P0001';
      end if;
    end loop;
  end if;

  if p ? 'archived' and private.jbool(p, 'archived') is distinct from (v_product.archived_at is not null) then
    foreach v_d in array v_divisions loop
      if not private.has_division_permission('catalogue.archive', v_d) then
        raise exception 'MAKOLA_FORBIDDEN: catalogue.archive is required' using errcode = 'P0001';
      end if;
    end loop;
  end if;

  if p ? 'slug' then
    v_slug := private.slugify(private.jtext(p, 'slug', 90));
    if v_slug is null then
      raise exception 'MAKOLA_INVALID_INPUT: slug needs a letter or digit' using errcode = 'P0001';
    end if;
  end if;

  update public.products pr set
    name = case when p ? 'name' then coalesce(private.jtext(p, 'name', 120), pr.name) else pr.name end,
    slug = coalesce(v_slug, pr.slug),
    description = case when p ? 'description' then private.jtext(p, 'description', 2000) else pr.description end,
    kind = case when p ? 'kind' then private.jtext(p, 'kind', 20)::public.product_kind else pr.kind end,
    brand = case when p ? 'brand' then private.jtext(p, 'brand', 80) else pr.brand end,
    archived_at = case when p ? 'archived'
                       then case when private.jbool(p, 'archived') then coalesce(pr.archived_at, now()) end
                       else pr.archived_at end
  where pr.id = v_id;

  if p ? 'variants' then
    perform private.save_variants(v_id, private.jarray(p, 'variants', 50));
  end if;

  perform private.audit('catalogue.product_updated', 'product', v_id, to_jsonb(v_product),
    (select to_jsonb(x) from public.products x where x.id = v_id), null, null);
  return jsonb_build_object('product_id', v_id);
exception
  when invalid_text_representation then
    raise exception 'MAKOLA_INVALID_INPUT: a value has the wrong format (%)', sqlerrm using errcode = 'P0001';
  when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: that slug, SKU, barcode or variant name is already used' using errcode = 'P0001';
end;
$$;


ALTER FUNCTION "api"."save_product"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_promo_code"("p" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_id uuid := private.juuid(p, 'id');
  v_before public.promo_codes;
  v_division uuid;
  v_code text := upper(btrim(private.jtext(p, 'code', 40)));
  v_amount record;
  v_dates record;
  v_min bigint := coalesce(private.jint(p, 'min_order_cents'), 0);
  v_max bigint := private.jint(p, 'max_uses');
  v_per bigint := private.jint(p, 'uses_per_customer');
begin
  perform private.assert_keys(p, array['id', 'division_id', 'code', 'kind', 'value', 'min_order_cents', 'max_uses',
                                       'uses_per_customer', 'starts_at', 'ends_at', 'is_active'], 'a promo code');
  if v_id is not null then
    select * into v_before from public.promo_codes where id = v_id and archived_at is null;
    if v_before.id is null then
      raise exception 'MAKOLA_NOT_FOUND: promo code not found' using errcode = 'P0001';
    end if;
    v_division := v_before.division_id;
  else
    v_division := private.juuid(p, 'division_id');
  end if;
  perform private.require_promotions(v_division, 'promotions.manage');
  if v_code is null or v_code !~ '^[A-Z0-9]{4,20}$' then
    raise exception 'MAKOLA_INVALID_INPUT: a code is 4–20 letters and numbers' using errcode = 'P0001';
  end if;
  select * into v_amount from private.promotion_amount(p);
  select * into v_dates from private.promotion_dates(p);
  if v_min not between 0 and 1000000 then
    raise exception 'MAKOLA_INVALID_INPUT: the minimum order is $0–$10,000' using errcode = 'P0001';
  end if;
  if v_max is not null and v_max not between 1 and 100000 then
    raise exception 'MAKOLA_INVALID_INPUT: total uses are 1–100,000, or no limit' using errcode = 'P0001';
  end if;
  if v_per is not null and v_per not between 1 and 100 then
    raise exception 'MAKOLA_INVALID_INPUT: uses per customer are 1–100, or no limit' using errcode = 'P0001';
  end if;
  -- Once a code is on an order its code and saving are fixed: receipts and reports name it.
  if v_before.id is not null and exists (select 1 from public.order_savings s where s.promo_code_id = v_id)
     and (v_before.code::text <> v_code or v_before.kind <> v_amount.kind or v_before.value <> v_amount.value) then
    raise exception 'MAKOLA_INVALID_INPUT: this code has been used, so its code and saving stay as they are; end it and make a new one'
      using errcode = 'P0001';
  end if;

  begin
    if v_id is null then
      insert into public.promo_codes (division_id, code, kind, value, min_order_cents, max_uses, uses_per_customer,
                                      starts_at, ends_at, is_active, created_by)
      values (v_division, v_code, v_amount.kind, v_amount.value, v_min, v_max, v_per, v_dates.starts_at,
              v_dates.ends_at, coalesce(private.jbool(p, 'is_active'), true), private.my_staff_id())
      returning id into v_id;
    else
      update public.promo_codes
      set code = v_code, kind = v_amount.kind, value = v_amount.value, min_order_cents = v_min, max_uses = v_max,
          uses_per_customer = v_per, starts_at = v_dates.starts_at, ends_at = v_dates.ends_at,
          is_active = coalesce(private.jbool(p, 'is_active'), is_active), updated_at = now()
      where id = v_id;
    end if;
  exception when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: % is already a code; pick another', v_code using errcode = 'P0001';
  end;

  perform private.audit(case when v_before.id is null then 'promotion.code.create' else 'promotion.code.update' end,
                        'promo_code', v_id, to_jsonb(v_before),
                        (select to_jsonb(c) from public.promo_codes c where c.id = v_id), v_division);
  return v_id;
end;
$_$;


ALTER FUNCTION "api"."save_promo_code"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_reward_program"("p_division_id" "uuid", "p" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_before public.reward_programs;
  v_rate bigint := private.jint(p, 'points_per_dollar');
  v_points bigint := private.jint(p, 'reward_points');
  v_value bigint := private.jint(p, 'reward_value_cents');
  v_active boolean := private.jbool(p, 'is_active');
begin
  perform private.require_promotions(p_division_id, 'promotions.manage');
  perform private.assert_keys(p, array['is_active', 'points_per_dollar', 'reward_points', 'reward_value_cents'],
                              'a rewards programme');
  if v_active is null or v_rate is null or v_rate not between 1 and 100 then
    raise exception 'MAKOLA_INVALID_INPUT: customers earn 1–100 points per $1' using errcode = 'P0001';
  end if;
  if v_points is null or v_points not between 10 and 100000 then
    raise exception 'MAKOLA_INVALID_INPUT: a reward costs 10–100,000 points' using errcode = 'P0001';
  end if;
  if v_value is null or v_value not between 50 and 100000 then
    raise exception 'MAKOLA_INVALID_INPUT: a reward is $0.50–$1,000 off' using errcode = 'P0001';
  end if;
  select * into v_before from public.reward_programs where division_id = p_division_id for update;
  update public.reward_programs
  set is_active = v_active, points_per_dollar = v_rate, reward_points = v_points, reward_value_cents = v_value,
      updated_by = private.my_staff_id(), updated_at = now()
  where division_id = p_division_id;
  perform private.audit('promotion.rewards.update', 'reward_program', v_before.id, to_jsonb(v_before),
                        (select to_jsonb(r) from public.reward_programs r where r.division_id = p_division_id),
                        p_division_id);
end;
$_$;


ALTER FUNCTION "api"."save_reward_program"("p_division_id" "uuid", "p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_permission_keys" "text"[]) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  r public.roles;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_keys text[];
  v_before text[];
  v_scope public.role_scope;
  v_base text;
  v_key text;
  v_n integer := 1;
begin
  perform private.require_staff_admin();
  if p_role_id is not null then
    r := private.custom_role(p_role_id);
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'MAKOLA_INVALID_INPUT: a role name has 1 to 80 characters' using errcode = 'P0001';
  end if;
  if char_length(v_description) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: a description has up to 300 characters' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.roles x where lower(x.name) = lower(v_name) and x.archived_at is null
                                            and x.id is distinct from p_role_id) then
    raise exception 'MAKOLA_INVALID_INPUT: another role has that name' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(p_permission_keys), 0) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: choose at least one permission' using errcode = 'P0001';
  end if;
  if exists (select 1 from unnest(p_permission_keys) k
             where not exists (select 1 from public.permissions p where p.key = k)) then
    raise exception 'MAKOLA_INVALID_INPUT: unknown permission' using errcode = 'P0001';
  end if;
  v_keys := private.with_needed_permissions(p_permission_keys);
  if exists (select 1 from public.permissions p where p.key = any (v_keys) and p.admin_only) then
    raise exception 'MAKOLA_INVALID_INPUT: only the admin role has that permission' using errcode = 'P0001';
  end if;
  -- A permission that covers every division counts only without one, so the role takes none.
  v_scope := case when exists (select 1 from public.permissions p where p.key = any (v_keys) and p.cross_division)
                  then 'platform'::public.role_scope else 'any'::public.role_scope end;

  if p_role_id is null then
    v_base := left(btrim(regexp_replace(lower(v_name), '[^a-z0-9]+', '_', 'g'), '_'), 32);
    if v_base !~ '^[a-z]' or v_base = 'none' then
      v_base := left('role_' || v_base, 32);
    end if;
    v_key := v_base;
    while exists (select 1 from public.roles where key = v_key) loop
      v_n := v_n + 1;
      v_key := v_base || '_' || v_n;
    end loop;
    insert into public.roles (key, name, description, scope, is_system)
    values (v_key, v_name, v_description, v_scope, false)
    returning * into r;
    insert into public.role_permissions (role_id, permission_key) select r.id, k from unnest(v_keys) k;
    perform private.audit('role.created', 'role', r.id, null, jsonb_build_object(
      'name', v_name, 'description', v_description, 'permissions', (select jsonb_agg(k order by k) from unnest(v_keys) k)));
    return r.id;
  end if;

  if v_scope = 'platform' and exists (select 1 from public.staff_role_assignments a
                                      where a.role_id = r.id and a.revoked_at is null and a.division_id is not null) then
    raise exception 'MAKOLA_INVALID_INPUT: someone has this role in one division, and "See whole orders across divisions" covers them all'
      using errcode = 'P0001';
  end if;
  select coalesce(array_agg(permission_key order by permission_key), '{}') into v_before
  from public.role_permissions where role_id = r.id;
  if r.name = v_name and r.description is not distinct from v_description
     and v_before <@ v_keys and v_keys <@ v_before then
    return r.id;
  end if;
  update public.roles set name = v_name, description = v_description, scope = v_scope where id = r.id;
  delete from public.role_permissions where role_id = r.id and permission_key <> all (v_keys);
  insert into public.role_permissions (role_id, permission_key)
  select r.id, k from unnest(v_keys) k where k <> all (v_before);
  perform private.audit('role.updated', 'role', r.id,
    jsonb_build_object('name', r.name, 'description', r.description, 'permissions', to_jsonb(v_before)),
    jsonb_build_object('name', v_name, 'description', v_description,
                       'permissions', (select jsonb_agg(k order by k) from unnest(v_keys) k)));
  return r.id;
end;
$$;


ALTER FUNCTION "api"."save_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_permission_keys" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_special_day"("p_division_location_id" "uuid", "p_date" "date", "p_closed" boolean, "p_hours" "jsonb", "p_note" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations := private.require_outlet_settings_editor(p_division_location_id);
  v_today date;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_before jsonb;
begin
  select (now() at time zone l.timezone)::date into v_today from public.locations l where l.id = v.location_id;
  if p_date is null or p_date < v_today or p_date > v_today + 366 then
    raise exception 'MAKOLA_INVALID_INPUT: choose a date from today to a year ahead' using errcode = 'P0001';
  end if;
  if p_closed is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose closed or open' using errcode = 'P0001';
  end if;
  if char_length(v_note) > 120 then
    raise exception 'MAKOLA_INVALID_INPUT: keep the note to 120 characters' using errcode = 'P0001';
  end if;
  if not p_closed and (p_hours is null or jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) = 0) then
    raise exception 'MAKOLA_INVALID_INPUT: give the opening times of that day' using errcode = 'P0001';
  end if;

  select jsonb_agg(jsonb_build_object('is_closed', s.is_closed, 'opens_at', private.hhmm(s.opens_at),
                                      'closes_at', private.hhmm(s.closes_at), 'note', s.note) order by s.opens_at)
  into v_before
  from public.division_location_special_hours s where s.division_location_id = v.id and s.date = p_date;

  delete from public.division_location_special_hours where division_location_id = v.id and date = p_date;
  if p_closed then
    insert into public.division_location_special_hours (division_location_id, date, is_closed, note)
    values (v.id, p_date, true, v_note);
  else
    insert into public.division_location_special_hours (division_location_id, date, is_closed, opens_at, closes_at, note)
    select v.id, p_date, false, r.opens_at, r.closes_at, v_note from private.hour_ranges(p_hours) r;
  end if;

  perform private.audit('outlet.special_day_saved', 'division_location', v.id,
    case when v_before is null then null else jsonb_build_object('date', p_date, 'rows', v_before) end,
    jsonb_build_object('date', p_date, 'closed', p_closed, 'hours', case when p_closed then null else p_hours end,
                       'note', v_note),
    v.division_id, v.location_id);
end;
$$;


ALTER FUNCTION "api"."save_special_day"("p_division_location_id" "uuid", "p_date" "date", "p_closed" boolean, "p_hours" "jsonb", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_staff_details"("p_staff_member_id" "uuid", "p_details" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.staff_members;
  v_name text;
  v_changed text[];
begin
  perform private.require_staff_admin();
  select * into v from public.staff_members where id = p_staff_member_id for update;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such staff member' using errcode = 'P0001';
  end if;
  v_changed := private.put_staff_details(v.id, private.clean_staff_details(p_details));
  select display_name into v_name from public.staff_members where id = v.id;
  if v_name <> v.display_name then
    perform private.audit('staff.renamed', 'staff_member', v.id, jsonb_build_object('display_name', v.display_name),
                          jsonb_build_object('display_name', v_name));
  end if;
  v_changed := array_remove(array_remove(v_changed, 'first_name'), 'last_name');
  if cardinality(v_changed) > 0 then
    perform private.audit('staff.details_changed', 'staff_member', v.id, null,
                          jsonb_build_object('changed', replace(array_to_string(v_changed, ', '), '_', ' ')));
  end if;
end;
$$;


ALTER FUNCTION "api"."save_staff_details"("p_staff_member_id" "uuid", "p_details" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."save_till_registration"("p_location_id" "uuid", "p_required" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.locations;
begin
  if not private.can_edit_location(p_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: this setting needs settings.edit at every outlet of the location'
      using errcode = 'P0001';
  end if;
  if p_required is null then
    raise exception 'MAKOLA_INVALID_INPUT: choose whether tills must be registered' using errcode = 'P0001';
  end if;
  select * into v from public.locations where id = p_location_id for update;
  if v.require_registered_pos_terminal = p_required then
    return;
  end if;
  update public.locations set require_registered_pos_terminal = p_required where id = v.id;
  perform private.audit('location.till_registration_saved', 'location', v.id,
    jsonb_build_object('require_registered_pos_terminal', v.require_registered_pos_terminal),
    jsonb_build_object('require_registered_pos_terminal', p_required), null, v.id);
end;
$$;


ALTER FUNCTION "api"."save_till_registration"("p_location_id" "uuid", "p_required" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."sell_at_counter"("p_order" "jsonb", "p_method" "public"."payment_method", "p_received_cents" bigint DEFAULT NULL::bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order_id uuid;
  v_due bigint;
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  if private.jtext(p_order, 'channel', 10) is distinct from 'pos'
     or private.jtext(p_order, 'origin_app', 20) is distinct from 'pos' then
    raise exception 'MAKOLA_INVALID_INPUT: only a walk-in sale is paid as it is made' using errcode = 'P0001';
  end if;
  if private.jint(p_order, 'expected_total_cents') is null then
    raise exception 'MAKOLA_INVALID_INPUT: expected_total_cents is required' using errcode = 'P0001';
  end if;
  if p_method is null or p_method not in ('cash', 'card_present') then
    raise exception 'MAKOLA_INVALID_INPUT: counter payments are cash or card_present' using errcode = 'P0001';
  end if;

  v_order_id := (api.place_order(p_order) ->> 'order_id')::uuid;

  -- A retry finds the payment of the first try, whatever has happened to it since.
  if not exists (select 1 from public.payments
                 where order_id = v_order_id and method in ('cash', 'card_present')) then
    v_due := private.order_due_cents(v_order_id);
    -- Nothing is owed when a code or points covered the whole sale.
    if v_due > 0 then
      perform api.record_counter_payment(v_order_id, p_method, v_due, p_received_cents);
    end if;
  end if;

  return private.pos_order_json(v_order_id);
end;
$$;


ALTER FUNCTION "api"."sell_at_counter"("p_order" "jsonb", "p_method" "public"."payment_method", "p_received_cents" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."set_default_workspace"("p_staff_member_id" "uuid", "p_workspace_key" "text", "p_division_id" "uuid" DEFAULT NULL::"uuid", "p_location_id" "uuid" DEFAULT NULL::"uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_before jsonb;
  v_outlet uuid;
begin
  perform private.require_staff_admin();
  if not exists (select 1 from public.staff_members where id = p_staff_member_id and status <> 'deactivated') then
    raise exception 'MAKOLA_NOT_FOUND: no such staff member' using errcode = 'P0001';
  end if;

  if p_workspace_key is not null then
    if not exists (
      select 1 from private.staff_workspace_instances(p_staff_member_id, true) i
      where i.workspace_key = p_workspace_key
        and i.division_id is not distinct from p_division_id
        and i.location_id is not distinct from p_location_id
    ) then
      raise exception 'MAKOLA_INVALID_INPUT: the employee is not authorized for that workspace'
        using errcode = 'P0001';
    end if;

    -- The chosen instance must also lie within the caller's own staff.manage scope.
    select dl.id into v_outlet from public.division_locations dl
    where dl.division_id = p_division_id and dl.location_id = p_location_id;
    if not (
      private.has_platform_permission('staff.manage')
      or (v_outlet is not null and v_outlet = any (private.my_outlets('staff.manage')))
      or (p_division_id is null and p_location_id is not null
          and p_location_id = any (private.my_locations('staff.manage')))
    ) then
      raise exception 'MAKOLA_FORBIDDEN: workspace outside your staff.manage scope' using errcode = 'P0001';
    end if;
  end if;

  select jsonb_build_object('key', default_workspace_key, 'division_id', default_division_id,
                            'location_id', default_location_id)
  into v_before from public.staff_members where id = p_staff_member_id;

  update public.staff_members
  set default_workspace_key = p_workspace_key,
      default_division_id = case when p_workspace_key is null then null else p_division_id end,
      default_location_id = case when p_workspace_key is null then null else p_location_id end
  where id = p_staff_member_id;

  perform private.audit('staff.default_workspace_set', 'staff_member', p_staff_member_id, v_before,
                        jsonb_build_object('key', p_workspace_key, 'division_id', p_division_id,
                                           'location_id', p_location_id),
                        p_division_id, p_location_id);
end;
$$;


ALTER FUNCTION "api"."set_default_workspace"("p_staff_member_id" "uuid", "p_workspace_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."set_kds_kiosk"("p_device_id" "uuid", "p_kiosk" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices := private.device_row(p_device_id);
begin
  perform private.require_display_manager(v.location_id, v.division_location_id, v.kind);
  if v.kind <> 'kds_display' or p_kiosk is null then
    raise exception 'MAKOLA_INVALID_INPUT: kiosk mode is a Kitchen display setting' using errcode = 'P0001';
  end if;
  update public.kds_screens set kiosk = p_kiosk where device_id = v.id;
  perform realtime.send(jsonb_build_object('kind', 'board_changed'), 'signal', 'sig:' || v.signal_topic, false);
  perform private.audit('device.kiosk_set', 'device', v.id, null, jsonb_build_object('kiosk', p_kiosk), null,
                        v.location_id);
end;
$$;


ALTER FUNCTION "api"."set_kds_kiosk"("p_device_id" "uuid", "p_kiosk" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."set_low_stock"("p" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_item record;
  v_at numeric;
  v_before public.inventory_levels;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'low_stock_at'], 'a low-stock line');
  select * into v_item from private.stock_item(v_outlet, v_variant, 'inventory.adjust');
  if jsonb_typeof(p -> 'low_stock_at') is distinct from 'null' and p ? 'low_stock_at' then
    v_at := private.stock_quantity(p, 'low_stock_at', 'the low-stock line');
    if v_at < 0 then
      raise exception 'MAKOLA_INVALID_INPUT: the low-stock line is 0 or more' using errcode = 'P0001';
    end if;
  end if;
  v_before := private.lock_level(v_item.inventory_location_id, v_variant);
  update public.inventory_levels set low_stock_at = v_at
  where inventory_location_id = v_item.inventory_location_id and variant_id = v_variant;
  perform private.audit('inventory.low_stock_set', 'inventory_level', v_variant,
                        jsonb_build_object('low_stock_at', v_before.low_stock_at),
                        jsonb_build_object('item', v_item.name, 'low_stock_at', v_at),
                        v_item.division_id, v_item.location_id);
end;
$$;


ALTER FUNCTION "api"."set_low_stock"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."set_modifier_option_available"("p_option_id" "uuid", "p_available" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_option public.modifier_options;
  v_division uuid;
begin
  select o.* into v_option from public.modifier_options o where o.id = p_option_id and o.archived_at is null;
  if not found or p_available is null then
    raise exception 'MAKOLA_NOT_FOUND: no such option' using errcode = 'P0001';
  end if;
  select division_id into v_division from public.modifier_groups where id = v_option.group_id;
  if not (v_division = any ((select private.my_divisions('catalogue.availability'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.availability is required' using errcode = 'P0001';
  end if;
  update public.modifier_options set is_available = p_available where id = v_option.id;
  perform private.audit('catalogue.option_availability', 'modifier_option', v_option.id,
    jsonb_build_object('is_available', v_option.is_available), jsonb_build_object('is_available', p_available),
    v_division, null);
end;
$$;


ALTER FUNCTION "api"."set_modifier_option_available"("p_option_id" "uuid", "p_available" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."set_offering_availability"("p_offering_id" "uuid", "p_division_location_id" "uuid", "p_available" boolean, "p_until" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_old public.outlet_availability;
begin
  if not private.has_permission('catalogue.availability', p_division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.availability is required at this outlet' using errcode = 'P0001';
  end if;
  if p_available is null then
    raise exception 'MAKOLA_INVALID_INPUT: available must be true or false' using errcode = 'P0001';
  end if;
  if not p_available and p_until is not null and p_until <= now() then
    raise exception 'MAKOLA_INVALID_INPUT: the restore time must be in the future' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.offering_locations
                 where offering_id = p_offering_id and division_location_id = p_division_location_id) then
    raise exception 'MAKOLA_INVALID_INPUT: the offering is not set up at this outlet' using errcode = 'P0001';
  end if;

  select * into v_old from public.outlet_availability
  where division_location_id = p_division_location_id and offering_id = p_offering_id and variant_id is null
  for update;

  insert into public.outlet_availability (division_location_id, offering_id, is_available, unavailable_until)
  values (p_division_location_id, p_offering_id, p_available, case when p_available then null else p_until end)
  on conflict on constraint outlet_availability_key do update
    set is_available = excluded.is_available, unavailable_until = excluded.unavailable_until;

  perform private.audit('catalogue.availability_changed', 'division_offering', p_offering_id,
    jsonb_build_object('is_available', coalesce(v_old.is_available, true),
                       'unavailable_until', v_old.unavailable_until),
    jsonb_build_object('is_available', p_available, 'unavailable_until', p_until,
                       'division_location_id', p_division_location_id),
    (select division_id from public.division_locations where id = p_division_location_id),
    (select location_id from public.division_locations where id = p_division_location_id));
end;
$$;


ALTER FUNCTION "api"."set_offering_availability"("p_offering_id" "uuid", "p_division_location_id" "uuid", "p_available" boolean, "p_until" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."set_offering_price"("p_offering_id" "uuid", "p_variant_id" "uuid", "p_price_cents" bigint, "p_location_id" "uuid" DEFAULT NULL::"uuid", "p_effective_from" timestamp with time zone DEFAULT NULL::timestamp with time zone, "p_compare_at_cents" bigint DEFAULT NULL::bigint) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_off public.division_offerings;
  v_old public.offering_prices;
  v_new uuid;
begin
  select * into v_off from public.division_offerings where id = p_offering_id;
  if not found then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.price is required' using errcode = 'P0001';
  end if;
  perform private.require_price_permission(v_off.division_id, p_location_id);

  select * into v_old from public.offering_prices x
  where x.offering_id = p_offering_id and x.variant_id = p_variant_id
    and x.location_id is not distinct from p_location_id
    and x.effective @> coalesce(p_effective_from, now());

  v_new := private.set_price(p_offering_id, p_variant_id, p_location_id, p_price_cents,
                             p_compare_at_cents, p_effective_from);

  perform private.audit('catalogue.price_changed', 'offering_price', v_new,
    case when v_old.id is null then null
         else jsonb_build_object('price_cents', v_old.price_cents, 'offering_price_id', v_old.id) end,
    jsonb_build_object('price_cents', p_price_cents, 'variant_id', p_variant_id, 'location_id', p_location_id,
                       'effective_from', coalesce(p_effective_from, now())),
    v_off.division_id, p_location_id);
  return v_new;
end;
$$;


ALTER FUNCTION "api"."set_offering_price"("p_offering_id" "uuid", "p_variant_id" "uuid", "p_price_cents" bigint, "p_location_id" "uuid", "p_effective_from" timestamp with time zone, "p_compare_at_cents" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."set_promotion_active"("p_kind" "text", "p_id" "uuid", "p_active" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_row record;
begin
  select * into v_row from private.promotion_row(p_kind, p_id);
  if v_row.division_id is null then
    raise exception 'MAKOLA_NOT_FOUND: not found' using errcode = 'P0001';
  end if;
  perform private.require_promotions(v_row.division_id, 'promotions.manage');
  if p_active is null then
    raise exception 'MAKOLA_INVALID_INPUT: on or off?' using errcode = 'P0001';
  end if;
  if p_kind = 'offer' then
    update public.offers set is_active = p_active, updated_at = now() where id = p_id;
  elsif p_kind = 'code' then
    update public.promo_codes set is_active = p_active, updated_at = now() where id = p_id;
  else
    update public.promo_banners set is_active = p_active, updated_at = now() where id = p_id;
    perform private.assert_banner_room(v_row.division_id);
  end if;
  perform private.audit('promotion.' || p_kind || case when p_active then '.on' else '.off' end,
                        v_row.entity_type, p_id, v_row.row_data, null, v_row.division_id);
end;
$$;


ALTER FUNCTION "api"."set_promotion_active"("p_kind" "text", "p_id" "uuid", "p_active" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."set_staff_status"("p_staff_member_id" "uuid", "p_status" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.staff_members;
begin
  perform private.require_staff_admin();
  v := private.staff_target(p_staff_member_id);
  if p_status not in ('active', 'suspended', 'deactivated') then
    raise exception 'MAKOLA_INVALID_INPUT: status is active, suspended or deactivated' using errcode = 'P0001';
  end if;
  if v.status = 'deactivated' then
    raise exception 'MAKOLA_INVALID_INPUT: a deactivated account stays deactivated' using errcode = 'P0001';
  end if;
  if p_status = 'active' and v.status <> 'suspended' then
    raise exception 'MAKOLA_INVALID_INPUT: only a suspended account can be reactivated' using errcode = 'P0001';
  end if;
  if p_status = v.status::text then
    return;
  end if;
  if p_status in ('suspended', 'deactivated') and private.is_last_platform_admin(v.id) then
    raise exception 'MAKOLA_INVALID_INPUT: this is the last admin; make someone else an admin first'
      using errcode = 'P0001';
  end if;

  update public.staff_members
  set status = p_status::public.staff_status,
      default_workspace_key = case when p_status = 'deactivated' then null else default_workspace_key end,
      default_division_id = case when p_status = 'deactivated' then null else default_division_id end,
      default_location_id = case when p_status = 'deactivated' then null else default_location_id end
  where id = v.id;
  if p_status in ('suspended', 'deactivated') then
    perform private.end_staff_sessions(v.id, p_status);
  end if;
  -- Leaving is final: roles and one-off permissions end too (history stays).
  if p_status = 'deactivated' then
    update public.staff_role_assignments set revoked_at = now(), revoked_by = private.my_staff_id()
    where staff_member_id = v.id and revoked_at is null;
    update public.staff_permission_grants set revoked_at = now(), revoked_by = private.my_staff_id()
    where staff_member_id = v.id and revoked_at is null;
  end if;
  perform private.audit('staff.' || case p_status when 'active' then 'reactivated' else p_status end,
                        'staff_member', v.id, jsonb_build_object('status', v.status),
                        jsonb_build_object('status', p_status));
end;
$$;


ALTER FUNCTION "api"."set_staff_status"("p_staff_member_id" "uuid", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."set_tax_rate"("p_tax_category_id" "uuid", "p_rate_bps" integer, "p_confirmed" boolean, "p_note" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_location uuid;
  c public.tax_categories;
  cur public.tax_rates;
  v_note text := nullif(btrim(p_note), '');
  v_now timestamptz := now();
  v_until timestamptz;
  v_id uuid;
  v_before jsonb;
  v_after jsonb;
begin
  perform private.require_tax_admin();
  if p_rate_bps is null or p_rate_bps < 0 or p_rate_bps > 10000 then
    raise exception 'MAKOLA_INVALID_INPUT: enter a rate from 0%% to 100%%' using errcode = 'P0001';
  end if;
  if p_confirmed is null then
    raise exception 'MAKOLA_INVALID_INPUT: say whether the rate is confirmed' using errcode = 'P0001';
  end if;
  if char_length(v_note) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: keep the note to 300 characters' using errcode = 'P0001';
  end if;
  v_location := private.tax_location_id();
  -- The category row is the lock: two changes to one category wait for each other.
  select * into c from public.tax_categories where id = p_tax_category_id for update;
  if c.id is null or v_location is null then
    raise exception 'MAKOLA_NOT_FOUND: no such tax category' using errcode = 'P0001';
  end if;

  select * into cur from public.tax_rates tr
  where tr.location_id = v_location and tr.tax_category_id = c.id and tr.effective @> v_now;
  v_after := jsonb_build_object('tax_category', c.code, 'rate_bps', p_rate_bps, 'is_confirmed', p_confirmed,
                                'note', v_note);
  if cur.id is not null then
    v_before := jsonb_build_object('rate_bps', cur.rate_bps, 'is_confirmed', cur.is_confirmed, 'note', cur.note);
  end if;

  if cur.id is not null and cur.rate_bps = p_rate_bps then
    if cur.is_confirmed = p_confirmed and cur.note is not distinct from v_note then
      return;
    end if;
    update public.tax_rates set is_confirmed = p_confirmed, note = v_note where id = cur.id;
    perform private.audit('tax.rate_confirmed', 'tax_rate', cur.id, v_before, v_after, null, v_location);
    return;
  end if;

  if cur.id is not null and lower(cur.effective) >= v_now then
    -- A rate that started at this very moment has no past to keep.
    update public.tax_rates set rate_bps = p_rate_bps, is_confirmed = p_confirmed, note = v_note where id = cur.id;
    v_id := cur.id;
  else
    if cur.id is not null then
      -- The new row keeps the end of the row it replaces (a rate scheduled to follow stays).
      v_until := upper(cur.effective);
      update public.tax_rates set effective = tstzrange(lower(cur.effective), v_now, '[)') where id = cur.id;
    else
      select min(lower(tr.effective)) into v_until from public.tax_rates tr
      where tr.location_id = v_location and tr.tax_category_id = c.id and lower(tr.effective) > v_now;
    end if;
    insert into public.tax_rates (location_id, tax_category_id, rate_bps, effective, is_confirmed, note)
    values (v_location, c.id, p_rate_bps, tstzrange(v_now, v_until, '[)'), p_confirmed, v_note)
    returning id into v_id;
  end if;
  perform private.audit('tax.rate_changed', 'tax_rate', v_id, v_before, v_after, null, v_location);
end;
$$;


ALTER FUNCTION "api"."set_tax_rate"("p_tax_category_id" "uuid", "p_rate_bps" integer, "p_confirmed" boolean, "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."staff_customer"("p_customer_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.customers;
  v_outlets uuid[];
  v_ids uuid[];
  v_me uuid := private.my_staff_id();
begin
  perform private.require_customer_viewer();
  select * into v from public.customers where id = p_customer_id;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such customer' using errcode = 'P0001';
  end if;
  if v.merged_into_id is not null then
    return jsonb_build_object('merged_into', v.merged_into_id);
  end if;
  v_outlets := private.my_outlets('orders.view');
  select array_agg(c.id) into v_ids from public.customers c where c.id = v.id or c.merged_into_id = v.id;

  return jsonb_build_object(
    'id', v.id,
    'name', v.full_name,
    'email', v.email,
    'phone', v.phone_e164,
    'has_account', v.auth_user_id is not null,
    'created_via', v.created_via,
    'created_at', v.created_at,
    'guest_records', cardinality(v_ids) - 1,
    'blocked_at', v.blocked_at,
    'blocked_reason', v.blocked_reason,
    'blocked_by', case when v.blocked_at is not null then (
      select s.display_name from public.audit_logs a
      join public.staff_members s on s.auth_user_id = a.actor_id
      where a.entity_type = 'customer' and a.entity_id = v.id and a.action = 'customer.blocked'
      order by a.occurred_at desc limit 1) end,
    'can_manage', cardinality(private.my_outlets('customers.manage')) > 0,
    'stats', (
      select jsonb_build_object(
        'orders', count(distinct g.order_id),
        'spent_cents', coalesce(sum(g.total_cents) filter (where g.status <> 'cancelled'), 0),
        'not_collected', count(*) filter (where g.status = 'cancelled' and g.cancel_reason = 'Not collected'),
        'first_order_at', min(o.placed_at))
      from public.orders o
      join public.fulfillment_groups g on g.order_id = o.id
      where o.customer_id = any (v_ids) and g.division_location_id = any (v_outlets)),
    'orders', coalesce((
      select jsonb_agg(x.row order by x.placed_at desc)
      from (
        select o.placed_at, jsonb_build_object(
          'group_id', g.id, 'number', o.display_number, 'order_ref', o.order_ref,
          'placed_at', o.placed_at, 'channel', o.channel, 'division', d.name, 'division_code', d.code,
          'status', g.status, 'total_cents', g.total_cents, 'payment_status', o.payment_status,
          'cancel_reason', g.cancel_reason) as row
        from public.orders o
        join public.fulfillment_groups g on g.order_id = o.id
        join public.divisions d on d.id = g.division_id
        where o.customer_id = any (v_ids) and g.division_location_id = any (v_outlets)
        order by o.placed_at desc
        limit 50
      ) x), '[]'),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', n.id, 'body', n.body, 'author', s.display_name, 'created_at', n.created_at,
               'mine', n.author_staff_id = v_me) order by n.created_at desc)
      from public.customer_notes n
      join public.staff_members s on s.id = n.author_staff_id
      where n.customer_id = v.id), '[]')
  );
end;
$$;


ALTER FUNCTION "api"."staff_customer"("p_customer_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."staff_customers"("p_query" "text" DEFAULT NULL::"text", "p_blocked_only" boolean DEFAULT false, "p_offset" integer DEFAULT 0, "p_kind" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_outlets uuid[];
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_like text;
  v_digits text;
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_rows jsonb;
begin
  perform private.require_customer_viewer();
  v_outlets := private.my_outlets('orders.view');
  if v_query is not null and char_length(v_query) > 80 then
    raise exception 'MAKOLA_INVALID_INPUT: the search is too long' using errcode = 'P0001';
  end if;
  if p_kind is not null and p_kind not in ('account', 'guest', 'till', 'partner') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown customer type' using errcode = 'P0001';
  end if;
  v_like := '%' || replace(replace(replace(coalesce(v_query, ''), '\', ''), '%', ''), '_', '') || '%';
  v_digits := regexp_replace(coalesce(v_query, ''), '[^0-9]', '', 'g');

  select coalesce(jsonb_agg(r.row order by r.last_order_at desc nulls last, r.created_at desc, r.id), '[]')
  into v_rows
  from (
    select c.id, c.created_at, s.last_order_at,
           jsonb_build_object(
             'id', c.id, 'name', c.full_name, 'email', c.email, 'phone', c.phone_e164,
             'has_account', c.auth_user_id is not null, 'created_via', c.created_via,
             'created_at', c.created_at, 'blocked', c.blocked_at is not null,
             'orders', coalesce(s.orders, 0), 'last_order_at', s.last_order_at) as row
    from public.customers c
    left join lateral (
      select count(distinct o.id)::integer as orders, max(o.placed_at) as last_order_at
      from public.orders o
      join public.customers m on m.id = o.customer_id
      where (m.id = c.id or m.merged_into_id = c.id)
        and exists (select 1 from public.fulfillment_groups g
                    where g.order_id = o.id and g.division_location_id = any (v_outlets))
    ) s on true
    where c.merged_into_id is null
      and (not coalesce(p_blocked_only, false) or c.blocked_at is not null)
      -- The type as Admin shows it (customerKind): an account first, else how the record began.
      and (p_kind is null
           or (p_kind = 'account' and c.auth_user_id is not null)
           or (p_kind = 'till' and c.auth_user_id is null and c.created_via = 'pos')
           or (p_kind = 'partner' and c.auth_user_id is null and c.created_via = 'integration')
           or (p_kind = 'guest' and c.auth_user_id is null
               and c.created_via not in ('pos', 'integration')))
      and (v_query is null
           or c.full_name ilike v_like
           or c.email::text ilike v_like
           or (char_length(v_digits) >= 3 and c.phone_e164 like '%' || v_digits || '%'))
    order by s.last_order_at desc nulls last, c.created_at desc, c.id
    offset v_offset
    limit 51
  ) r;

  return jsonb_build_object(
    'customers', coalesce((select jsonb_agg(e) from jsonb_array_elements(v_rows) with ordinality x(e, n) where n <= 50), '[]'),
    'more', jsonb_array_length(v_rows) > 50,
    'can_manage', cardinality(private.my_outlets('customers.manage')) > 0
  );
end;
$$;


ALTER FUNCTION "api"."staff_customers"("p_query" "text", "p_blocked_only" boolean, "p_offset" integer, "p_kind" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."staff_list"("p_query" "text" DEFAULT NULL::"text", "p_status" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_query text := nullif(btrim(coalesce(p_query, '')), '');
  v_like text;
begin
  if private.my_staff_id() is null
     or (cardinality(private.my_outlets('staff.view')) = 0 and not private.has_platform_permission('staff.view')) then
    raise exception 'MAKOLA_FORBIDDEN: staff need staff.view' using errcode = 'P0001';
  end if;
  if v_query is not null and char_length(v_query) > 80 then
    raise exception 'MAKOLA_INVALID_INPUT: the search is too long' using errcode = 'P0001';
  end if;
  if p_status is not null and p_status not in ('invited', 'active', 'suspended', 'deactivated') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown status' using errcode = 'P0001';
  end if;
  v_like := '%' || replace(replace(replace(coalesce(v_query, ''), '\', ''), '%', ''), '_', '') || '%';

  return jsonb_build_object(
    'can_manage', private.has_platform_permission('staff.manage'),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'username', s.username, 'display_name', s.display_name, 'status', s.status,
               'must_change_password', s.must_change_password, 'created_at', s.created_at,
               'last_sign_in_at', u.last_sign_in_at, 'roles', private.staff_roles_json(s.id),
               'is_me', s.id = private.my_staff_id())
             order by (s.status = 'deactivated'), lower(s.display_name), s.username)
      from public.staff_members s
      join auth.users u on u.id = s.auth_user_id
      where private.can_see_staff(s.id)
        and (p_status is null or s.status::text = p_status)
        and (v_query is null or s.display_name ilike v_like or s.username::text ilike v_like)
    ), '[]')
  );
end;
$$;


ALTER FUNCTION "api"."staff_list"("p_query" "text", "p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."staff_member"("p_staff_member_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v public.staff_members;
  v_manage boolean := private.has_platform_permission('staff.manage');
begin
  select * into v from public.staff_members where id = p_staff_member_id;
  if v.id is null or not private.can_see_staff(v.id) then
    raise exception 'MAKOLA_NOT_FOUND: no such staff member' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'id', v.id,
    'username', v.username,
    'display_name', v.display_name,
    'status', v.status,
    'must_change_password', v.must_change_password,
    'created_at', v.created_at,
    'last_sign_in_at', (select u.last_sign_in_at from auth.users u where u.id = v.auth_user_id),
    'mfa_enrolled', exists (select 1 from auth.mfa_factors f where f.user_id = v.auth_user_id and f.status = 'verified'),
    'mfa_required', exists (select 1 from private.staff_member_grants(v.id) g where g.requires_mfa),
    'is_me', v.id = private.my_staff_id(),
    'can_manage', v_manage,
    'is_last_admin', private.is_last_platform_admin(v.id),
    'roles', private.staff_roles_json(v.id),
    'access', private.staff_access_json(v.id),
    -- Contact and work details: whoever may see this employee. A name typed in one box is split.
    'details', (select jsonb_build_object(
      'first_name', coalesce(v.first_name, regexp_replace(v.display_name, '\s+\S+$', '')),
      'last_name', case when v.first_name is null then substring(v.display_name from '\s(\S+)$') else v.last_name end,
      'email', v.contact_email, 'phone', d.phone, 'job_title', d.job_title, 'start_date', d.start_date,
      'employment_type', d.employment_type, 'staff_number', d.staff_number)
      from (select v.id) me left join private.staff_details d on d.staff_member_id = me.id),
    -- Personal details: the admin only.
    'personal', case when v_manage then (select jsonb_build_object(
      'emergency_name', d.emergency_name, 'emergency_phone', d.emergency_phone,
      'emergency_relationship', d.emergency_relationship, 'date_of_birth', d.date_of_birth,
      'address', d.address, 'notes', d.notes)
      from (select v.id) me left join private.staff_details d on d.staff_member_id = me.id) end,
    -- The permissions the admin chose, each with what came along with it.
    'grants', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', g.id, 'permission_key', g.permission_key, 'description', p.description, 'label', p.label,
               'includes', (select coalesce(jsonb_agg(cp.label order by cardinality(cp.apps), cp.label), '[]')
                            from public.staff_permission_grants c
                            join public.permissions cp on cp.key = c.permission_key
                            where c.added_with = g.id and c.revoked_at is null),
               'division_id', g.division_id, 'division', d.name, 'location_id', g.location_id, 'location', l.name,
               'reason', g.reason, 'expires_at', g.expires_at, 'granted_at', g.created_at,
               'granted_by', (select s.display_name from public.staff_members s where s.id = g.granted_by))
             order by g.created_at desc, p.label)
      from public.staff_permission_grants g
      join public.permissions p on p.key = g.permission_key
      left join public.divisions d on d.id = g.division_id
      left join public.locations l on l.id = g.location_id
      where g.staff_member_id = v.id and g.added_with is null
        and g.revoked_at is null and (g.expires_at is null or g.expires_at > now())
    ), '[]'),
    'default_workspace', case when v.default_workspace_key is not null then jsonb_build_object(
      'key', v.default_workspace_key, 'division_id', v.default_division_id, 'location_id', v.default_location_id) end,
    'workspaces', case when v_manage then coalesce((
      select jsonb_agg(jsonb_build_object('key', i.workspace_key, 'label', w.label,
                                          'division_id', i.division_id, 'division', d.name,
                                          'location_id', i.location_id, 'location', l.name)
                       order by w.sort_order, d.name, l.name)
      from private.staff_workspace_instances(v.id, true) i
      join public.workspaces w on w.key = i.workspace_key
      left join public.divisions d on d.id = i.division_id
      left join public.locations l on l.id = i.location_id
    ), '[]') end
  );
end;
$_$;


ALTER FUNCTION "api"."staff_member"("p_staff_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."staff_options"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform private.require_staff_admin();
  return jsonb_build_object(
    'roles', (select jsonb_agg(jsonb_build_object('key', r.key, 'name', r.name, 'scope', r.scope,
                                                   'description', r.description) order by r.name)
              from public.roles r where r.archived_at is null),
    'permissions', (select jsonb_agg(jsonb_build_object('key', p.key, 'module', p.module, 'label', p.label,
                                                         'description', p.description, 'scope', p.scope,
                                                         'requires_mfa', p.requires_mfa,
                                                         'cross_division', p.cross_division, 'needs', to_jsonb(p.needs),
                                                         'apps', to_jsonb(p.apps), 'admin_only', p.admin_only,
                                                         'is_live', p.is_live) order by p.module, p.key)
                    from public.permissions p),
    'divisions', (select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name)
                  from public.divisions d),
    'locations', (select jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name) order by l.name)
                  from public.locations l where l.is_active)
  );
end;
$$;


ALTER FUNCTION "api"."staff_options"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."staff_password_changed"("p_auth_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.staff_members;
begin
  select * into v from public.staff_members where auth_user_id = p_auth_user_id for update;
  if v.id is null or v.status not in ('active', 'invited') then
    raise exception 'MAKOLA_FORBIDDEN: no such staff account' using errcode = 'P0001';
  end if;
  update public.staff_members
  set must_change_password = false, status = 'active'
  where id = v.id;
  perform private.audit('staff.password_changed', 'staff_member', v.id, null,
                        jsonb_build_object('first_sign_in', v.status = 'invited'));
end;
$$;


ALTER FUNCTION "api"."staff_password_changed"("p_auth_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."staff_roles"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform private.require_staff_admin();
  return (
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'key', r.key, 'name', r.name, 'description', r.description, 'scope', r.scope,
      'is_system', r.is_system,
      'permissions', (select coalesce(jsonb_agg(rp.permission_key order by rp.permission_key), '[]')
                      from public.role_permissions rp where rp.role_id = r.id),
      'people', (select coalesce(jsonb_agg(jsonb_build_object(
                          'id', s.id, 'name', s.display_name, 'status', s.status,
                          'is_me', s.id = private.my_staff_id(), 'division', d.name, 'location', l.name)
                        order by lower(s.display_name), d.name nulls first), '[]')
                 from public.staff_role_assignments a
                 join public.staff_members s on s.id = a.staff_member_id
                 left join public.divisions d on d.id = a.division_id
                 left join public.locations l on l.id = a.location_id
                 where a.role_id = r.id and a.revoked_at is null)
    ) order by r.is_system, lower(r.name))
    from public.roles r where r.archived_at is null
  );
end;
$$;


ALTER FUNCTION "api"."staff_roles"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."staff_session_join"("p_session_id" "uuid", "p_family_id" "uuid", "p_app" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_staff uuid;
begin
  if p_app is null or p_app not in ('admin', 'pos') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown staff app' using errcode = 'P0001';
  end if;

  select f.staff_member_id into v_staff
  from private.staff_session_families f
  join public.staff_members sm on sm.id = f.staff_member_id and sm.status = 'active'
  join auth.sessions s on s.user_id = sm.auth_user_id and s.id = p_session_id
  where f.id = p_family_id and f.ended_at is null and f.started_at > now() - interval '12 hours';
  if v_staff is null then
    raise exception 'MAKOLA_HANDOFF_INVALID: family ended or session belongs to someone else'
      using errcode = 'P0001';
  end if;

  insert into private.staff_sessions (session_id, family_id, app) values (p_session_id, p_family_id, p_app);
  perform private.audit('staff.workspace_handoff', 'staff_member', v_staff, null,
                        jsonb_build_object('app', p_app, 'family_id', p_family_id));
end;
$$;


ALTER FUNCTION "api"."staff_session_join"("p_session_id" "uuid", "p_family_id" "uuid", "p_app" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."staff_session_start"("p_session_id" "uuid", "p_app" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_staff uuid;
  v_family uuid;
begin
  if p_app is null or p_app not in ('admin', 'pos') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown staff app' using errcode = 'P0001';
  end if;

  select sm.id into v_staff
  from auth.sessions s
  join auth.users u on u.id = s.user_id
  join public.staff_members sm on sm.auth_user_id = u.id
  where s.id = p_session_id
    and u.raw_app_meta_data ->> 'account_type' = 'staff'
    and sm.status in ('active', 'invited');
  if v_staff is null then
    raise exception 'MAKOLA_FORBIDDEN: not a staff session' using errcode = 'P0001';
  end if;
  if exists (select 1 from private.staff_sessions where session_id = p_session_id) then
    raise exception 'MAKOLA_INVALID_INPUT: session already registered' using errcode = 'P0001';
  end if;

  insert into private.staff_session_families (staff_member_id) values (v_staff) returning id into v_family;
  insert into private.staff_sessions (session_id, family_id, app) values (p_session_id, v_family, p_app);

  perform private.audit('staff.signed_in', 'staff_member', v_staff, null,
                        jsonb_build_object('app', p_app, 'family_id', v_family));
  return v_family;
end;
$$;


ALTER FUNCTION "api"."staff_session_start"("p_session_id" "uuid", "p_app" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."staff_sign_in_begin"("p_username" "text", "p_ip_hash" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_username extensions.citext := lower(btrim(coalesce(p_username, '')));
  v_ip text := case when p_ip_hash ~ '^[0-9a-f]{64}$' then p_ip_hash end;
  v_allowed boolean;
  v_attempt bigint;
  v_email text;
begin
  if char_length(v_username) not between 1 and 64 then
    return jsonb_build_object('attempt_id', null, 'allowed', true, 'login_email', null);
  end if;

  v_allowed := not private.login_throttled(v_username, v_ip);

  insert into private.login_attempts (username, ip_hash, kind)
  values (v_username, v_ip, 'sign_in')
  returning id into v_attempt;

  if v_allowed then
    select u.email into v_email
    from public.staff_members sm
    join auth.users u on u.id = sm.auth_user_id
    where sm.username = v_username
      and sm.status in ('active', 'invited')
      and u.raw_app_meta_data ->> 'account_type' = 'staff';
  end if;

  return jsonb_build_object('attempt_id', v_attempt, 'allowed', v_allowed, 'login_email', v_email);
end;
$_$;


ALTER FUNCTION "api"."staff_sign_in_begin"("p_username" "text", "p_ip_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."staff_sign_in_finish"("p_attempt_id" bigint, "p_succeeded" boolean) RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  update private.login_attempts set succeeded = p_succeeded
  where id = p_attempt_id and succeeded is null and kind = 'sign_in';
$$;


ALTER FUNCTION "api"."staff_sign_in_finish"("p_attempt_id" bigint, "p_succeeded" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."stock_activity"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_outlet uuid := private.juuid(p, 'outlet_id');
  v_variant uuid := private.juuid(p, 'variant_id');
  v_kind text := private.jtext(p, 'kind', 20);
  v_before timestamptz := private.jtimestamp(p, 'before');
  v_rows jsonb;
begin
  perform private.assert_keys(p, array['outlet_id', 'variant_id', 'kind', 'before'], 'stock activity');
  if v_outlet is null or not (v_outlet = any (private.my_outlets('inventory.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  if v_kind is not null and v_kind not in ('receipt', 'adjustment', 'count', 'sale') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown kind of stock change' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(r order by (r ->> 'at') desc), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
      'id', m.id, 'at', m.created_at, 'variant_id', m.variant_id,
      'name', coalesce((select coalesce(o.display_name, pr.name) from public.division_offerings o
                        join public.offering_locations ol on ol.offering_id = o.id
                        where o.product_id = pr.id and ol.inventory_location_id = m.inventory_location_id
                        limit 1), pr.name),
      'size', case when (select count(*) from public.product_variants x
                         where x.product_id = pr.id and x.archived_at is null) > 1 then v.name end,
      'quantity', m.quantity, 'unit', v.unit_of_measure, 'reason', m.reason, 'note', m.note, 'unit_cost_cents', m.unit_cost_cents,
      'who', case m.actor_kind
               when 'staff' then (select s.display_name from public.staff_members s where s.auth_user_id = m.actor_id)
               when 'device' then (select d.name from public.devices d where d.id = m.actor_id)
               when 'customer' then 'Customer'
               else 'System' end,
      'order_number', (select o.display_number from public.order_items i
                       join public.fulfillment_groups g on g.id = i.fulfillment_group_id
                       join public.orders o on o.id = g.order_id where i.id = m.order_item_id)) as r
    from public.inventory_movements m
    join public.inventory_locations il on il.id = m.inventory_location_id and il.division_location_id = v_outlet
    join public.product_variants v on v.id = m.variant_id
    join public.products pr on pr.id = v.product_id
    where (v_variant is null or m.variant_id = v_variant)
      and (v_kind is null
           or (v_kind = 'adjustment' and m.reason in ('adjustment', 'waste'))
           or (v_kind = 'sale' and m.reason in ('sale', 'return'))
           or m.reason::text = v_kind)
      and (v_before is null or m.created_at < v_before)
    order by m.created_at desc
    limit 50) x;
  return jsonb_build_object('rows', v_rows, 'more', jsonb_array_length(v_rows) = 50);
end;
$$;


ALTER FUNCTION "api"."stock_activity"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."stock_levels"("p_outlet_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if p_outlet_id is null or not (p_outlet_id = any (private.my_outlets('inventory.view'))) then
    raise exception 'MAKOLA_FORBIDDEN: stock is for managers' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'outlet_id', p_outlet_id,
    'can_receive', p_outlet_id = any (private.my_outlets('inventory.receive')),
    'can_adjust', p_outlet_id = any (private.my_outlets('inventory.adjust')),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'offering_id', o.id, 'variant_id', v.id, 'name', coalesce(o.display_name, p.name),
        'size', case when (select count(*) from public.product_variants x
                           where x.product_id = p.id and x.archived_at is null) > 1 then v.name end,
        'mode', o.inventory_mode, 'status', o.status, 'unit', v.unit_of_measure,
        'on_hand', coalesce(l.on_hand, 0), 'low_stock_at', l.low_stock_at, 'updated_at', l.updated_at)
        order by coalesce(o.display_name, p.name), v.sort_order)
      from public.division_offerings o
      join public.products p on p.id = o.product_id and p.archived_at is null
      join public.product_variants v on v.product_id = p.id and v.archived_at is null
      join public.offering_locations ol on ol.offering_id = o.id and ol.division_location_id = p_outlet_id
      left join public.inventory_levels l on l.inventory_location_id = ol.inventory_location_id
                                         and l.variant_id = v.id
      where o.inventory_mode <> 'untracked' and o.status <> 'archived'), '[]'::jsonb));
end;
$$;


ALTER FUNCTION "api"."stock_levels"("p_outlet_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."tax_rates_admin"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  l public.locations;
begin
  perform private.require_tax_admin();
  select * into l from public.locations where id = private.tax_location_id();
  if l.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no location' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'location_id', l.id,
    'location', l.name,
    'timezone', l.timezone,
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tax_category_id', tc.id,
        'code', tc.code,
        'name', tc.name,
        'description', tc.description,
        'rate_bps', tr.rate_bps,
        'since', lower(tr.effective),
        'is_confirmed', coalesce(tr.is_confirmed, false),
        'note', tr.note) order by tc.name, tc.id)
      from public.tax_categories tc
      left join public.tax_rates tr
        on tr.tax_category_id = tc.id and tr.location_id = l.id and tr.effective @> now()), '[]'::jsonb));
end;
$$;


ALTER FUNCTION "api"."tax_rates_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."transition_fulfillment"("p_group_id" "uuid", "p_to" "public"."fulfillment_status", "p_expected_version" integer, "p_reason" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  return private.transition_fulfillment(p_group_id, p_to, p_expected_version, p_reason);
end;
$$;


ALTER FUNCTION "api"."transition_fulfillment"("p_group_id" "uuid", "p_to" "public"."fulfillment_status", "p_expected_version" integer, "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."unblock_customer"("p_customer_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.customers;
begin
  perform private.require_customer_manager();
  v := private.customer_for_update(p_customer_id);
  if v.blocked_at is null then
    return;
  end if;
  update public.customers set blocked_at = null, blocked_reason = null where id = v.id;
  perform private.audit('customer.unblocked', 'customer', v.id,
                        jsonb_build_object('blocked_reason', v.blocked_reason), null);
end;
$$;


ALTER FUNCTION "api"."unblock_customer"("p_customer_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."update_customer_contact"("p_customer_id" "uuid", "p_full_name" "text", "p_phone" "text", "p_email" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v public.customers;
  v_name text := nullif(btrim(coalesce(p_full_name, '')), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_changed text[] := array[]::text[];
begin
  perform private.require_customer_manager();
  if v_name is null or char_length(v_name) > 120 then
    raise exception 'MAKOLA_INVALID_INPUT: give a name of up to 120 characters' using errcode = 'P0001';
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'MAKOLA_INVALID_INPUT: the phone number is not valid' using errcode = 'P0001';
  end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'MAKOLA_INVALID_INPUT: the email address is not valid' using errcode = 'P0001';
  end if;
  v := private.customer_for_update(p_customer_id);
  if v.auth_user_id is not null and v_email is distinct from v.email_normalized then
    raise exception 'MAKOLA_INVALID_INPUT: an account''s email is its sign-in address; the customer changes it'
      using errcode = 'P0001';
  end if;
  if v_name is distinct from v.full_name then v_changed := array_append(v_changed, 'name'); end if;
  if v_phone is distinct from v.phone_e164 then v_changed := array_append(v_changed, 'phone'); end if;
  if v_email is distinct from v.email_normalized then v_changed := array_append(v_changed, 'email'); end if;
  if cardinality(v_changed) = 0 then
    return;
  end if;
  update public.customers
  set full_name = v_name, phone_e164 = v_phone,
      email = case when v.auth_user_id is null then v_email::extensions.citext else email end
  where id = v.id;
  perform private.audit('customer.contact_updated', 'customer', v.id, null,
                        jsonb_build_object('fields', to_jsonb(v_changed)));
end;
$_$;


ALTER FUNCTION "api"."update_customer_contact"("p_customer_id" "uuid", "p_full_name" "text", "p_phone" "text", "p_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "api"."update_group_pickup"("p_group_id" "uuid", "p_expected_version" integer, "p_scheduled_for" timestamp with time zone DEFAULT NULL::timestamp with time zone, "p_phone" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_group public.fulfillment_groups;
  v_dl public.division_locations;
  v_order public.orders;
  v_phone text := nullif(btrim(p_phone), '');
  v_actor record;
  v_notes text[] := '{}'::text[];
begin
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: staff only' using errcode = 'P0001';
  end if;
  select * into v_group from public.fulfillment_groups where id = p_group_id for update;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if not private.has_permission('orders.fulfill', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot change orders here' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_group.version then
    raise exception 'MAKOLA_STALE: group % is % at version %', v_group.label, v_group.status, v_group.version
      using errcode = 'P0001',
            detail = jsonb_build_object('status', v_group.status, 'version', v_group.version)::text;
  end if;
  if v_group.status not in ('held', 'pending', 'accepted', 'preparing') then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: % can no longer be changed', v_group.label using errcode = 'P0001';
  end if;
  if p_scheduled_for is null and v_phone is null then
    raise exception 'MAKOLA_INVALID_INPUT: nothing to change' using errcode = 'P0001';
  end if;
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'MAKOLA_INVALID_INPUT: the phone must be in E.164 form' using errcode = 'P0001';
  end if;

  select * into v_dl from public.division_locations where id = v_group.division_location_id;
  select * into v_order from public.orders where id = v_group.order_id for update;

  if p_scheduled_for is not null and p_scheduled_for is distinct from v_group.scheduled_for then
    if p_scheduled_for < now() or p_scheduled_for > now() + interval '14 days' then
      raise exception 'MAKOLA_INVALID_INPUT: the pickup time must be within the next 14 days' using errcode = 'P0001';
    end if;
    if not private.outlet_is_open(v_dl.id, p_scheduled_for) then
      raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is closed at that time' using errcode = 'P0001';
    end if;
    perform private.audit('order.pickup_time_changed', 'fulfillment_group', v_group.id,
                          jsonb_build_object('scheduled_for', v_group.scheduled_for),
                          jsonb_build_object('scheduled_for', p_scheduled_for), v_group.division_id, v_order.location_id);
    v_notes := v_notes || ('Pickup time changed to ' ||
                           to_char(p_scheduled_for at time zone (select timezone from public.locations
                                                                 where id = v_order.location_id),
                                   'Dy DD Mon, HH12:MI AM'));
    update public.fulfillment_groups set
      scheduled_for = p_scheduled_for,
      -- A held group is released its prep time before the new pickup time.
      release_at = case when status = 'held'
                        then greatest(now(), p_scheduled_for - make_interval(mins => v_dl.prep_minutes_max))
                        else release_at end,
      version = version + 1
    where id = v_group.id
    returning * into v_group;
  end if;

  if v_phone is not null and v_phone is distinct from v_order.contact_phone_e164 then
    perform private.audit('order.contact_phone_changed', 'order', v_order.id,
                          jsonb_build_object('contact_phone', v_order.contact_phone_e164),
                          jsonb_build_object('contact_phone', v_phone), v_group.division_id, v_order.location_id);
    update public.orders set contact_phone_e164 = v_phone where id = v_order.id;
    v_notes := v_notes || 'Contact phone changed'::text;
    if v_group.version = p_expected_version then
      update public.fulfillment_groups set version = version + 1 where id = v_group.id returning * into v_group;
    end if;
  end if;

  if cardinality(v_notes) > 0 then
    select * into v_actor from private.event_actor();
    insert into public.order_events (order_id, fulfillment_group_id, event_type, actor_kind, actor_id, device_id, note)
    values (v_group.order_id, v_group.id, 'details_changed', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
            array_to_string(v_notes, '; '));
    perform private.signal_group(v_group.id);
  end if;
  return jsonb_build_object('id', v_group.id, 'status', v_group.status, 'version', v_group.version);
end;
$_$;


ALTER FUNCTION "api"."update_group_pickup"("p_group_id" "uuid", "p_expected_version" integer, "p_scheduled_for" timestamp with time zone, "p_phone" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."add_companion_grants"("p_grant_id" "uuid", "p_only" "text"[] DEFAULT NULL::"text"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  g public.staff_permission_grants;
  v_key text;
  v_id uuid;
begin
  select * into g from public.staff_permission_grants where id = p_grant_id;
  foreach v_key in array private.with_needed_permissions(
    array[g.permission_key], private.staff_holds_at(g.staff_member_id, g.division_id, g.location_id, g.expires_at)) loop
    continue when v_key = g.permission_key or (p_only is not null and v_key <> all (p_only));
    insert into public.staff_permission_grants (staff_member_id, permission_key, division_id, location_id,
                                                granted_by, reason, expires_at, added_with)
    values (g.staff_member_id, v_key, g.division_id, g.location_id, private.my_staff_id(), g.reason, g.expires_at, g.id)
    returning id into v_id;
    perform private.audit('staff.permission_granted', 'staff_member', g.staff_member_id, null,
                          jsonb_build_object('grant_id', v_id, 'permission', v_key, 'division_id', g.division_id,
                                             'location_id', g.location_id, 'reason', g.reason,
                                             'expires_at', g.expires_at, 'added_with', g.permission_key),
                          g.division_id, g.location_id);
  end loop;
end;
$$;


ALTER FUNCTION "private"."add_companion_grants"("p_grant_id" "uuid", "p_only" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."add_outlet_offerings"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  insert into public.offering_locations (offering_id, division_location_id, is_listed)
  select o.id, new.id, false
  from public.division_offerings o
  where o.division_id = new.division_id
  on conflict do nothing;
  return null;
end;
$$;


ALTER FUNCTION "private"."add_outlet_offerings"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."add_staff_role"("p_staff_member_id" "uuid", "p_role_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_role public.roles;
  v_id uuid;
begin
  -- Locked against a change of the role's scope, or its removal, at the same moment.
  select * into v_role from public.roles where key = p_role_key and archived_at is null for share;
  if v_role.id is null then
    raise exception 'MAKOLA_INVALID_INPUT: unknown role' using errcode = 'P0001';
  end if;
  perform private.check_role_scope(v_role, p_division_id, p_location_id);
  if exists (
    select 1 from public.staff_role_assignments a
    where a.staff_member_id = p_staff_member_id and a.role_id = v_role.id and a.revoked_at is null
      and a.division_id is not distinct from p_division_id and a.location_id is not distinct from p_location_id
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: they already have that role there' using errcode = 'P0001';
  end if;
  insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id, granted_by)
  values (p_staff_member_id, v_role.id, p_division_id, p_location_id, private.my_staff_id())
  returning id into v_id;
  perform private.audit('staff.role_assigned', 'staff_member', p_staff_member_id, null,
                        jsonb_build_object('assignment_id', v_id, 'role', v_role.key,
                                           'division_id', p_division_id, 'location_id', p_location_id),
                        p_division_id, p_location_id);
  return v_id;
end;
$$;


ALTER FUNCTION "private"."add_staff_role"("p_staff_member_id" "uuid", "p_role_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."alert_missed_orders"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "private"."alert_missed_orders"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."allocate"("p_total" bigint, "p_weights" bigint[]) RETURNS bigint[]
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_sum numeric;
  v_result bigint[];
begin
  if p_total < 0 or exists (select 1 from unnest(p_weights) w where w is null or w < 0) then
    raise exception 'MAKOLA_INVALID_INPUT: allocation needs a non-negative total and weights' using errcode = 'P0001';
  end if;
  if cardinality(p_weights) = 0 then
    if p_total <> 0 then
      raise exception 'MAKOLA_INVALID_INPUT: nothing to allocate % to', p_total using errcode = 'P0001';
    end if;
    return '{}'::bigint[];
  end if;
  select sum(w) into v_sum from unnest(p_weights) w;
  if v_sum = 0 then
    if p_total <> 0 then
      raise exception 'MAKOLA_INVALID_INPUT: nothing to allocate % to', p_total using errcode = 'P0001';
    end if;
    return array_fill(0::bigint, array[cardinality(p_weights)]);
  end if;

  with parts as (
    select i, floor(p_total::numeric * w / v_sum)::bigint as base, (p_total::numeric * w) % v_sum as rem
    from unnest(p_weights) with ordinality t(w, i)
  ),
  ranked as (
    select i, base, row_number() over (order by rem desc, i) as rnk,
           p_total - sum(base) over () as leftover
    from parts
  )
  select array_agg(base + case when rnk <= leftover then 1 else 0 end order by i) into v_result
  from ranked;
  return v_result;
end;
$$;


ALTER FUNCTION "private"."allocate"("p_total" bigint, "p_weights" bigint[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."apply_movement"("p_inventory_location_id" "uuid", "p_variant_id" "uuid", "p_quantity" numeric, "p_reason" "public"."movement_reason", "p_allow_negative" boolean DEFAULT false, "p_order_item_id" "uuid" DEFAULT NULL::"uuid", "p_note" "text" DEFAULT NULL::"text", "p_unit_cost_cents" bigint DEFAULT NULL::bigint) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid;
  v_on_hand numeric;
  v_device uuid := nullif(current_setting('makola.device_id', true), '')::uuid;
  v_uid uuid := auth.uid();
begin
  perform private.check_quantity(p_variant_id, abs(p_quantity));

  insert into public.inventory_movements (
    inventory_location_id, variant_id, quantity, reason, order_item_id, note, unit_cost_cents,
    actor_kind, actor_id
  ) values (
    p_inventory_location_id, p_variant_id, p_quantity, p_reason, p_order_item_id, p_note, p_unit_cost_cents,
    case when v_device is not null then 'device'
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


ALTER FUNCTION "private"."apply_movement"("p_inventory_location_id" "uuid", "p_variant_id" "uuid", "p_quantity" numeric, "p_reason" "public"."movement_reason", "p_allow_negative" boolean, "p_order_item_id" "uuid", "p_note" "text", "p_unit_cost_cents" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."apply_savings"("p_cart" "jsonb", "p_ctx" "jsonb", "p" "jsonb", "p_place" boolean) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_lines jsonb := '[]'::jsonb;
  v_line jsonb;
  v_offer record;
  v_ldisc bigint;
  v_code text := upper(btrim(private.jtext(p, 'coupon_code', 40)));
  v_use_reward boolean := coalesce(private.jbool(p, 'use_reward'), false);
  v_customer jsonb := case when jsonb_typeof(p -> 'customer') = 'object' then p -> 'customer' else '{}'::jsonb end;
  v_customer_id uuid := (p_ctx ->> 'customer_id')::uuid;
  v_email text := lower(btrim(private.jtext(v_customer, 'email', 254)));
  v_phone text := private.jtext(v_customer, 'phone', 16);
  v_pc public.promo_codes;
  v_rp public.reward_programs;
  v_eligible bigint;
  v_offers_on bigint;
  v_amount bigint;
  v_count integer;
  v_account uuid;
  v_balance bigint;
  v_saving jsonb;
begin
  -- 1. Offers, line by line.
  for v_line in select value from jsonb_array_elements(p_cart -> 'lines') order by (value ->> 'index')::integer loop
    select * into v_offer
    from private.best_offer((v_line ->> 'division_id')::uuid, (v_line ->> 'offering_id')::uuid,
                            (v_line ->> 'unit_price_cents')::bigint, (v_line ->> 'compare_at_cents')::bigint);
    if v_offer.offer_id is not null then
      v_ldisc := least(round(v_offer.unit_discount_cents * (v_line ->> 'quantity')::numeric)::bigint,
                       round((v_line ->> 'unit_price_cents')::numeric * (v_line ->> 'quantity')::numeric)::bigint);
      v_line := v_line || jsonb_build_object(
        'line_discount_cents', v_ldisc,
        'offer', jsonb_build_object('offer_id', v_offer.offer_id, 'label', v_offer.label, 'kind', v_offer.kind,
                                    'value', v_offer.value));
    else
      v_line := v_line || jsonb_build_object('line_discount_cents', 0);
    end if;
    v_lines := v_lines || jsonb_build_array(v_line || jsonb_build_object('discount_eligible', false));
  end loop;

  if v_code = '' then
    v_code := null;
  end if;
  if v_code is not null and v_use_reward then
    raise exception 'MAKOLA_CODE_REJECTED: use a code or your points, not both' using errcode = 'P0001';
  end if;

  -- 2. A code: checked, then compared with the offers on its division's lines.
  if v_code is not null then
    select * into v_pc from public.promo_codes where code = v_code and archived_at is null;
    if v_pc.id is null or not v_pc.is_active then
      raise exception 'MAKOLA_CODE_REJECTED: this code is not valid' using errcode = 'P0001';
    end if;
    if v_pc.starts_at > now() then
      raise exception 'MAKOLA_CODE_REJECTED: this code is not valid yet' using errcode = 'P0001';
    end if;
    if v_pc.ends_at <= now() then
      raise exception 'MAKOLA_CODE_REJECTED: this code has ended' using errcode = 'P0001';
    end if;
    select sum(round(((l ->> 'unit_price_cents')::numeric + (l ->> 'modifiers_unit_cents')::numeric)
                     * (l ->> 'quantity')::numeric))::bigint,
           sum((l ->> 'line_discount_cents')::bigint)
    into v_eligible, v_offers_on
    from jsonb_array_elements(v_lines) l where (l ->> 'division_id')::uuid = v_pc.division_id;
    if v_eligible is null then
      raise exception 'MAKOLA_CODE_REJECTED: this code is not for these items' using errcode = 'P0001';
    end if;
    if v_eligible < v_pc.min_order_cents then
      raise exception 'MAKOLA_CODE_REJECTED: this code needs an order of at least % cents', v_pc.min_order_cents
        using errcode = 'P0001', detail = jsonb_build_object('min_order_cents', v_pc.min_order_cents)::text;
    end if;
    if p_place then
      perform pg_advisory_xact_lock(hashtextextended('makola.promo_code:' || v_pc.id, 0));
    end if;
    if v_pc.max_uses is not null then
      select count(*) into v_count
      from public.order_savings s join public.orders o on o.id = s.order_id
      where s.promo_code_id = v_pc.id and o.status <> 'cancelled';
      if v_count >= v_pc.max_uses then
        raise exception 'MAKOLA_CODE_REJECTED: this code has been used up' using errcode = 'P0001';
      end if;
    end if;
    -- A quote may come before the guest has typed an email or phone: the check waits for
    -- the order then. Placing always checks, under the code lock.
    if v_pc.uses_per_customer is not null
       and (p_place or v_customer_id is not null or v_email is not null or v_phone is not null) then
      if v_customer_id is null and v_email is null and v_phone is null then
        raise exception 'MAKOLA_CODE_REJECTED: sign in or give your email to use this code' using errcode = 'P0001';
      end if;
      select count(*) into v_count
      from public.order_savings s join public.orders o on o.id = s.order_id
      left join public.customers c on c.id = o.customer_id
      where s.promo_code_id = v_pc.id and o.status <> 'cancelled'
        and ((v_customer_id is not null and coalesce(c.merged_into_id, c.id) = coalesce(
               (select coalesce(x.merged_into_id, x.id) from public.customers x where x.id = v_customer_id),
               v_customer_id))
             or (v_email is not null and lower(o.contact_email) = v_email)
             or (v_phone is not null and o.contact_phone_e164 = v_phone));
      if v_count >= v_pc.uses_per_customer then
        raise exception 'MAKOLA_CODE_REJECTED: you have already used this code' using errcode = 'P0001';
      end if;
    end if;

    v_amount := case v_pc.kind when 'percent' then round(v_eligible::numeric * v_pc.value / 100)::bigint
                               else least(v_pc.value::bigint, v_eligible) end;
    if v_amount > coalesce(v_offers_on, 0) then
      -- The code replaces the offers on its division's lines.
      select jsonb_agg(case when (l ->> 'division_id')::uuid = v_pc.division_id
                            then (l - 'offer') || jsonb_build_object('line_discount_cents', 0, 'discount_eligible', true)
                            else l end
                       order by (l ->> 'index')::integer)
      into v_lines from jsonb_array_elements(v_lines) l;
      v_saving := jsonb_build_object('kind', 'code', 'status', 'applied', 'division_id', v_pc.division_id,
                                     'promo_code_id', v_pc.id, 'code', v_pc.code::text, 'amount_cents', v_amount);
    else
      v_saving := jsonb_build_object('kind', 'code', 'status', 'offers_better', 'division_id', v_pc.division_id,
                                     'code', v_pc.code::text, 'amount_cents', 0, 'code_cents', v_amount);
    end if;

  -- 3. A reward: points for money off, on top of the offers.
  elsif v_use_reward then
    v_account := private.reward_account(v_customer_id);
    if v_account is null then
      raise exception 'MAKOLA_CODE_REJECTED: points are for customers with an account; sign in to use them'
        using errcode = 'P0001';
    end if;
    select rp.* into v_rp
    from public.reward_programs rp
    join (select (l ->> 'division_id')::uuid as division_id, min((l ->> 'index')::integer) as first
          from jsonb_array_elements(v_lines) l group by 1) d on d.division_id = rp.division_id
    where rp.is_active
    order by d.first
    limit 1;
    if v_rp.id is null then
      raise exception 'MAKOLA_CODE_REJECTED: rewards are not available for these items' using errcode = 'P0001';
    end if;
    if p_place then
      perform pg_advisory_xact_lock(hashtextextended('makola.rewards:' || v_account, 0));
    end if;
    v_balance := private.reward_balance(v_account, v_rp.division_id);
    if v_balance < v_rp.reward_points then
      raise exception 'MAKOLA_CODE_REJECTED: a reward needs % points', v_rp.reward_points
        using errcode = 'P0001', detail = jsonb_build_object('reward_points', v_rp.reward_points,
                                                             'balance', v_balance)::text;
    end if;
    select sum(round(((l ->> 'unit_price_cents')::numeric + (l ->> 'modifiers_unit_cents')::numeric)
                     * (l ->> 'quantity')::numeric) - (l ->> 'line_discount_cents')::bigint)::bigint
    into v_eligible
    from jsonb_array_elements(v_lines) l where (l ->> 'division_id')::uuid = v_rp.division_id;
    select jsonb_agg(case when (l ->> 'division_id')::uuid = v_rp.division_id
                          then l || jsonb_build_object('discount_eligible', true) else l end
                     order by (l ->> 'index')::integer)
    into v_lines from jsonb_array_elements(v_lines) l;
    if coalesce(v_eligible, 0) <= 0 then
      raise exception 'MAKOLA_CODE_REJECTED: there is nothing left to take points off' using errcode = 'P0001';
    end if;
    v_saving := jsonb_build_object('kind', 'reward', 'status', 'applied', 'division_id', v_rp.division_id,
                                   'customer_id', v_account, 'points', v_rp.reward_points,
                                   'amount_cents', least(v_rp.reward_value_cents, greatest(v_eligible, 0)));
  end if;

  return p_cart || jsonb_build_object('lines', v_lines, 'saving', v_saving);
end;
$$;


ALTER FUNCTION "private"."apply_savings"("p_cart" "jsonb", "p_ctx" "jsonb", "p" "jsonb", "p_place" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."assert_banner_room"("p_division_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if (select count(*) from public.promo_banners b
      where b.division_id = p_division_id and b.is_active and b.archived_at is null
        and (b.ends_at is null or b.ends_at > now())) > 3 then
    raise exception 'MAKOLA_INVALID_INPUT: three banners are already on; switch one off first' using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."assert_banner_room"("p_division_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."assert_cloud_owner"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if private.deployment_site_id() is not null and not private.sync_applying() then
    raise exception 'MAKOLA_NOT_OWNER: % is owned by the cloud; send a request instead', tg_table_name
      using errcode = 'P0001';
  end if;
  return null;
end;
$$;


ALTER FUNCTION "private"."assert_cloud_owner"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."assert_keys"("p" "jsonb", "p_allowed" "text"[], "p_what" "text") RETURNS "void"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_key text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'MAKOLA_INVALID_INPUT: % must be an object', p_what using errcode = 'P0001';
  end if;
  select k into v_key from jsonb_object_keys(p) k where k <> all (p_allowed) limit 1;
  if v_key is not null then
    raise exception 'MAKOLA_INVALID_INPUT: % does not accept "%"', p_what, v_key using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."assert_keys"("p" "jsonb", "p_allowed" "text"[], "p_what" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."assert_offering_sellable"("p_offering_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_missing text;
begin
  select coalesce(v.name, '?') || ' at ' || d.code || '/' || l.code into v_missing
  from public.division_offerings o
  join public.offering_locations ol on ol.offering_id = o.id and ol.is_listed
  join public.division_locations dl on dl.id = ol.division_location_id
  join public.divisions d on d.id = dl.division_id
  join public.locations l on l.id = dl.location_id
  join public.product_variants v on v.product_id = o.product_id and v.archived_at is null
  where o.id = p_offering_id
    and o.status = 'active'
    and private.current_price(o.id, v.id, dl.location_id) is null
  limit 1;

  if v_missing is not null then
    raise exception 'MAKOLA_PRICE_MISSING: an active offering needs a price for % (offering %)',
      v_missing, p_offering_id using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."assert_offering_sellable"("p_offering_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."assert_owner"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_site uuid;
begin
  if private.sync_applying() then
    return coalesce(new, old);
  end if;
  v_site := private.deployment_site_id();
  if tg_op in ('UPDATE', 'DELETE') and old.owner_site_id is distinct from v_site then
    raise exception 'MAKOLA_NOT_OWNER: this % row belongs to %; send a request to its owner', tg_table_name,
      coalesce(old.owner_site_id::text, 'the cloud') using errcode = 'P0001';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    if new.owner_site_id is distinct from v_site then
      raise exception 'MAKOLA_NOT_OWNER: a % row can only be created or kept by its own deployment', tg_table_name
        using errcode = 'P0001';
    end if;
    if new.origin is distinct from (case when tg_op = 'INSERT' then private.deployment_origin() else old.origin end) then
      raise exception 'MAKOLA_IMMUTABLE: %.origin is where the row was made', tg_table_name using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;


ALTER FUNCTION "private"."assert_owner"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."audit"("p_action" "text", "p_entity_type" "text", "p_entity_id" "uuid", "p_before" "jsonb" DEFAULT NULL::"jsonb", "p_after" "jsonb" DEFAULT NULL::"jsonb", "p_division_id" "uuid" DEFAULT NULL::"uuid", "p_location_id" "uuid" DEFAULT NULL::"uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid;
  v_device uuid := nullif(current_setting('makola.device_id', true), '')::uuid;
  v_uid uuid := auth.uid();
  v_kind public.audit_actor_kind;
  v_ip text := btrim(split_part(coalesce(private.request_header('x-forwarded-for'), ''), ',', 1));
begin
  v_kind := case
    when v_device is not null then 'device'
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
    v_device, p_division_id, p_location_id,
    p_action, p_entity_type, p_entity_id, p_before, p_after,
    left(private.request_header('x-request-id'), 120),
    case when v_ip <> '' then encode(extensions.digest(v_ip, 'sha256'), 'hex') end
  )
  returning id into v_id;

  return v_id;
end;
$$;


ALTER FUNCTION "private"."audit"("p_action" "text", "p_entity_type" "text", "p_entity_id" "uuid", "p_before" "jsonb", "p_after" "jsonb", "p_division_id" "uuid", "p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."best_offer"("p_division_id" "uuid", "p_offering_id" "uuid", "p_price_cents" bigint, "p_compare_at_cents" bigint DEFAULT NULL::bigint) RETURNS TABLE("offer_id" "uuid", "label" "text", "kind" "text", "value" integer, "unit_discount_cents" bigint)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select x.id, x.label, x.kind, x.value, x.saving
  from (
    select o.id, o.label, o.kind, o.value, o.created_at,
           least(p_price_cents,
                 p_price_cents - (r.regular - least(r.regular,
                   case o.kind when 'percent' then round(r.regular::numeric * o.value / 100)::bigint
                               else o.value::bigint end))) as saving
    from public.offers o
    cross join (select greatest(p_price_cents, coalesce(p_compare_at_cents, p_price_cents)) as regular) r
    where o.division_id = p_division_id and o.is_active and o.archived_at is null
      and (o.starts_at is null or o.starts_at <= now()) and (o.ends_at is null or o.ends_at > now())
      and (o.applies_to = 'all'
           or (o.applies_to = 'dishes' and exists (
                 select 1 from public.offer_targets t where t.offer_id = o.id and t.offering_id = p_offering_id))
           or (o.applies_to = 'categories' and exists (
                 select 1 from public.offer_targets t
                 join public.category_assignments ca on ca.category_id = t.category_id
                 where t.offer_id = o.id and ca.offering_id = p_offering_id)))
  ) x
  where x.saving > 0
  order by x.saving desc, x.created_at, x.id
  limit 1;
$$;


ALTER FUNCTION "private"."best_offer"("p_division_id" "uuid", "p_offering_id" "uuid", "p_price_cents" bigint, "p_compare_at_cents" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."can_edit_location"("p_location_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select private.my_staff_id() is not null
     and exists (select 1 from public.division_locations dl where dl.location_id = p_location_id and dl.is_active)
     and not exists (select 1 from public.division_locations dl
                     where dl.location_id = p_location_id and dl.is_active
                       and not (dl.id = any ((select private.my_outlets('settings.edit'))::uuid[])));
$$;


ALTER FUNCTION "private"."can_edit_location"("p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."deployment_origin"() RETURNS "public"."record_origin"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select case when private.deployment_site_id() is null then 'cloud' else 'site' end::public.record_origin;
$$;


ALTER FUNCTION "private"."deployment_origin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."deployment_site_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select site_id from private.deployment where singleton;
$$;


ALTER FUNCTION "private"."deployment_site_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."uuid_v7"() RETURNS "uuid"
    LANGUAGE "sql" PARALLEL SAFE
    SET "search_path" TO ''
    AS $$
  -- pg_catalog is always searched; overlay and substring take SQL syntax, so they stay unqualified.
  select encode(
    set_bit(set_bit(
      overlay(uuid_send(gen_random_uuid())
        placing substring(int8send((extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
        from 1 for 6),
      52, 1), 53, 1),
    'hex')::uuid;
$$;


ALTER FUNCTION "public"."uuid_v7"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."uuid_v7"() IS 'A version 7 UUID (time-ordered). The default for every uuid primary key (ADR-076).';


SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."orders" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "order_ref" "text" NOT NULL,
    "location_id" "uuid" NOT NULL,
    "business_date" "date" NOT NULL,
    "daily_number" integer NOT NULL,
    "display_number" "text" NOT NULL,
    "public_token_hash" "bytea" NOT NULL,
    "customer_id" "uuid",
    "channel" "public"."order_channel" NOT NULL,
    "origin_app" "public"."origin_app" NOT NULL,
    "external_source" "text",
    "external_reference" "text",
    "assisted_by_staff_id" "uuid",
    "pos_device_id" "uuid",
    "related_order_id" "uuid",
    "status" "public"."order_status" NOT NULL,
    "payment_status" "public"."order_payment_status" DEFAULT 'unpaid'::"public"."order_payment_status" NOT NULL,
    "contact_name" "text",
    "contact_email" "text",
    "contact_phone_e164" "text",
    "subtotal_cents" bigint NOT NULL,
    "discount_cents" bigint DEFAULT 0 NOT NULL,
    "tax_cents" bigint DEFAULT 0 NOT NULL,
    "fee_cents" bigint DEFAULT 0 NOT NULL,
    "tip_cents" bigint DEFAULT 0 NOT NULL,
    "total_cents" bigint NOT NULL,
    "currency" character(3) DEFAULT 'USD'::"bpchar" NOT NULL,
    "customer_note" "text",
    "placed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "cancelled_at" timestamp with time zone,
    "cancelled_by" "uuid",
    "cancel_reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "pay_online" boolean DEFAULT false NOT NULL,
    "paid_online_at" timestamp with time zone,
    "catalogue_version" bigint,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "orders_cancel_reason_check" CHECK (("char_length"("cancel_reason") <= 300)),
    CONSTRAINT "orders_check" CHECK (("total_cents" = (((("subtotal_cents" - "discount_cents") + "tax_cents") + "fee_cents") + "tip_cents"))),
    CONSTRAINT "orders_check1" CHECK ((("channel" = ANY (ARRAY['pos'::"public"."order_channel", 'phone'::"public"."order_channel"])) = ("assisted_by_staff_id" IS NOT NULL))),
    CONSTRAINT "orders_check2" CHECK ((("channel" = 'integration'::"public"."order_channel") = ("external_source" IS NOT NULL))),
    CONSTRAINT "orders_check4" CHECK ((("channel" <> ALL (ARRAY['pos'::"public"."order_channel", 'phone'::"public"."order_channel"])) OR ("origin_app" = 'pos'::"public"."origin_app"))),
    CONSTRAINT "orders_check5" CHECK (("related_order_id" IS DISTINCT FROM "id")),
    CONSTRAINT "orders_contact_email_check" CHECK (("char_length"("contact_email") <= 254)),
    CONSTRAINT "orders_contact_name_check" CHECK (("char_length"("contact_name") <= 120)),
    CONSTRAINT "orders_contact_phone_e164_check" CHECK (("contact_phone_e164" ~ '^\+[1-9][0-9]{6,14}$'::"text")),
    CONSTRAINT "orders_customer_note_check" CHECK (("char_length"("customer_note") <= 500)),
    CONSTRAINT "orders_daily_number_check" CHECK (("daily_number" > 0)),
    CONSTRAINT "orders_discount_cents_check" CHECK (("discount_cents" >= 0)),
    CONSTRAINT "orders_external_reference_check" CHECK (("char_length"("external_reference") <= 120)),
    CONSTRAINT "orders_external_source_check" CHECK (("char_length"("external_source") <= 40)),
    CONSTRAINT "orders_fee_cents_check" CHECK (("fee_cents" >= 0)),
    CONSTRAINT "orders_online_origin_check" CHECK ((("channel" <> 'online'::"public"."order_channel") OR ("origin_app" = ANY (ARRAY['landing'::"public"."origin_app", 'kitchen'::"public"."origin_app", 'store'::"public"."origin_app"])))),
    CONSTRAINT "orders_order_ref_check" CHECK (("order_ref" ~ '^[A-Z]{2,4}-[0-9]{6}-[0-9]{1,6}$'::"text")),
    CONSTRAINT "orders_subtotal_cents_check" CHECK (("subtotal_cents" >= 0)),
    CONSTRAINT "orders_tax_cents_check" CHECK (("tax_cents" >= 0)),
    CONSTRAINT "orders_tip_cents_check" CHECK (("tip_cents" >= 0)),
    CONSTRAINT "orders_total_cents_check" CHECK (("total_cents" >= 0))
);


ALTER TABLE "public"."orders" OWNER TO "postgres";


COMMENT ON COLUMN "public"."orders"."pay_online" IS 'The customer chose Pay now. The order stays hidden from the Kitchen until paid_online_at (ADR-074).';



COMMENT ON COLUMN "public"."orders"."catalogue_version" IS 'The catalogue version the order was priced with (ADR-045). Null until the change log exists (L3).';



COMMENT ON COLUMN "public"."orders"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."orders"."origin" IS 'Where the row was made; never changes';



CREATE OR REPLACE FUNCTION "private"."can_see_pos_order"("p_order" "public"."orders") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select p_order.channel in ('pos', 'phone')
     and (p_order.assisted_by_staff_id = private.my_staff_id()
          or p_order.location_id = any (private.my_locations('orders.view.all')));
$$;


ALTER FUNCTION "private"."can_see_pos_order"("p_order" "public"."orders") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."can_see_staff"("p_staff_member_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select private.my_staff_id() is not null and (
    private.has_platform_permission('staff.view')
    or private.staff_member_outlets(p_staff_member_id) && private.my_outlets('staff.view')
  );
$$;


ALTER FUNCTION "private"."can_see_staff"("p_staff_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."can_write_banner_image"("p_name" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
  select case when p_name ~ '^banners/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
              then split_part(p_name, '/', 2)::uuid = any (private.my_divisions('promotions.manage'))
              else false end;
$_$;


ALTER FUNCTION "private"."can_write_banner_image"("p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."can_write_product_image"("p_name" "text") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_product uuid;
begin
  if p_name !~ '^products/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg|png)$' then
    return false;
  end if;
  v_product := split_part(p_name, '/', 2)::uuid;
  return exists (
    select 1 from public.products p
    where p.id = v_product
      and (p.created_by_division_id = any (private.my_divisions('catalogue.edit'))
           or exists (select 1 from public.division_offerings o
                      where o.product_id = p.id
                        and o.division_id = any (private.my_divisions('catalogue.edit'))))
  );
end;
$_$;


ALTER FUNCTION "private"."can_write_product_image"("p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."cancel_unpaid_card_order"("p_order_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_group public.fulfillment_groups;
  v_mov record;
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  for v_group in
    select * from public.fulfillment_groups
    where order_id = p_order_id and status not in ('cancelled', 'completed') order by label for update
  loop
    update public.fulfillment_groups set
      status = 'cancelled', hold_reason = null, version = version + 1, cancelled_at = now(), cancel_reason = p_reason
    where id = v_group.id;
    insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                     note)
    values (p_order_id, v_group.id, 'status_changed', v_group.status::text, 'cancelled', 'system', p_reason);
    for v_mov in
      select m.inventory_location_id, m.variant_id, m.quantity, m.order_item_id
      from public.inventory_movements m
      join public.order_items i on i.id = m.order_item_id
      where i.fulfillment_group_id = v_group.id and m.reason = 'sale'
      order by m.inventory_location_id, m.variant_id, m.order_item_id
    loop
      perform private.apply_movement(v_mov.inventory_location_id, v_mov.variant_id, -v_mov.quantity, 'return',
                                     true, v_mov.order_item_id, 'cancelled');
    end loop;
  end loop;
  update public.payments set status = 'cancelled' where order_id = p_order_id and status = 'pending';
  perform private.refresh_payment_status(p_order_id);
  perform private.refresh_order_status(p_order_id);
  perform private.audit('order.payment_not_completed', 'order', p_order_id,
                        jsonb_build_object('status', v_order.status),
                        jsonb_build_object('status', 'cancelled', 'reason', p_reason), null, v_order.location_id);
  perform private.signal_order(p_order_id);
end;
$$;


ALTER FUNCTION "private"."cancel_unpaid_card_order"("p_order_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."card_payment_closed"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if new.method = 'card_online' and new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update private.card_payment_checks set next_check_at = now() where payment_id = new.id;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."card_payment_closed"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."card_state_rank"("p_state" "text") RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select case
    when p_state is null then 0
    when p_state in ('requires_payment_method', 'requires_confirmation', 'requires_action') then 1
    when p_state in ('processing', 'requires_capture') then 2
    when p_state in ('succeeded', 'canceled') then 3
    else 0 end;
$$;


ALTER FUNCTION "private"."card_state_rank"("p_state" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_assignment_scope"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_scope public.role_scope;
begin
  select r.scope into v_scope from public.roles r where r.id = new.role_id;
  if (v_scope = 'platform' and new.division_id is not null)
     or (v_scope = 'division' and new.division_id is null) then
    raise exception 'MAKOLA_INVALID_SCOPE: a % role % a division', v_scope,
      case when v_scope = 'platform' then 'cannot take' else 'needs' end
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."check_assignment_scope"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_customer_auth_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if new.auth_user_id is not null and exists (
    select 1 from auth.users u
    where u.id = new.auth_user_id and u.raw_app_meta_data ->> 'account_type' = 'staff'
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: a staff account cannot be linked to a customer' using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."check_customer_auth_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_group_outlet"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if not exists (
    select 1 from public.division_locations dl join public.orders o on o.location_id = dl.location_id
    where dl.id = new.division_location_id and dl.division_id = new.division_id and o.id = new.order_id
  ) then
    raise exception 'MAKOLA_INVALID_SCOPE: a group''s outlet must match its division and the order''s location'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."check_group_outlet"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_item_division"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if not exists (
    select 1 from public.fulfillment_groups g where g.id = new.fulfillment_group_id and g.division_id = new.division_id
  ) then
    raise exception 'MAKOLA_INVALID_SCOPE: an item''s division must equal its group''s' using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."check_item_division"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_kitchen_offering"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if not exists (
    select 1 from public.division_offerings o join public.divisions d on d.id = o.division_id
    where o.id = new.offering_id and d.code = 'kitchen'
  ) then
    raise exception 'MAKOLA_INVALID_SCOPE: kitchen settings apply only to Kitchen offerings' using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."check_kitchen_offering"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_new_staff_fields"("p_username" "text", "p_display_name" "text", "p_roles" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_role jsonb;
  v_row public.roles;
begin
  if coalesce(p_username, '') !~ '^[a-z0-9][a-z0-9._-]{2,31}$' then
    raise exception 'MAKOLA_INVALID_INPUT: a username has 3 to 32 lower-case letters, digits, dots, dashes or underscores'
      using errcode = 'P0001';
  end if;
  if exists (select 1 from public.staff_members where username = p_username) then
    raise exception 'MAKOLA_INVALID_INPUT: that username is taken' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_display_name, ''))) not between 1 and 80 then
    raise exception 'MAKOLA_INVALID_INPUT: a name has 1 to 80 characters' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_roles) is distinct from 'array' or jsonb_array_length(p_roles) not between 1 and 10 then
    raise exception 'MAKOLA_INVALID_INPUT: give at least one role' using errcode = 'P0001';
  end if;
  for v_role in select * from jsonb_array_elements(p_roles) loop
    if jsonb_typeof(v_role) <> 'object' or exists (select 1 from jsonb_object_keys(v_role) k
                                                   where k not in ('role_key', 'division_id', 'location_id')) then
      raise exception 'MAKOLA_INVALID_INPUT: a role has role_key, division_id and location_id' using errcode = 'P0001';
    end if;
    select * into v_row from public.roles r where r.key = v_role ->> 'role_key' and r.archived_at is null;
    if v_row.id is null then
      raise exception 'MAKOLA_INVALID_INPUT: unknown role' using errcode = 'P0001';
    end if;
    perform private.check_role_scope(v_row, nullif(v_role ->> 'division_id', '')::uuid,
                                     nullif(v_role ->> 'location_id', '')::uuid);
  end loop;
end;
$_$;


ALTER FUNCTION "private"."check_new_staff_fields"("p_username" "text", "p_display_name" "text", "p_roles" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_offering_outlet"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if not exists (
    select 1 from public.division_offerings o
    join public.division_locations dl on dl.division_id = o.division_id
    where o.id = new.offering_id and dl.id = new.division_location_id
  ) then
    raise exception 'MAKOLA_INVALID_SCOPE: the outlet belongs to another division' using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."check_offering_outlet"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_offering_price"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.division_offerings o
      join public.product_variants v on v.product_id = o.product_id
      where o.id = new.offering_id and v.id = new.variant_id
    ) then
      raise exception 'MAKOLA_INVALID_INPUT: the variant belongs to another product' using errcode = 'P0001';
    end if;
  elsif lower(new.effective) is distinct from lower(old.effective)
        or lower_inc(new.effective) <> lower_inc(old.effective) then
    raise exception 'MAKOLA_IMMUTABLE: a price''s start cannot change; only its end may be set'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."check_offering_price"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_offering_sellable"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if tg_table_name = 'product_variants' then
    perform private.assert_offering_sellable(o.id)
    from public.division_offerings o where o.product_id = new.product_id;
  elsif tg_table_name = 'division_offerings' then
    perform private.assert_offering_sellable(new.id);
  else
    perform private.assert_offering_sellable(new.offering_id);
  end if;
  return null;
end;
$$;


ALTER FUNCTION "private"."check_offering_sellable"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_offering_stock"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_offering uuid;
begin
  if tg_table_name = 'division_offerings' then
    v_offering := new.id;
  else
    v_offering := new.offering_id;
  end if;
  if exists (
    select 1 from public.division_offerings o
    join public.offering_locations ol on ol.offering_id = o.id
    where o.id = v_offering and o.inventory_mode <> 'untracked'
      and ol.is_listed and ol.inventory_location_id is null
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: a tracked offering needs an inventory location at every listed outlet'
      using errcode = 'P0001';
  end if;
  return null;
end;
$$;


ALTER FUNCTION "private"."check_offering_stock"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_order_totals"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_bad text;
begin
  if tg_table_name = 'orders' then
    select 'order ' || o.order_ref into v_bad
    from public.orders o
    left join lateral (
      select coalesce(sum(subtotal_cents), 0) s, coalesce(sum(discount_cents), 0) d, coalesce(sum(tax_cents), 0) t,
             coalesce(sum(fee_cents), 0) f, coalesce(sum(tip_cents), 0) p, coalesce(sum(total_cents), 0) tot
      from public.fulfillment_groups g where g.order_id = o.id
    ) g on true
    where o.id = new.id
      and (o.subtotal_cents, o.discount_cents, o.tax_cents, o.fee_cents, o.tip_cents, o.total_cents)
          is distinct from (g.s, g.d, g.t, g.f, g.p, g.tot);
  else
    select 'group ' || g.label into v_bad
    from public.fulfillment_groups g
    left join lateral (
      select coalesce(sum(line_subtotal_cents), 0) s,
             coalesce(sum(line_discount_cents + order_discount_alloc_cents), 0) d,
             coalesce(sum(tax_cents), 0) t, count(*) n
      from public.order_items i where i.fulfillment_group_id = g.id
    ) i on true
    where g.id = new.id
      and (i.n = 0 or (g.subtotal_cents, g.discount_cents, g.tax_cents) is distinct from (i.s, i.d, i.t));
  end if;
  if v_bad is not null then
    raise exception 'MAKOLA_INVALID_INPUT: % does not reconcile with its parts', v_bad using errcode = 'P0001';
  end if;
  return null;
end;
$$;


ALTER FUNCTION "private"."check_order_totals"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_product_variants"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_product uuid;
  v_live integer;
  v_defaults integer;
begin
  -- IF, not CASE: a CASE expression would be planned against both record shapes.
  if tg_table_name = 'products' then
    v_product := new.id;
  elsif tg_op = 'DELETE' then
    v_product := old.product_id;
  else
    v_product := new.product_id;
  end if;
  if not exists (select 1 from public.products where id = v_product) then
    return null;  -- the product itself was deleted (cascade)
  end if;
  select count(*), count(*) filter (where is_default)
    into v_live, v_defaults
  from public.product_variants
  where product_id = v_product and archived_at is null;

  if v_live = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: a product needs at least one variant' using errcode = 'P0001';
  end if;
  if v_defaults <> 1 then
    raise exception 'MAKOLA_INVALID_INPUT: a product needs exactly one default variant' using errcode = 'P0001';
  end if;
  return null;
end;
$$;


ALTER FUNCTION "private"."check_product_variants"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_quantity"("p_variant_id" "uuid", "p_quantity" numeric) RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_step numeric;
  v_uom public.uom;
begin
  select quantity_step, unit_of_measure into v_step, v_uom
  from public.product_variants where id = p_variant_id;
  if v_step is null then
    raise exception 'MAKOLA_INVALID_INPUT: unknown variant' using errcode = 'P0001';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 99999 then
    raise exception 'MAKOLA_INVALID_INPUT: quantity must be more than zero' using errcode = 'P0001';
  end if;
  if mod(p_quantity, v_step) <> 0 then
    raise exception 'MAKOLA_INVALID_INPUT: quantity % is not a multiple of % %', p_quantity, v_step, v_uom
      using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."check_quantity"("p_variant_id" "uuid", "p_quantity" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_refund_total"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_amount bigint;
  v_refunded bigint;
begin
  select p.amount_cents into v_amount from public.payments p where p.id = new.payment_id;
  select coalesce(sum(r.amount_cents), 0) into v_refunded
  from public.refunds r where r.payment_id = new.payment_id and r.status = 'succeeded';
  if v_refunded > v_amount then
    raise exception 'MAKOLA_INVALID_INPUT: refunds (% cents) exceed the payment (% cents)', v_refunded, v_amount
      using errcode = 'P0001';
  end if;
  return null;
end;
$$;


ALTER FUNCTION "private"."check_refund_total"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."roles" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "key" "text" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "scope" "public"."role_scope" NOT NULL,
    "is_system" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "archived_at" timestamp with time zone,
    CONSTRAINT "roles_description_check" CHECK (("char_length"("description") <= 300)),
    CONSTRAINT "roles_key_check" CHECK ((("key" ~ '^[a-z][a-z0-9_]*$'::"text") AND ("char_length"("key") <= 40))),
    CONSTRAINT "roles_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 80))),
    CONSTRAINT "roles_system_not_archived" CHECK (((NOT "is_system") OR ("archived_at" IS NULL)))
);


ALTER TABLE "public"."roles" OWNER TO "postgres";


COMMENT ON COLUMN "public"."roles"."scope" IS 'platform: assigned without a division; division: assigned to one division; any: either (pos_supervisor). Enforced by a trigger on staff_role_assignments.';



CREATE OR REPLACE FUNCTION "private"."check_role_scope"("p_role" "public"."roles", "p_division_id" "uuid", "p_location_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if p_role.scope = 'division' and p_division_id is null then
    raise exception 'MAKOLA_INVALID_INPUT: % needs a division', p_role.name using errcode = 'P0001';
  end if;
  if p_role.scope = 'platform' and p_division_id is not null then
    raise exception 'MAKOLA_INVALID_INPUT: % covers every division; choose no division', p_role.name
      using errcode = 'P0001';
  end if;
  if p_division_id is not null and not exists (select 1 from public.divisions where id = p_division_id) then
    raise exception 'MAKOLA_INVALID_INPUT: unknown division' using errcode = 'P0001';
  end if;
  if p_location_id is not null
     and not exists (select 1 from public.locations where id = p_location_id and is_active) then
    raise exception 'MAKOLA_INVALID_INPUT: unknown location' using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."check_role_scope"("p_role" "public"."roles", "p_division_id" "uuid", "p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_same_division"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_a uuid;
  v_b uuid;
begin
  if tg_table_name = 'category_assignments' then
    select division_id into v_a from public.categories where id = new.category_id;
    select division_id into v_b from public.division_offerings where id = new.offering_id;
  elsif tg_table_name = 'offering_modifier_groups' then
    select division_id into v_a from public.modifier_groups where id = new.group_id;
    select division_id into v_b from public.division_offerings where id = new.offering_id;
  elsif tg_table_name = 'categories' then
    if new.parent_id is null then
      return new;
    end if;
    v_a := new.division_id;
    select division_id into v_b from public.categories where id = new.parent_id;
  end if;
  if v_a is distinct from v_b then
    raise exception 'MAKOLA_INVALID_SCOPE: % must stay within one division', tg_table_name using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."check_same_division"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_staff_auth_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if not exists (
    select 1 from auth.users u
    where u.id = new.auth_user_id
      and u.raw_app_meta_data ->> 'account_type' = 'staff'
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: staff_members.auth_user_id must reference a staff account'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."check_staff_auth_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."check_workspace_permissions"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if exists (
    select 1 from unnest(new.required_all || new.required_any) k(key)
    where not exists (select 1 from public.permissions p where p.key = k.key)
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: workspace % names an unknown permission', new.key
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."check_workspace_permissions"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."clean_staff_details"("p_details" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_limits constant jsonb := '{"first_name": 39, "last_name": 39, "email": 254, "phone": 30, "job_title": 80,
    "start_date": 10, "employment_type": 20, "staff_number": 30, "emergency_name": 80, "emergency_phone": 30,
    "emergency_relationship": 40, "date_of_birth": 10, "address": 300, "notes": 1000}'::jsonb;
  v_key text;
  v_value text;
  v_date date;
  v_out jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(coalesce(p_details, '{}')) <> 'object' then
    raise exception 'MAKOLA_INVALID_INPUT: check the details' using errcode = 'P0001';
  end if;
  for v_key in select jsonb_object_keys(coalesce(p_details, '{}')) loop
    if not v_limits ? v_key or jsonb_typeof(p_details -> v_key) not in ('string', 'null') then
      raise exception 'MAKOLA_INVALID_INPUT: check the details' using errcode = 'P0001';
    end if;
    v_value := nullif(btrim(p_details ->> v_key), '');
    if char_length(v_value) > (v_limits ->> v_key)::integer then
      raise exception 'MAKOLA_INVALID_INPUT: the % is too long', replace(v_key, '_', ' ') using errcode = 'P0001';
    end if;
    if v_key = 'first_name' and v_value is null then
      raise exception 'MAKOLA_INVALID_INPUT: give a first name' using errcode = 'P0001';
    end if;
    if v_key = 'email' and v_value !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'MAKOLA_INVALID_INPUT: check the email' using errcode = 'P0001';
    end if;
    if v_key in ('phone', 'emergency_phone')
       and (v_value !~ '^\+?[0-9 ().-]+$' or char_length(regexp_replace(v_value, '\D', '', 'g')) not between 7 and 15) then
      raise exception 'MAKOLA_INVALID_INPUT: check the %', replace(v_key, '_', ' ') using errcode = 'P0001';
    end if;
    if v_key = 'employment_type' and v_value not in ('full_time', 'part_time', 'temporary') then
      raise exception 'MAKOLA_INVALID_INPUT: check the employment type' using errcode = 'P0001';
    end if;
    if v_key in ('start_date', 'date_of_birth') and v_value is not null then
      begin
        v_date := case when v_value ~ '^\d{4}-\d{2}-\d{2}$' then v_value::date end;
      exception when others then
        v_date := null;
      end;
      if v_date is null or v_date < date '1900-01-01'
         or v_date > (case when v_key = 'start_date' then current_date + 730 else current_date end) then
        raise exception 'MAKOLA_INVALID_INPUT: check the %', replace(v_key, '_', ' ') using errcode = 'P0001';
      end if;
    end if;
    v_out := v_out || jsonb_build_object(v_key, v_value);
  end loop;
  return v_out;
end;
$_$;


ALTER FUNCTION "private"."clean_staff_details"("p_details" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."clear_address_point"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if (new.line1, new.line2, new.city, new.region, new.postal_code, new.country)
     is distinct from (old.line1, old.line2, old.city, old.region, old.postal_code, old.country)
     and (new.latitude, new.longitude) is not distinct from (old.latitude, old.longitude) then
    new.latitude := null;
    new.longitude := null;
    new.geocoded_at := null;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."clear_address_point"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."clock_time"("p" "text", "p_closing" boolean) RETURNS time without time zone
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $_$
declare
  v time;
begin
  if p is null or p !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'MAKOLA_INVALID_INPUT: give times as HH:MM' using errcode = 'P0001';
  end if;
  v := p::time;
  if p_closing and v = '00:00' then
    return '24:00'::time;
  end if;
  return v;
end;
$_$;


ALTER FUNCTION "private"."clock_time"("p" "text", "p_closing" boolean) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."fulfillment_groups" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "division_location_id" "uuid" NOT NULL,
    "division_id" "uuid" NOT NULL,
    "label" "text" NOT NULL,
    "method" "public"."fulfillment_method" NOT NULL,
    "status" "public"."fulfillment_status" NOT NULL,
    "hold_reason" "public"."hold_reason",
    "scheduled_for" timestamp with time zone,
    "release_at" timestamp with time zone NOT NULL,
    "delivery_address" "jsonb",
    "subtotal_cents" bigint NOT NULL,
    "discount_cents" bigint DEFAULT 0 NOT NULL,
    "tax_cents" bigint DEFAULT 0 NOT NULL,
    "fee_cents" bigint DEFAULT 0 NOT NULL,
    "tip_cents" bigint DEFAULT 0 NOT NULL,
    "total_cents" bigint NOT NULL,
    "prep_estimate_minutes" integer,
    "released_at" timestamp with time zone,
    "accepted_at" timestamp with time zone,
    "started_at" timestamp with time zone,
    "ready_at" timestamp with time zone,
    "completed_at" timestamp with time zone,
    "cancelled_at" timestamp with time zone,
    "cancel_reason" "text",
    "version" integer DEFAULT 1 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    "charge_kept" boolean DEFAULT false NOT NULL,
    CONSTRAINT "fulfillment_groups_cancel_reason_check" CHECK (("char_length"("cancel_reason") <= 300)),
    CONSTRAINT "fulfillment_groups_check" CHECK (("total_cents" = (((("subtotal_cents" - "discount_cents") + "tax_cents") + "fee_cents") + "tip_cents"))),
    CONSTRAINT "fulfillment_groups_check1" CHECK ((("status" = 'held'::"public"."fulfillment_status") = ("hold_reason" IS NOT NULL))),
    CONSTRAINT "fulfillment_groups_check2" CHECK ((("method" = 'delivery'::"public"."fulfillment_method") = ("delivery_address" IS NOT NULL))),
    CONSTRAINT "fulfillment_groups_check3" CHECK ((("status" <> 'cancelled'::"public"."fulfillment_status") OR ("cancelled_at" IS NOT NULL))),
    CONSTRAINT "fulfillment_groups_delivery_address_check" CHECK ((("delivery_address" IS NULL) OR (("jsonb_typeof"("delivery_address") = 'object'::"text") AND ("delivery_address" ?& ARRAY['line1'::"text", 'city'::"text", 'region'::"text", 'postal_code'::"text"])))),
    CONSTRAINT "fulfillment_groups_discount_cents_check" CHECK (("discount_cents" >= 0)),
    CONSTRAINT "fulfillment_groups_fee_cents_check" CHECK (("fee_cents" >= 0)),
    CONSTRAINT "fulfillment_groups_label_check" CHECK (("char_length"("label") <= 20)),
    CONSTRAINT "fulfillment_groups_prep_estimate_minutes_check" CHECK ((("prep_estimate_minutes" >= 0) AND ("prep_estimate_minutes" <= 1440))),
    CONSTRAINT "fulfillment_groups_subtotal_cents_check" CHECK (("subtotal_cents" >= 0)),
    CONSTRAINT "fulfillment_groups_tax_cents_check" CHECK (("tax_cents" >= 0)),
    CONSTRAINT "fulfillment_groups_tip_cents_check" CHECK (("tip_cents" >= 0)),
    CONSTRAINT "fulfillment_groups_total_cents_check" CHECK (("total_cents" >= 0)),
    CONSTRAINT "fulfillment_groups_version_check" CHECK (("version" > 0))
);


ALTER TABLE "public"."fulfillment_groups" OWNER TO "postgres";


COMMENT ON COLUMN "public"."fulfillment_groups"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."fulfillment_groups"."origin" IS 'Where the row was made; never changes';



COMMENT ON COLUMN "public"."fulfillment_groups"."charge_kept" IS 'Cancelled as not collected: the customer still owes for it and nothing is refunded (ADR-052, ADR-090).';



CREATE OR REPLACE FUNCTION "private"."collect_by"("p_group" "public"."fulfillment_groups") RETURNS timestamp with time zone
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select c.collect_by from private.order_collection(p_group.order_id) c
  where p_group.status = 'ready' and p_group.method = 'pickup' and p_group.ready_at is not null;
$$;


ALTER FUNCTION "private"."collect_by"("p_group" "public"."fulfillment_groups") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."consume_approval"("p_approval_id" "uuid", "p_action_key" "text", "p_target_type" "text", "p_target_id" "uuid", "p_division_location_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_approver uuid;
begin
  update public.approvals a
  set used_at = now()
  where a.id = p_approval_id
    and a.used_at is null
    and a.expires_at > now()
    and a.action_key = p_action_key
    and a.target_type = p_target_type
    and a.target_id = p_target_id
    and a.division_location_id = p_division_location_id
    and a.requested_by_session = private.jwt_session_id()
    and exists (select 1 from public.staff_members sm where sm.id = a.approver_staff_id and sm.status = 'active')
  returning a.approver_staff_id into v_approver;

  if v_approver is null then
    raise exception 'MAKOLA_APPROVAL_INVALID: approval unknown, used, expired or for another action'
      using errcode = 'P0001';
  end if;
  return v_approver;
end;
$$;


ALTER FUNCTION "private"."consume_approval"("p_approval_id" "uuid", "p_action_key" "text", "p_target_type" "text", "p_target_id" "uuid", "p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."create_product"("p" "jsonb", "p_division_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_name text := private.jtext(p, 'name', 120);
  v_slug text := coalesce(private.slugify(private.jtext(p, 'slug', 90)), private.slugify(v_name));
  v_base text;
  v_n integer := 1;
  v_id uuid;
  v_variants jsonb := private.jarray(p, 'variants', 50);
begin
  if jsonb_typeof(p) is distinct from 'object' then
    raise exception 'MAKOLA_INVALID_INPUT: product must be an object' using errcode = 'P0001';
  end if;
  if v_name is null then
    raise exception 'MAKOLA_INVALID_INPUT: product name is required' using errcode = 'P0001';
  end if;
  if v_slug is null then
    raise exception 'MAKOLA_INVALID_INPUT: the product name needs a letter or digit' using errcode = 'P0001';
  end if;
  v_base := v_slug;
  while exists (select 1 from public.products where slug = v_slug) loop
    v_n := v_n + 1;
    v_slug := left(v_base, 80) || '-' || v_n;
  end loop;

  insert into public.products (slug, name, description, kind, brand, created_by_division_id)
  values (
    v_slug, v_name, private.jtext(p, 'description', 2000),
    coalesce(private.jtext(p, 'kind', 20)::public.product_kind, 'other'),
    private.jtext(p, 'brand', 80), p_division_id
  )
  returning id into v_id;

  if jsonb_array_length(v_variants) = 0 then
    v_variants := '[{"name": "Regular", "is_default": true}]'::jsonb;
  elsif jsonb_array_length(v_variants) = 1 and not (v_variants -> 0 ? 'is_default') then
    v_variants := jsonb_build_array((v_variants -> 0) || '{"is_default": true}'::jsonb);
  end if;
  perform private.save_variants(v_id, v_variants);
  return v_id;
exception
  when invalid_text_representation then
    raise exception 'MAKOLA_INVALID_INPUT: unknown product kind' using errcode = 'P0001';
end;
$$;


ALTER FUNCTION "private"."create_product"("p" "jsonb", "p_division_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."create_reward_program"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  insert into public.reward_programs (division_id) values (new.id) on conflict (division_id) do nothing;
  return new;
end;
$$;


ALTER FUNCTION "private"."create_reward_program"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."offering_prices" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "offering_id" "uuid" NOT NULL,
    "variant_id" "uuid" NOT NULL,
    "location_id" "uuid",
    "price_cents" bigint NOT NULL,
    "compare_at_cents" bigint,
    "currency" character(3) DEFAULT 'USD'::"bpchar" NOT NULL,
    "effective" "tstzrange" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "offering_prices_compare_at_cents_check" CHECK ((("compare_at_cents" >= 0) AND ("compare_at_cents" <= 10000000))),
    CONSTRAINT "offering_prices_currency_check" CHECK (("currency" ~ '^[A-Z]{3}$'::"text")),
    CONSTRAINT "offering_prices_effective_check" CHECK (((NOT "isempty"("effective")) AND ("lower"("effective") IS NOT NULL))),
    CONSTRAINT "offering_prices_price_cents_check" CHECK ((("price_cents" >= 0) AND ("price_cents" <= 10000000)))
);


ALTER TABLE "public"."offering_prices" OWNER TO "postgres";


COMMENT ON TABLE "public"."offering_prices" IS 'Never updated in place: api.set_offering_price closes the current range and inserts a new row.';



CREATE OR REPLACE FUNCTION "private"."current_price"("p_offering_id" "uuid", "p_variant_id" "uuid", "p_location_id" "uuid", "p_at" timestamp with time zone DEFAULT "now"()) RETURNS "public"."offering_prices"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select x.*
  from public.offering_prices x
  where x.offering_id = p_offering_id
    and x.variant_id = p_variant_id
    and (x.location_id = p_location_id or x.location_id is null)
    and x.effective @> p_at
  order by x.location_id nulls last
  limit 1;
$$;


ALTER FUNCTION "private"."current_price"("p_offering_id" "uuid", "p_variant_id" "uuid", "p_location_id" "uuid", "p_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."custom_role"("p_role_id" "uuid") RETURNS "public"."roles"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  r public.roles;
begin
  select * into r from public.roles where id = p_role_id and archived_at is null for update;
  if r.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such role' using errcode = 'P0001';
  end if;
  if r.is_system then
    raise exception 'MAKOLA_INVALID_INPUT: ready-made roles cannot be changed; copy it instead' using errcode = 'P0001';
  end if;
  -- As private.staff_target: nobody changes their own access.
  if exists (select 1 from public.staff_role_assignments a
             where a.role_id = r.id and a.revoked_at is null and a.staff_member_id = private.my_staff_id()) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot change your own access; ask another admin' using errcode = 'P0001';
  end if;
  return r;
end;
$$;


ALTER FUNCTION "private"."custom_role"("p_role_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."customer_auth_throttled"("p_kind" "text", "p_email_hash" "text", "p_ip_hash" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  perform pg_advisory_xact_lock(hashtextextended('makola.customer_auth:' || p_kind || ':' || p_email_hash, 0));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('makola.customer_auth_ip:' || p_kind || ':' || p_ip_hash, 0));
  end if;
  return case p_kind
    when 'sign_in' then
      (select count(*) from private.customer_auth_attempts a
       where a.kind = 'sign_in' and a.email_hash = p_email_hash and a.succeeded is distinct from true
         and a.created_at > greatest(now() - interval '15 minutes',
               coalesce((select max(b.created_at) from private.customer_auth_attempts b
                         where b.kind = 'sign_in' and b.email_hash = p_email_hash and b.succeeded), '-infinity'))) >= 5
      or (p_ip_hash is not null and
          (select count(*) from private.customer_auth_attempts a
           where a.kind = 'sign_in' and a.ip_hash = p_ip_hash and a.succeeded is distinct from true
             and a.created_at > now() - interval '15 minutes') >= 20)
    else
      (select count(*) from private.customer_auth_attempts a
       where a.kind = p_kind and a.email_hash = p_email_hash and a.created_at > now() - interval '1 hour') >= 3
      or (p_ip_hash is not null and
          (select count(*) from private.customer_auth_attempts a
           where a.kind = p_kind and a.ip_hash = p_ip_hash and a.created_at > now() - interval '1 hour') >= 10)
  end;
end;
$$;


ALTER FUNCTION "private"."customer_auth_throttled"("p_kind" "text", "p_email_hash" "text", "p_ip_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."customer_can_cancel"("p_order_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select o.status <> 'cancelled'
    and not exists (select 1 from public.payments p
                    where p.order_id = o.id and p.status in ('authorized', 'succeeded'))
    and exists (select 1 from public.fulfillment_groups g where g.order_id = o.id and g.status <> 'cancelled')
    and not exists (
      select 1 from public.fulfillment_groups g
      join public.division_locations dl on dl.id = g.division_location_id
      where g.order_id = o.id and g.status <> 'cancelled'
        and (g.status not in ('pending', 'held')
             or now() >= o.placed_at + make_interval(mins => dl.customer_cancel_window_minutes)))
  from public.orders o where o.id = p_order_id;
$$;


ALTER FUNCTION "private"."customer_can_cancel"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."customer_cancel"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_group public.fulfillment_groups;
  v_actor record;
  v_mov record;
begin
  perform 1 from public.orders where id = p_order_id for update;
  perform 1 from public.fulfillment_groups where order_id = p_order_id order by id for update;
  if not private.customer_can_cancel(p_order_id) then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: this order can no longer be cancelled online' using errcode = 'P0001';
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

    for v_mov in
      select m.inventory_location_id, m.variant_id, m.quantity, m.order_item_id
      from public.inventory_movements m
      join public.order_items i on i.id = m.order_item_id
      where i.fulfillment_group_id = v_group.id and m.reason = 'sale'
      order by m.inventory_location_id, m.variant_id, m.order_item_id
    loop
      perform private.apply_movement(v_mov.inventory_location_id, v_mov.variant_id, -v_mov.quantity, 'return',
                                     true, v_mov.order_item_id, 'cancelled');
    end loop;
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


ALTER FUNCTION "private"."customer_cancel"("p_order_id" "uuid") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."customers" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "auth_user_id" "uuid",
    "full_name" "text",
    "email" "extensions"."citext",
    "email_normalized" "text" GENERATED ALWAYS AS ("lower"("btrim"(("email")::"text"))) STORED,
    "phone_e164" "text",
    "marketing_opt_in" boolean DEFAULT false NOT NULL,
    "merged_into_id" "uuid",
    "blocked_at" timestamp with time zone,
    "blocked_reason" "text",
    "created_via" "public"."customer_created_via" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "customers_blocked_reason_check" CHECK (("char_length"("blocked_reason") <= 300)),
    CONSTRAINT "customers_check" CHECK (("merged_into_id" IS DISTINCT FROM "id")),
    CONSTRAINT "customers_check1" CHECK ((("blocked_at" IS NULL) = ("blocked_reason" IS NULL))),
    CONSTRAINT "customers_email_check" CHECK ((("char_length"(("email")::"text") <= 254) AND ("email" OPERATOR("extensions".~) '^[^@\s]+@[^@\s]+\.[^@\s]+$'::"extensions"."citext"))),
    CONSTRAINT "customers_full_name_check" CHECK ((("char_length"("full_name") >= 1) AND ("char_length"("full_name") <= 120))),
    CONSTRAINT "customers_phone_e164_check" CHECK (("phone_e164" ~ '^\+[1-9][0-9]{6,14}$'::"text"))
);


ALTER TABLE "public"."customers" OWNER TO "postgres";


COMMENT ON COLUMN "public"."customers"."auth_user_id" IS 'Null for guest and POS-created customers. SET NULL on account deletion (after anonymisation); not an order snapshot.';



CREATE OR REPLACE FUNCTION "private"."customer_for_update"("p_customer_id" "uuid") RETURNS "public"."customers"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.customers;
begin
  select * into v from public.customers where id = p_customer_id for update;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such customer' using errcode = 'P0001';
  end if;
  if v.merged_into_id is not null then
    raise exception 'MAKOLA_INVALID_INPUT: this guest record belongs to an account now' using errcode = 'P0001';
  end if;
  return v;
end;
$$;


ALTER FUNCTION "private"."customer_for_update"("p_customer_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."customer_order_view"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'order_ref', o.order_ref,
    'display_number', o.display_number,
    'status', o.status,
    'payment_status', o.payment_status,
    'placed_at', o.placed_at,
    'contact_name', o.contact_name,
    'customer_note', o.customer_note,
    'subtotal_cents', o.subtotal_cents,
    'discount_cents', o.discount_cents,
    'tax_cents', o.tax_cents,
    'fee_cents', o.fee_cents,
    'tip_cents', o.tip_cents,
    'total_cents', o.total_cents,
    'owed_cents', private.order_owed_cents(o.id),
    'due_cents', private.order_due_cents(o.id),
    'can_cancel', private.customer_can_cancel(o.id),
    -- ADR-074: Pay now, its card payment, and refunds.
    'pay_online', o.pay_online,
    'payment', (select jsonb_build_object(
                  'id', p.id, 'status', p.status, 'amount_cents', p.amount_cents, 'expires_at', p.expires_at,
                  'provider_state', p.provider_state, 'failure_message', p.failure_message,
                  'card_brand', p.card_brand, 'card_last4', p.card_last4, 'wallet', p.wallet)
                from public.payments p where p.order_id = o.id and p.method = 'card_online'
                order by p.created_at desc limit 1),
    'refunded_cents', (select coalesce(sum(r.amount_cents), 0) from public.refunds r
                       where r.order_id = o.id and r.status = 'succeeded'),
    'cancel_until', (select min(o.placed_at + make_interval(mins => dl.customer_cancel_window_minutes))
                     from public.fulfillment_groups g
                     join public.division_locations dl on dl.id = g.division_location_id
                     where g.order_id = o.id and g.status in ('pending', 'held')),
    'location', (select jsonb_build_object('name', l.name, 'address_line1', l.address_line1, 'city', l.city,
                                           'region', l.region, 'postal_code', l.postal_code, 'timezone', l.timezone)
                 from public.locations l where l.id = o.location_id),
    'groups', (select jsonb_agg(jsonb_build_object(
                 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', g.status, 'scheduled_for', g.scheduled_for,
                 'ready_estimate', case
                   when g.status in ('ready', 'completed', 'cancelled') then null
                   when g.scheduled_for is not null then g.scheduled_for
                   else coalesce(g.accepted_at, g.released_at, o.placed_at)
                        + make_interval(mins => coalesce(g.prep_estimate_minutes, 0)) end,
                 'ready_at', g.ready_at, 'completed_at', g.completed_at, 'cancelled_at', g.cancelled_at,
                 'total_cents', g.total_cents, 'owed_cents', private.group_owed_cents(g),
                 'cancel_reason', case when g.status = 'cancelled' then g.cancel_reason end,
                 'items', (select jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant_name', i.variant_name, 'quantity', i.quantity,
                             'line_subtotal_cents', i.line_subtotal_cents, 'line_total_cents', i.line_total_cents,
                             'removed', private.item_removed(i.id),
                             'modifiers', (select coalesce(jsonb_agg(m.option_name order by m.option_name), '[]')
                                           from public.order_item_modifiers m where m.order_item_id = i.id))
                           order by i.line_number)
                           from public.order_items i where i.fulfillment_group_id = g.id))
               order by g.label)
               from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
               where g.order_id = o.id)
  )
  from public.orders o where o.id = p_order_id;
$$;


ALTER FUNCTION "private"."customer_order_view"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."cutoff_approvals"("p" "jsonb", "p_key" "uuid", "p_consume" boolean) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_map jsonb := p -> 'cutoff_approvals';
  v_entry record;
  v_dl uuid;
  v_id uuid;
  v_approver uuid;
  v_out jsonb := '[]'::jsonb;
begin
  if v_map is null or jsonb_typeof(v_map) = 'null' then
    return v_out;
  end if;
  if jsonb_typeof(v_map) <> 'object' or (select count(*) from jsonb_object_keys(v_map)) > 10 then
    raise exception 'MAKOLA_INVALID_INPUT: cutoff_approvals must map outlets to approvals' using errcode = 'P0001';
  end if;
  if p_key is null then
    raise exception 'MAKOLA_INVALID_INPUT: an approval needs the order''s idempotency_key' using errcode = 'P0001';
  end if;
  for v_entry in select key, value from jsonb_each(v_map) loop
    begin
      v_dl := v_entry.key::uuid;
      v_id := (v_entry.value #>> '{}')::uuid;
    exception when invalid_text_representation then
      raise exception 'MAKOLA_INVALID_INPUT: cutoff_approvals must map outlets to approvals' using errcode = 'P0001';
    end;
    if p_consume then
      v_approver := private.consume_approval(v_id, 'pos.order.override_cutoff', 'order_request', p_key, v_dl);
    else
      select a.approver_staff_id into v_approver
      from public.approvals a
      where a.id = v_id and a.used_at is null and a.expires_at > now()
        and a.action_key = 'pos.order.override_cutoff' and a.target_type = 'order_request'
        and a.target_id = p_key and a.division_location_id = v_dl
        and a.requested_by_session = private.jwt_session_id();
      if v_approver is null then
        raise exception 'MAKOLA_APPROVAL_INVALID: approval unknown, used, expired or for another action'
          using errcode = 'P0001';
      end if;
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('division_location_id', v_dl, 'approver', v_approver));
  end loop;
  return v_out;
end;
$$;


ALTER FUNCTION "private"."cutoff_approvals"("p" "jsonb", "p_key" "uuid", "p_consume" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."daily_number"("p_origin" "public"."record_origin", "p_k" integer) RETURNS integer
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
begin
  if p_k is null or p_k < 1 then
    raise exception 'MAKOLA_INVALID_INPUT: the counter starts at 1' using errcode = 'P0001';
  end if;
  if p_k <= 3999 then
    return (case p_origin when 'site' then 1000 else 5000 end) + p_k;
  end if;
  if p_k <= 3999 + 39999 then
    return (case p_origin when 'site' then 10000 else 50000 end) + (p_k - 3999);
  end if;
  raise exception 'MAKOLA_RATE_LIMITED: today''s order numbers are used up' using errcode = 'P0001';
end;
$$;


ALTER FUNCTION "private"."daily_number"("p_origin" "public"."record_origin", "p_k" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."delivery_quote"("p_division_location_id" "uuid", "p_latitude" numeric, "p_longitude" numeric) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations;
  v_miles numeric;
  v_fee bigint;
begin
  select * into v from public.division_locations where id = p_division_location_id;
  if v.delivery_origin_latitude is null then
    raise exception 'MAKOLA_INVALID_INPUT: delivery is not set up at this outlet' using errcode = 'P0001';
  end if;
  if p_latitude is null or p_longitude is null then
    raise exception 'MAKOLA_INVALID_INPUT: that address could not be found on the map' using errcode = 'P0001';
  end if;
  v_miles := 3958.8 * 2 * asin(sqrt(
               power(sin(radians(p_latitude - v.delivery_origin_latitude) / 2), 2)
               + cos(radians(v.delivery_origin_latitude)) * cos(radians(p_latitude))
                 * power(sin(radians(p_longitude - v.delivery_origin_longitude) / 2), 2)));
  select t.fee_cents into v_fee
  from public.delivery_fee_tiers t
  where t.division_location_id = v.id and t.up_to_miles >= v_miles
  order by t.up_to_miles limit 1;
  if v_fee is null then
    raise exception 'MAKOLA_INVALID_INPUT: that address is outside the delivery area' using errcode = 'P0001';
  end if;
  return jsonb_build_object('distance_miles', round(v_miles, 2), 'fee_cents', v_fee);
end;
$$;


ALTER FUNCTION "private"."delivery_quote"("p_division_location_id" "uuid", "p_latitude" numeric, "p_longitude" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."derive_order_status"("p_statuses" "public"."fulfillment_status"[], "p_holds" "public"."hold_reason"[]) RETURNS "public"."order_status"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_live public.fulfillment_status[] := array(select s from unnest(p_statuses) s where s <> 'cancelled');
begin
  if cardinality(v_live) = 0 then
    return 'cancelled'::public.order_status;
  elsif v_live <@ array['completed']::public.fulfillment_status[] then
    return 'completed'::public.order_status;
  elsif v_live && array['accepted', 'preparing']::public.fulfillment_status[] then
    return 'in_progress'::public.order_status;
  elsif v_live && array['ready', 'out_for_delivery']::public.fulfillment_status[] then
    return case when v_live <@ array['ready', 'out_for_delivery', 'completed']::public.fulfillment_status[]
                then 'ready'::public.order_status else 'in_progress'::public.order_status end;
  elsif 'completed' = any (v_live) then
    return 'in_progress'::public.order_status;
  elsif v_live <@ array['held']::public.fulfillment_status[] then
    return case when array(select h from unnest(p_holds) h where h is not null)
                     <@ array['scheduled']::public.hold_reason[]
                then 'scheduled'::public.order_status else 'awaiting_payment'::public.order_status end;
  end if;
  return 'placed'::public.order_status;
end;
$$;


ALTER FUNCTION "private"."derive_order_status"("p_statuses" "public"."fulfillment_status"[], "p_holds" "public"."hold_reason"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."device_allows"("p_permission" "text", "p_division_location_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from public.devices d
    where d.id = nullif(current_setting('makola.device_id', true), '')::uuid
      and d.status = 'active'
      and d.kind = 'kds_display'
      and d.division_location_id = p_division_location_id
      and ((p_permission = 'orders.view' and 'kds.view' = any (d.capabilities))
           or (p_permission = 'orders.fulfill' and 'kds.transition' = any (d.capabilities)))
  );
$$;


ALTER FUNCTION "private"."device_allows"("p_permission" "text", "p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."random_topic"() RETURNS "text"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select encode(extensions.gen_random_bytes(16), 'hex');
$$;


ALTER FUNCTION "private"."random_topic"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."devices" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "kind" "public"."device_kind" NOT NULL,
    "location_id" "uuid" NOT NULL,
    "division_location_id" "uuid",
    "name" "text" NOT NULL,
    "status" "public"."device_status" DEFAULT 'pending_pairing'::"public"."device_status" NOT NULL,
    "capabilities" "public"."device_capability"[] DEFAULT '{}'::"public"."device_capability"[] NOT NULL,
    "token_hash" "bytea",
    "token_hash_previous" "bytea",
    "previous_valid_until" timestamp with time zone,
    "token_rotated_at" timestamp with time zone,
    "rotate_requested_at" timestamp with time zone,
    "signal_topic" "text" DEFAULT "private"."random_topic"() NOT NULL,
    "paired_at" timestamp with time zone,
    "revoked_at" timestamp with time zone,
    "revoked_by" "uuid",
    "revoke_reason" "text",
    "last_seen_at" timestamp with time zone,
    "app_version" "text",
    "platform_info" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "devices_app_version_check" CHECK (("char_length"("app_version") <= 40)),
    CONSTRAINT "devices_check" CHECK ((("kind" = 'kds_display'::"public"."device_kind") = ("division_location_id" IS NOT NULL))),
    CONSTRAINT "devices_check1" CHECK ((("status" <> 'active'::"public"."device_status") OR ("token_hash" IS NOT NULL))),
    CONSTRAINT "devices_check2" CHECK ((("status" = 'revoked'::"public"."device_status") = ("revoked_at" IS NOT NULL))),
    CONSTRAINT "devices_name_check" CHECK ((("char_length"("btrim"("name")) >= 1) AND ("char_length"("btrim"("name")) <= 60))),
    CONSTRAINT "devices_platform_info_check" CHECK ((("jsonb_typeof"("platform_info") = 'object'::"text") AND (("platform_info" - '{user_agent,screen}'::"text"[]) = '{}'::"jsonb") AND ("char_length"(("platform_info")::"text") <= 600))),
    CONSTRAINT "devices_revoke_reason_check" CHECK (("char_length"("revoke_reason") <= 300))
);


ALTER TABLE "public"."devices" OWNER TO "postgres";


COMMENT ON COLUMN "public"."devices"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."devices"."origin" IS 'Where the row was made; never changes';



CREATE OR REPLACE FUNCTION "private"."device_row"("p_device_id" "uuid") RETURNS "public"."devices"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.devices;
begin
  select * into v from public.devices where id = p_device_id for update;
  if v.id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such device' using errcode = 'P0001';
  end if;
  return v;
end;
$$;


ALTER FUNCTION "private"."device_row"("p_device_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."earn_reward_points"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_rp public.reward_programs;
  v_account uuid;
  v_points bigint;
  v_removed record;
begin
  if private.sync_applying() then
    return null;
  end if;
  select * into v_rp from public.reward_programs where division_id = new.division_id and is_active;
  if v_rp.id is null then
    return null;
  end if;
  v_account := private.reward_account((select o.customer_id from public.orders o where o.id = new.order_id));
  if v_account is null then
    return null;
  end if;
  select * into v_removed from private.group_removed(new.id);
  v_points := floor(greatest(new.subtotal_cents - new.discount_cents
                             - (v_removed.subtotal_cents - v_removed.discount_cents), 0)::numeric
                    * v_rp.points_per_dollar / 100);
  if v_points > 0 then
    insert into public.reward_ledger (customer_id, division_id, kind, points, order_id, fulfillment_group_id)
    values (v_account, new.division_id, 'earn', v_points, new.order_id, new.id)
    on conflict (fulfillment_group_id) where kind = 'earn' do nothing;
  end if;
  return null;
end;
$$;


ALTER FUNCTION "private"."earn_reward_points"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."end_families_on_status_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_family uuid;
begin
  for v_family in
    select f.id from private.staff_session_families f
    where f.staff_member_id = new.id and f.ended_at is null
  loop
    perform private.end_session_family(v_family, new.status::text);
  end loop;
  return new;
end;
$$;


ALTER FUNCTION "private"."end_families_on_status_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."end_session_family"("p_family_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  update private.staff_session_families
  set ended_at = now(), end_reason = p_reason
  where id = p_family_id and ended_at is null;

  delete from auth.sessions s
  using private.staff_sessions ss
  where ss.family_id = p_family_id and s.id = ss.session_id;
end;
$$;


ALTER FUNCTION "private"."end_session_family"("p_family_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."end_staff_sessions"("p_staff_member_id" "uuid", "p_reason" "text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_family uuid;
  v_count integer := 0;
begin
  for v_family in
    select f.id from private.staff_session_families f
    where f.staff_member_id = p_staff_member_id and f.ended_at is null
  loop
    perform private.end_session_family(v_family, p_reason);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;


ALTER FUNCTION "private"."end_staff_sessions"("p_staff_member_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."enforce_mutable_columns"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_allowed text[];
  v_changed text;
begin
  select coalesce(array_agg(column_name), '{}') into v_allowed
  from private.mutable_columns where table_name = tg_table_name;

  select key into v_changed
  from jsonb_each(to_jsonb(new)) n
  where key <> all (v_allowed) and n.value is distinct from to_jsonb(old) -> key
  limit 1;

  if v_changed is not null then
    raise exception 'MAKOLA_IMMUTABLE: %.% cannot be changed', tg_table_name, v_changed using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."enforce_mutable_columns"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."event_actor"() RETURNS TABLE("actor_kind" "public"."event_actor_kind", "actor_id" "uuid", "device_id" "uuid")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select
    case when nullif(current_setting('makola.device_id', true), '') is not null then 'device'
         when auth.uid() is null then 'system'
         when private.is_staff_jwt() then 'staff'
         else 'customer' end::public.event_actor_kind,
    coalesce(private.my_staff_id(), auth.uid()),
    coalesce(nullif(current_setting('makola.device_id', true), ''),
             nullif(current_setting('makola.pos_terminal_id', true), ''))::uuid;
$$;


ALTER FUNCTION "private"."event_actor"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."expire_reward_points"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_count integer;
begin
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


ALTER FUNCTION "private"."expire_reward_points"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."expire_uncollected"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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
        where g.status = 'ready' and g.method = 'pickup' and g.ready_at is not null) w
  join public.orders o on o.id = w.order_id
  cross join lateral private.order_collection(o.id) c
  where o.contact_email is not null and now() >= c.starts_at + make_interval(mins => c.minutes) / 2
  on conflict (dedupe_key) do nothing;

  for v_order_id in
    select distinct g.order_id from public.fulfillment_groups g
    where g.status = 'ready' and g.method = 'pickup' and now() > private.collect_by(g)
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
      where order_id = v_order_id and status = 'pending';
    end if;
    perform private.refresh_payment_status(v_order_id);
    perform private.refresh_order_status(v_order_id);
  end loop;
  return v_count;
end;
$$;


ALTER FUNCTION "private"."expire_uncollected"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."group_json"("p_group_id" "uuid", "p_staff" boolean) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'id', g.id, 'label', g.label, 'division_id', g.division_id, 'division_code', d.code,
    'division_location_id', g.division_location_id, 'method', g.method, 'status', g.status,
    'hold_reason', g.hold_reason, 'scheduled_for', g.scheduled_for, 'release_at', g.release_at,
    'version', g.version, 'subtotal_cents', g.subtotal_cents, 'discount_cents', g.discount_cents,
    'tax_cents', g.tax_cents, 'fee_cents', g.fee_cents, 'tip_cents', g.tip_cents, 'total_cents', g.total_cents,
    'owed_cents', private.group_owed_cents(g), 'charge_kept', g.charge_kept,
    'prep_estimate_minutes', g.prep_estimate_minutes, 'accepted_at', g.accepted_at, 'ready_at', g.ready_at,
    'completed_at', g.completed_at, 'cancelled_at', g.cancelled_at,
    'delivery_address', g.delivery_address,
    'items', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'id', i.id, 'line_number', i.line_number, 'name', i.product_name, 'variant_name', i.variant_name,
        'kitchen_name', case when p_staff then i.kitchen_name end, 'quantity', i.quantity,
        'unit_of_measure', i.unit_of_measure, 'unit_price_cents', i.unit_price_cents,
        'modifiers_unit_cents', i.modifiers_unit_cents, 'line_subtotal_cents', i.line_subtotal_cents,
        'discount_cents', i.line_discount_cents + i.order_discount_alloc_cents, 'tax_cents', i.tax_cents,
        'line_total_cents', i.line_total_cents, 'notes', i.notes,
        'removed', private.item_removed(i.id),
        'requires_preparation', case when p_staff then i.requires_preparation end,
        'prep_station_id', case when p_staff then i.prep_station_id end,
        'modifiers', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                         'group', m.group_name, 'option', m.option_name,
                         'kitchen_name', case when p_staff then m.kitchen_name end,
                         'price_delta_cents', m.price_delta_cents)) order by m.group_name, m.option_name), '[]')
                      from public.order_item_modifiers m where m.order_item_id = i.id)
      )) order by i.line_number)
      from public.order_items i where i.fulfillment_group_id = g.id), '[]')
  )
  from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
  where g.id = p_group_id;
$$;


ALTER FUNCTION "private"."group_json"("p_group_id" "uuid", "p_staff" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."group_owed_cents"("p_group" "public"."fulfillment_groups") RETURNS bigint
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select case when p_group.status = 'cancelled' and not p_group.charge_kept then 0::bigint
              else p_group.total_cents - (select r.total_cents from private.group_removed(p_group.id) r) end;
$$;


ALTER FUNCTION "private"."group_owed_cents"("p_group" "public"."fulfillment_groups") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."group_removed"("p_group_id" "uuid") RETURNS TABLE("quantity" numeric, "subtotal_cents" bigint, "discount_cents" bigint, "tax_cents" bigint, "total_cents" bigint)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(sum(r.quantity), 0), coalesce(sum(r.subtotal_cents), 0)::bigint,
         coalesce(sum(r.discount_cents), 0)::bigint, coalesce(sum(r.tax_cents), 0)::bigint,
         coalesce(sum(r.total_cents), 0)::bigint
  from public.order_item_removals r where r.fulfillment_group_id = p_group_id;
$$;


ALTER FUNCTION "private"."group_removed"("p_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."handle_new_auth_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
declare
  v_name text := nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name',
                                            new.raw_user_meta_data ->> 'full_name', '')), 80), '');
begin
  insert into public.profiles (id, display_name) values (new.id, v_name) on conflict (id) do nothing;

  if not private.is_staff_auth_user(new.email, new.raw_app_meta_data) then
    insert into public.customers (auth_user_id, full_name, email, created_via)
    values (
      new.id,
      v_name,
      case when new.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then new.email end,
      'online_signup'
    )
    on conflict (auth_user_id) do nothing;
  end if;
  return new;
end;
$_$;


ALTER FUNCTION "private"."handle_new_auth_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."has_division_permission"("p_permission" "text", "p_division_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(
    (select array_agg(dl.id) from public.division_locations dl
     where dl.division_id = p_division_id and dl.is_active)
    <@ private.my_outlets(p_permission),
    false);
$$;


ALTER FUNCTION "private"."has_division_permission"("p_permission" "text", "p_division_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."has_permission"("p_permission" "text", "p_division_location_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select case
    when nullif(current_setting('makola.device_id', true), '') is not null
      then private.device_allows(p_permission, p_division_location_id)
    else exists (
      select 1 from private.my_grants() g
      where g.permission_key = p_permission and g.division_location_id = p_division_location_id)
  end;
$$;


ALTER FUNCTION "private"."has_permission"("p_permission" "text", "p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."has_platform_permission"("p_permission" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from private.my_grants() g
    where g.permission_key = p_permission and g.all_divisions and g.all_locations
  );
$$;


ALTER FUNCTION "private"."has_platform_permission"("p_permission" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."hhmm"("p" time without time zone) RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select case when p = '24:00'::time then '24:00' else to_char(p, 'HH24:MI') end;
$$;


ALTER FUNCTION "private"."hhmm"("p" time without time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."hour_ranges"("p" "jsonb") RETURNS TABLE("opens_at" time without time zone, "closes_at" time without time zone)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare
  v_item jsonb;
  v_prev time;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 3 then
    raise exception 'MAKOLA_INVALID_INPUT: give up to three opening times a day' using errcode = 'P0001';
  end if;
  for v_item in
    select e from jsonb_array_elements(p) e order by e ->> 'opens_at'
  loop
    perform private.assert_keys(v_item, array['opens_at', 'closes_at'], 'opening time');
    opens_at := private.clock_time(v_item ->> 'opens_at', false);
    closes_at := private.clock_time(v_item ->> 'closes_at', true);
    if opens_at >= closes_at then
      raise exception 'MAKOLA_INVALID_INPUT: closing must come after opening; put hours past midnight on the next day'
        using errcode = 'P0001';
    end if;
    if v_prev is not null and opens_at < v_prev then
      raise exception 'MAKOLA_INVALID_INPUT: opening times on one day cannot overlap' using errcode = 'P0001';
    end if;
    v_prev := closes_at;
    return next;
  end loop;
end;
$$;


ALTER FUNCTION "private"."hour_ranges"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."in_stock"("p_mode" "public"."inventory_mode", "p_inventory_location_id" "uuid", "p_variant_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select p_mode is distinct from 'tracked' or coalesce((
    select l.on_hand > 0 from public.inventory_levels l
    where l.inventory_location_id = p_inventory_location_id and l.variant_id = p_variant_id), false);
$$;


ALTER FUNCTION "private"."in_stock"("p_mode" "public"."inventory_mode", "p_inventory_location_id" "uuid", "p_variant_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."is_last_platform_admin"("p_staff_member_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from public.staff_role_assignments a
    join public.roles r on r.id = a.role_id
    join public.staff_members s on s.id = a.staff_member_id
    where a.staff_member_id = p_staff_member_id and a.revoked_at is null
      and r.key = 'platform_admin' and s.status = 'active'
  ) and not exists (
    select 1 from public.staff_role_assignments a
    join public.roles r on r.id = a.role_id
    join public.staff_members s on s.id = a.staff_member_id
    where a.staff_member_id <> p_staff_member_id and a.revoked_at is null
      and r.key = 'platform_admin' and s.status = 'active'
  );
$$;


ALTER FUNCTION "private"."is_last_platform_admin"("p_staff_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."is_staff_auth_user"("p_email" "text", "p_app_meta" "jsonb") RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select coalesce(p_app_meta ->> 'account_type', '') = 'staff'
      or coalesce(split_part(p_email, '@', 2), '') like 'staff-login.%';
$$;


ALTER FUNCTION "private"."is_staff_auth_user"("p_email" "text", "p_app_meta" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."is_staff_jwt"() RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'account_type' = 'staff', false);
$$;


ALTER FUNCTION "private"."is_staff_jwt"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."issue_pairing_code"("p_device_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_prefix text;
  v_code text;
  v_expires timestamptz := now() + interval '10 minutes';
begin
  delete from private.device_pairing_codes where device_id = p_device_id or expires_at < now() - interval '1 day';
  loop
    v_prefix := private.random_code(4);
    exit when not exists (select 1 from private.device_pairing_codes where code_prefix = v_prefix);
  end loop;
  v_code := v_prefix || private.random_code(4);
  insert into private.device_pairing_codes (device_id, code_prefix, code_hash, expires_at)
  values (p_device_id, v_prefix, extensions.digest(v_code, 'sha256'), v_expires);
  return jsonb_build_object('pairing_code', v_code, 'pairing_expires_at', v_expires);
end;
$$;


ALTER FUNCTION "private"."issue_pairing_code"("p_device_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."item_removed"("p_item_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'quantity', coalesce(sum(r.quantity), 0),
    'total_cents', coalesce(sum(r.total_cents), 0),
    'reason', (array_agg(r.reason order by r.created_at desc, r.id))[1])
  from public.order_item_removals r where r.order_item_id = p_item_id;
$$;


ALTER FUNCTION "private"."item_removed"("p_item_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."jarray"("p" "jsonb", "k" "text", "max_items" integer DEFAULT 200) RETURNS "jsonb"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'array' then
      if jsonb_array_length(p -> k) > max_items then
        raise exception 'MAKOLA_INVALID_INPUT: % has more than % items', k, max_items using errcode = 'P0001';
      end if;
      return p -> k;
    when 'null' then return '[]'::jsonb;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be a list', k using errcode = 'P0001';
  end case;
end;
$$;


ALTER FUNCTION "private"."jarray"("p" "jsonb", "k" "text", "max_items" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."jbool"("p" "jsonb", "k" "text") RETURNS boolean
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'boolean' then return (p ->> k)::boolean;
    when 'null' then return null;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be true or false', k using errcode = 'P0001';
  end case;
end;
$$;


ALTER FUNCTION "private"."jbool"("p" "jsonb", "k" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."jint"("p" "jsonb", "k" "text") RETURNS bigint
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'number' then
      if (p ->> k)::numeric <> trunc((p ->> k)::numeric) or abs((p ->> k)::numeric) > 9e15 then
        raise exception 'MAKOLA_INVALID_INPUT: % must be a whole number', k using errcode = 'P0001';
      end if;
      return (p ->> k)::bigint;
    when 'null' then return null;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be a whole number', k using errcode = 'P0001';
  end case;
end;
$$;


ALTER FUNCTION "private"."jint"("p" "jsonb", "k" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."jnum"("p" "jsonb", "k" "text") RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'number' then return (p ->> k)::numeric;
    when 'null' then return null;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be a number', k using errcode = 'P0001';
  end case;
end;
$$;


ALTER FUNCTION "private"."jnum"("p" "jsonb", "k" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."jquantity"("p" "jsonb", "k" "text") RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $_$
declare
  v text := p ->> k;
begin
  if coalesce(jsonb_typeof(p -> k), 'null') not in ('number', 'string')
     or v !~ '^[0-9]{1,5}(\.[0-9]{1,3})?$' then
    raise exception 'MAKOLA_INVALID_INPUT: % must be a quantity', k using errcode = 'P0001';
  end if;
  return v::numeric;
end;
$_$;


ALTER FUNCTION "private"."jquantity"("p" "jsonb", "k" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."jtext"("p" "jsonb", "k" "text", "max_len" integer DEFAULT 2000) RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v text;
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'string' then v := btrim(p ->> k);
    when 'null' then return null;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be a string', k using errcode = 'P0001';
  end case;
  if char_length(v) > max_len then
    raise exception 'MAKOLA_INVALID_INPUT: % is longer than % characters', k, max_len using errcode = 'P0001';
  end if;
  return nullif(v, '');
end;
$$;


ALTER FUNCTION "private"."jtext"("p" "jsonb", "k" "text", "max_len" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."jtimestamp"("p" "jsonb", "k" "text") RETURNS timestamp with time zone
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $_$
begin
  if coalesce(jsonb_typeof(p -> k), 'null') = 'null' then
    return null;
  end if;
  if jsonb_typeof(p -> k) <> 'string' or p ->> k !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$' then
    raise exception 'MAKOLA_INVALID_INPUT: % must be an ISO 8601 time with an offset', k using errcode = 'P0001';
  end if;
  return (p ->> k)::timestamptz;
end;
$_$;


ALTER FUNCTION "private"."jtimestamp"("p" "jsonb", "k" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."juuid"("p" "jsonb", "k" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $_$
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'string' then
      if p ->> k !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'MAKOLA_INVALID_INPUT: % must be an id', k using errcode = 'P0001';
      end if;
      return (p ->> k)::uuid;
    when 'null' then return null;
    else raise exception 'MAKOLA_INVALID_INPUT: % must be an id', k using errcode = 'P0001';
  end case;
end;
$_$;


ALTER FUNCTION "private"."juuid"("p" "jsonb", "k" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."jwt_session_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
$$;


ALTER FUNCTION "private"."jwt_session_id"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."kds_screens" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_location_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "device_id" "uuid",
    "station_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "show_held_scheduled" boolean DEFAULT true NOT NULL,
    "show_channels" "public"."order_channel"[],
    "allow_complete" boolean DEFAULT false NOT NULL,
    "ready_visible_minutes" integer DEFAULT 10 NOT NULL,
    "sound_on_new" boolean DEFAULT true NOT NULL,
    "late_warn_percent" integer DEFAULT 80 NOT NULL,
    "late_alert_percent" integer DEFAULT 100 NOT NULL,
    "layout" "public"."kds_layout" DEFAULT 'lanes'::"public"."kds_layout" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "mode" "text" DEFAULT 'interactive'::"text" NOT NULL,
    "orientation" "text" DEFAULT 'auto'::"text" NOT NULL,
    "start_fullscreen" boolean DEFAULT false NOT NULL,
    "kiosk" boolean DEFAULT false NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "kds_screens_check" CHECK (("late_alert_percent" >= "late_warn_percent")),
    CONSTRAINT "kds_screens_late_alert_percent_check" CHECK ((("late_alert_percent" >= 10) AND ("late_alert_percent" <= 500))),
    CONSTRAINT "kds_screens_late_warn_percent_check" CHECK ((("late_warn_percent" >= 10) AND ("late_warn_percent" <= 500))),
    CONSTRAINT "kds_screens_mode_check" CHECK (("mode" = ANY (ARRAY['interactive'::"text", 'display'::"text"]))),
    CONSTRAINT "kds_screens_name_check" CHECK ((("char_length"("btrim"("name")) >= 1) AND ("char_length"("btrim"("name")) <= 60))),
    CONSTRAINT "kds_screens_orientation_check" CHECK (("orientation" = ANY (ARRAY['auto'::"text", 'landscape'::"text", 'portrait'::"text"]))),
    CONSTRAINT "kds_screens_ready_visible_minutes_check" CHECK ((("ready_visible_minutes" >= 1) AND ("ready_visible_minutes" <= 120)))
);


ALTER TABLE "public"."kds_screens" OWNER TO "postgres";


COMMENT ON COLUMN "public"."kds_screens"."show_held_scheduled" IS 'Unused since 0032: the outlet''s kds_show_upcoming applies.';



COMMENT ON COLUMN "public"."kds_screens"."ready_visible_minutes" IS 'Unused since 0032: the outlet''s kds_ready_visible_minutes applies.';



COMMENT ON COLUMN "public"."kds_screens"."sound_on_new" IS 'Unused since 0032: the outlet''s kds_sound_on_new applies.';



COMMENT ON COLUMN "public"."kds_screens"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."kds_screens"."origin" IS 'Where the row was made; never changes';



CREATE OR REPLACE FUNCTION "private"."kds_board"("p_division_location_id" "uuid", "p_screen" "public"."kds_screens", "p_known" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_ready_minutes integer := coalesce(p_screen.ready_visible_minutes, 10);
  v_upcoming boolean := coalesce(p_screen.show_held_scheduled, true);
  v_channels public.order_channel[] := p_screen.show_channels;
  v_stations uuid[] := coalesce(p_screen.station_ids, '{}');
  v_outlet public.division_locations;
  v_ids uuid[];
  v_recall uuid[];
  v_version text;
begin
  select * into v_outlet from public.division_locations where id = p_division_location_id;

  select coalesce(array_agg(g.id order by coalesce(g.released_at, o.placed_at), g.id), '{}') into v_ids
  from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.division_location_id = p_division_location_id
    and (g.status in ('pending', 'accepted', 'preparing')
         or (g.status = 'ready' and g.ready_at > now() - make_interval(mins => v_ready_minutes))
         or (g.status = 'held' and g.hold_reason = 'scheduled' and v_upcoming
             and g.release_at <= now() + make_interval(mins => coalesce(v_outlet.kds_scheduled_lead_minutes, 240)))
         or (g.status = 'cancelled' and g.cancelled_at > now() - interval '2 minutes'))
    and (v_channels is null or o.channel = any (v_channels))
    and (not o.pay_online or o.paid_online_at is not null)  -- ADR-074
    and not private.kds_hidden(g);

  select coalesce(array_agg(g.id order by coalesce(g.completed_at, g.cancelled_at) desc), '{}') into v_recall
  from public.fulfillment_groups g join public.orders o on o.id = g.order_id
  where g.division_location_id = p_division_location_id
    and ((g.status = 'completed' and g.completed_at > now() - interval '30 minutes')
         or (g.status = 'cancelled' and g.cancelled_at > now() - interval '30 minutes')
         or (g.status = 'ready' and g.ready_at <= now() - make_interval(mins => v_ready_minutes)))
    and (v_channels is null or o.channel = any (v_channels))
    and (not o.pay_online or o.paid_online_at is not null);  -- ADR-074

  -- Changes with any group's version, membership, the screen or Kitchen settings, or
  -- the minute (lanes age out: ready after N minutes, cancelled after 2).
  select md5(coalesce(string_agg(g.id::text || ':' || g.version, ',' order by g.id), '')
             || '|' || coalesce(array_to_string(v_ids, ','), '')
             || '|' || coalesce(array_to_string(v_recall, ','), '')
             || '|' || coalesce(p_screen.updated_at::text, '') || '|' || coalesce(v_outlet.updated_at::text, '')
             -- The other part of a mixed order, and the ticks (ADR-095).
             || '|' || coalesce((select string_agg(s.id::text || ':' || s.version, ',' order by s.id)
                                 from public.fulfillment_groups s
                                 where s.order_id in (select g2.order_id from public.fulfillment_groups g2
                                                      where g2.id = any (v_ids))
                                   and not (s.id = any (v_ids))), '')
             || '|' || coalesce((select string_agg(p.order_item_id::text, ',' order by p.order_item_id)
                                 from public.kds_item_picks p where p.fulfillment_group_id = any (v_ids)), '')
             || '|' || to_char(now(), 'YYYYMMDDHH24MI'))
  into v_version
  from public.fulfillment_groups g where g.id = any (v_ids || v_recall);

  if p_known is not null and p_known = v_version then
    return jsonb_build_object('not_modified', true, 'board_version', v_version, 'server_now', now());
  end if;

  return jsonb_build_object(
    'board_version', v_version,
    'server_now', now(),
    'outlet', (select jsonb_build_object('id', dl.id, 'division', dv.name, 'division_code', dv.code,
                                         'location', l.name, 'timezone', l.timezone,
                                         'require_payment_before_handover', dl.require_payment_before_handover)
               from public.division_locations dl
               join public.divisions dv on dv.id = dl.division_id
               join public.locations l on l.id = dl.location_id
               where dl.id = p_division_location_id),
    'screen', jsonb_build_object(
      'name', coalesce(p_screen.name, 'Kitchen display'), 'allow_complete', coalesce(p_screen.allow_complete, true),
      'show_held_scheduled', v_upcoming, 'sound_on_new', coalesce(p_screen.sound_on_new, true),
      'ready_visible_minutes', v_ready_minutes, 'late_warn_percent', coalesce(p_screen.late_warn_percent, 80),
      'late_alert_percent', coalesce(p_screen.late_alert_percent, 100), 'stations', cardinality(v_stations) > 0,
      'warning_minutes', coalesce(v_outlet.kds_warning_minutes, 10),
      'late_minutes', coalesce(v_outlet.kds_late_minutes, 20),
      'scheduled_lead_minutes', coalesce(v_outlet.kds_scheduled_lead_minutes, 240)),
    'groups', coalesce((select jsonb_agg(private.kds_ticket(g, v_stations) order by x.ord)
                        from unnest(v_ids) with ordinality x(id, ord)
                        join public.fulfillment_groups g on g.id = x.id), '[]'::jsonb),
    'recall', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', g.id, 'version', g.version, 'label', g.label, 'number', o.display_number,
                          'status', g.status, 'customer', private.short_name(o.contact_name),
                          'ready_at', g.ready_at,
                          'at', coalesce(g.completed_at, g.cancelled_at, g.ready_at), 'cancel_reason', g.cancel_reason)
                          order by x.ord)
                        from unnest(v_recall) with ordinality x(id, ord)
                        join public.fulfillment_groups g on g.id = x.id
                        join public.orders o on o.id = g.order_id), '[]'::jsonb));
end;
$$;


ALTER FUNCTION "private"."kds_board"("p_division_location_id" "uuid", "p_screen" "public"."kds_screens", "p_known" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."kds_hidden"("p_group" "public"."fulfillment_groups") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (select 1 from public.kds_hidden_groups h
                 where h.group_id = p_group.id and h.status_at_hide = p_group.status);
$$;


ALTER FUNCTION "private"."kds_hidden"("p_group" "public"."fulfillment_groups") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."kds_hideable"("p_group" "public"."fulfillment_groups") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select p_group.status = 'ready'
      or (p_group.status in ('accepted', 'preparing')
          and coalesce(p_group.released_at, p_group.created_at) < now() - interval '12 hours');
$$;


ALTER FUNCTION "private"."kds_hideable"("p_group" "public"."fulfillment_groups") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."kds_ticket"("p_group" "public"."fulfillment_groups", "p_station_ids" "uuid"[]) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'id', p_group.id, 'version', p_group.version, 'label', p_group.label, 'number', o.display_number,
    'status', p_group.status, 'hold_reason', p_group.hold_reason, 'method', p_group.method,
    'channel', o.channel, 'origin_app', o.origin_app, 'external_source', o.external_source,
    'customer', private.short_name(o.contact_name), 'order_note', o.customer_note,
    'addon_to', (select r.display_number from public.orders r where r.id = o.related_order_id),
    'placed_at', o.placed_at, 'released_at', p_group.released_at, 'release_at', p_group.release_at,
    'scheduled_for', p_group.scheduled_for, 'accepted_at', p_group.accepted_at, 'started_at', p_group.started_at,
    'ready_at', p_group.ready_at, 'completed_at', p_group.completed_at, 'cancelled_at', p_group.cancelled_at,
    'cancel_reason', p_group.cancel_reason,
    'prep_minutes', coalesce(p_group.prep_estimate_minutes, dl.prep_minutes_max),
    'payment', jsonb_build_object(
      'status', o.payment_status,
      'methods', coalesce((select jsonb_agg(distinct p.method) from public.payments p
                           where p.order_id = o.id and p.status = 'succeeded'), '[]'::jsonb),
      'due_method', (select p.method from public.payments p
                     where p.order_id = o.id and p.status = 'pending' order by p.created_at limit 1)),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'quantity', i.quantity - (private.item_removed(i.id) ->> 'quantity')::numeric,
        'name', coalesce(i.kitchen_name, i.product_name),
        'variant', i.variant_name, 'notes', i.notes, 'requires_preparation', i.requires_preparation,
        -- Packing (ADR-095): ticked on a packing display, and the shop's first category, for the pick order.
        'picked', exists (select 1 from public.kds_item_picks p where p.order_item_id = i.id),
        'category', (select c.name from public.category_assignments ca join public.categories c on c.id = ca.category_id
                     where ca.offering_id = i.offering_id and c.archived_at is null
                     order by c.sort_order, c.name limit 1),
        'category_sort', (select c.sort_order from public.category_assignments ca
                          join public.categories c on c.id = ca.category_id
                          where ca.offering_id = i.offering_id and c.archived_at is null
                          order by c.sort_order, c.name limit 1),
        'modifiers', coalesce((select jsonb_agg(coalesce(m.kitchen_name, m.option_name) order by m.created_at, m.id)
                               from public.order_item_modifiers m where m.order_item_id = i.id), '[]'::jsonb))
        order by i.line_number)
      from public.order_items i
      where i.fulfillment_group_id = p_group.id
        and (cardinality(p_station_ids) = 0 or i.prep_station_id = any (p_station_ids))
        and i.quantity > (private.item_removed(i.id) ->> 'quantity')::numeric), '[]'::jsonb),
    -- Taken out while packing or cooking (ADR-090): shown so nobody makes or packs it.
    'removed', coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(i.kitchen_name, i.product_name), 'variant', i.variant_name,
                                          'quantity', r.quantity) order by r.created_at, r.id)
      from public.order_item_removals r join public.order_items i on i.id = r.order_item_id
      where r.fulfillment_group_id = p_group.id
        and (cardinality(p_station_ids) = 0 or i.prep_station_id = any (p_station_ids))), '[]'::jsonb),
    'other_station_items', (select count(*) from public.order_items i
                            where i.fulfillment_group_id = p_group.id and cardinality(p_station_ids) > 0
                              and (i.prep_station_id is null or not (i.prep_station_id = any (p_station_ids)))),
    'requires_preparation', exists (select 1 from public.order_items i
                                    where i.fulfillment_group_id = p_group.id and i.requires_preparation),
    'other_groups', coalesce((
      -- How far the other part is, never what is in it (ADR-095).
      select jsonb_agg(jsonb_build_object('division', dv.name, 'division_code', dv.code,
                                          'items', (select count(*) from public.order_items x
                                                    where x.fulfillment_group_id = og.id),
                                          'status', og.status, 'release_at', og.release_at, 'ready_at', og.ready_at,
                                          'ready_by', case when og.status in ('accepted', 'preparing') then
                                            coalesce(og.started_at, og.accepted_at, og.released_at)
                                            + make_interval(mins => coalesce(og.prep_estimate_minutes,
                                                                             odl.prep_minutes_max, 0)) end)
                       order by og.label)
      from public.fulfillment_groups og join public.divisions dv on dv.id = og.division_id
      join public.division_locations odl on odl.id = og.division_location_id
      where og.order_id = p_group.order_id and og.id <> p_group.id and og.status <> 'cancelled'), '[]'::jsonb)
  )
  from public.orders o
  join public.division_locations dl on dl.id = p_group.division_location_id
  where o.id = p_group.order_id;
$$;


ALTER FUNCTION "private"."kds_ticket"("p_group" "public"."fulfillment_groups", "p_station_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."kick_notifications"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'notify_outbox_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notify_outbox_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  if not exists (select 1 from public.notification_outbox
                 where status in ('queued', 'sending') and send_after <= now()
                   and coalesce(next_attempt_at, now()) <= now()) then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('content-type', 'application/json', 'x-makola-cron', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end;
$$;


ALTER FUNCTION "private"."kick_notifications"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."kick_payments_sweep"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_url text;
  v_secret text;
  v_host text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'payments_sweep_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'payments_sweep_secret';
  select decrypted_secret into v_host from vault.decrypted_secrets where name = 'payments_sweep_host';
  if v_url is null or v_secret is null or not private.payment_work_due() then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('content-type', 'application/json', 'x-makola-cron', v_secret)
               || case when v_host is not null then jsonb_build_object('host', v_host) else '{}'::jsonb end,
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end;
$$;


ALTER FUNCTION "private"."kick_payments_sweep"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."kitchen_alert_candidates"("p_division_location_id" "uuid") RETURNS TABLE("staff_member_id" "uuid", "display_name" "text", "contact_email" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select distinct sm.id, sm.display_name, sm.contact_email::text
  from public.division_locations dl
  join public.staff_role_assignments a
    on a.revoked_at is null
   and (a.division_id is null or a.division_id = dl.division_id)
   and (a.location_id is null or a.location_id = dl.location_id)
  join public.staff_members sm on sm.id = a.staff_member_id and sm.status = 'active'
  where dl.id = p_division_location_id;
$$;


ALTER FUNCTION "private"."kitchen_alert_candidates"("p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."limit_order_rate"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_limits private.order_limits;
  v_email text := nullif(lower(btrim(new.contact_email)), '');
  v_phone text := nullif(btrim(new.contact_phone_e164), '');
begin
  if coalesce(current_setting('makola.sync_apply', true), '') = 'on' then
    return new;
  end if;
  select * into v_limits from private.order_limits;

  if new.channel = 'online' then
    if new.customer_id is not null then
      perform pg_advisory_xact_lock(hashtextextended('makola.order_customer:' || new.customer_id::text, 0));
    end if;
    if v_email is not null then
      perform pg_advisory_xact_lock(hashtextextended('makola.order_email:' || v_email, 0));
    end if;
    if v_phone is not null then
      perform pg_advisory_xact_lock(hashtextextended('makola.order_phone:' || v_phone, 0));
    end if;
    if (new.customer_id is not null and (
          select count(*) from public.orders o
          where o.channel = 'online' and o.customer_id = new.customer_id
            and o.placed_at > now() - interval '1 hour') >= v_limits.online_per_contact_per_hour)
       or (v_email is not null and (
          select count(*) from public.orders o
          where o.channel = 'online' and lower(o.contact_email) = v_email and o.contact_email is not null
            and o.placed_at > now() - interval '1 hour') >= v_limits.online_per_contact_per_hour)
       or (v_phone is not null and (
          select count(*) from public.orders o
          where o.channel = 'online' and o.contact_phone_e164 = v_phone
            and o.placed_at > now() - interval '1 hour') >= v_limits.online_per_contact_per_hour) then
      raise exception 'MAKOLA_RATE_LIMITED: too many online orders for these details; try again later'
        using errcode = 'P0001';
    end if;
  elsif new.channel = 'pos' and new.assisted_by_staff_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('makola.order_cashier:' || new.assisted_by_staff_id::text, 0));
    if (select count(*) from public.orders o
        where o.channel = 'pos' and o.assisted_by_staff_id = new.assisted_by_staff_id
          and o.placed_at > now() - interval '10 minutes') >= v_limits.pos_per_cashier_per_10_minutes then
      raise exception 'MAKOLA_RATE_LIMITED: too many orders from this cashier; wait a few minutes'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."limit_order_rate"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."link_guest_history"("p_account_id" "uuid", "p_email" "text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_email text := lower(btrim(p_email));
  v_count integer;
  v_reason text;
begin
  if p_account_id is null or v_email is null or v_email = '' then
    return 0;
  end if;

  with linked as (
    update public.customers g
    set merged_into_id = p_account_id
    where g.email_normalized = v_email and g.auth_user_id is null
      and g.created_via = 'guest_checkout' and g.merged_into_id is null
      and g.id <> p_account_id
    returning g.id, g.blocked_reason, g.blocked_at
  )
  select count(*)::integer, (array_agg(l.blocked_reason order by l.blocked_at desc)
                             filter (where l.blocked_at is not null))[1]
  into v_count, v_reason
  from linked l;

  if v_reason is not null then
    update public.customers
    set blocked_at = now(), blocked_reason = v_reason
    where id = p_account_id and blocked_at is null;
  end if;

  if v_count > 0 then
    perform private.audit('customer.guest_history_linked', 'customer', p_account_id, null,
                          jsonb_build_object('guest_records', v_count, 'block_carried', v_reason is not null));
  end if;
  return v_count;
end;
$$;


ALTER FUNCTION "private"."link_guest_history"("p_account_id" "uuid", "p_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."link_new_guest_row"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if new.created_via = 'guest_checkout' and new.auth_user_id is null and new.merged_into_id is null
     and new.email is not null then
    select a.id into new.merged_into_id
    from public.customers a
    join auth.users u on u.id = a.auth_user_id
    where a.email_normalized = lower(btrim(new.email::text))
      and lower(u.email) = lower(btrim(new.email::text))
      and u.email_confirmed_at is not null
      and a.merged_into_id is null
    limit 1;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."link_new_guest_row"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."list_new_offering"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  insert into public.offering_locations (offering_id, division_location_id, is_listed)
  select new.id, dl.id, true
  from public.division_locations dl
  where dl.division_id = new.division_id and dl.is_active
  on conflict do nothing;
  return null;
end;
$$;


ALTER FUNCTION "private"."list_new_offering"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."inventory_levels" (
    "inventory_location_id" "uuid" NOT NULL,
    "variant_id" "uuid" NOT NULL,
    "on_hand" numeric(12,3) DEFAULT 0 NOT NULL,
    "reserved" numeric(12,3) DEFAULT 0 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "low_stock_at" numeric(12,3),
    CONSTRAINT "inventory_levels_low_stock_at_check" CHECK ((("low_stock_at" IS NULL) OR (("low_stock_at" >= (0)::numeric) AND ("low_stock_at" <= (100000)::numeric)))),
    CONSTRAINT "inventory_levels_reserved_check" CHECK (("reserved" >= (0)::numeric))
);


ALTER TABLE "public"."inventory_levels" OWNER TO "postgres";


COMMENT ON COLUMN "public"."inventory_levels"."low_stock_at" IS 'Show the item as low at or below this quantity (null: no low-stock line). ADR-080';



CREATE OR REPLACE FUNCTION "private"."lock_level"("p_inventory_location_id" "uuid", "p_variant_id" "uuid") RETURNS "public"."inventory_levels"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.inventory_levels;
begin
  insert into public.inventory_levels (inventory_location_id, variant_id, on_hand)
  values (p_inventory_location_id, p_variant_id, 0)
  on conflict (inventory_location_id, variant_id) do nothing;
  select * into v from public.inventory_levels
  where inventory_location_id = p_inventory_location_id and variant_id = p_variant_id
  for update;
  return v;
end;
$$;


ALTER FUNCTION "private"."lock_level"("p_inventory_location_id" "uuid", "p_variant_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."login_throttled"("p_username" "extensions"."citext", "p_ip_hash" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_last_here timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('makola.staff_login:' || lower(p_username::text), 0));
  if p_ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('makola.staff_login_ip:' || p_ip_hash, 0));
  end if;

  -- One address, any username: 20 failed tries in 15 minutes (unchanged).
  if p_ip_hash is not null and
     (select count(*) from private.login_attempts a
      where a.ip_hash = p_ip_hash
        and a.succeeded is distinct from true
        and a.created_at > now() - interval '15 minutes') >= 20 then
    return true;
  end if;

  if p_ip_hash is not null then
    select max(a.created_at) into v_last_here
    from private.login_attempts a
    where a.username = p_username and a.ip_hash = p_ip_hash and a.succeeded
      and a.created_at > now() - interval '30 days';
  end if;

  if v_last_here is not null then
    -- A known address: its own five tries since its own last success.
    return
      (select count(*) from private.login_attempts a
       where a.username = p_username
         and a.ip_hash = p_ip_hash
         and a.succeeded is distinct from true
         and a.created_at > greatest(now() - interval '15 minutes', v_last_here)) >= 5;
  end if;

  -- Any other address: five failed tries for this username in 15 minutes, counted
  -- across all addresses the person has not signed in from. A success elsewhere does
  -- not reset this count, so a busy till gives a guesser no extra tries.
  return
    (select count(*) from private.login_attempts a
     where a.username = p_username
       and a.succeeded is distinct from true
       and a.created_at > now() - interval '15 minutes'
       and not exists (
         select 1 from private.login_attempts k
         where k.username = a.username and k.ip_hash = a.ip_hash and k.succeeded
           and k.created_at > now() - interval '30 days')) >= 5;
end;
$$;


ALTER FUNCTION "private"."login_throttled"("p_username" "extensions"."citext", "p_ip_hash" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."low_stock_left"("p_mode" "public"."inventory_mode", "p_inventory_location_id" "uuid", "p_variant_id" "uuid") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select floor(l.on_hand)::integer
  from public.inventory_levels l
  where p_mode = 'tracked'
    and l.inventory_location_id = p_inventory_location_id
    and l.variant_id = p_variant_id
    and l.on_hand >= 1
    and l.on_hand <= coalesce(l.low_stock_at, 5);
$$;


ALTER FUNCTION "private"."low_stock_left"("p_mode" "public"."inventory_mode", "p_inventory_location_id" "uuid", "p_variant_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "private"."low_stock_left"("p_mode" "public"."inventory_mode", "p_inventory_location_id" "uuid", "p_variant_id" "uuid") IS 'Units left of a tracked variant at or under its low-stock line (5 when none is set); null otherwise.';



CREATE OR REPLACE FUNCTION "private"."my_customer_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select c.id from public.customers c
  where c.auth_user_id = (select auth.uid()) and not private.is_staff_jwt();
$$;


ALTER FUNCTION "private"."my_customer_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_customer_ids"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(array_agg(c.id), '{}')
  from public.customers c
  where c.id = (select private.my_customer_id())
     or c.merged_into_id = (select private.my_customer_id());
$$;


ALTER FUNCTION "private"."my_customer_ids"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_divisions"("p_permission" "text") RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(array_agg(distinct g.division_id), '{}')
  from private.my_grants() g
  where g.permission_key = p_permission;
$$;


ALTER FUNCTION "private"."my_divisions"("p_permission" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_grants"() RETURNS TABLE("permission_key" "text", "division_location_id" "uuid", "division_id" "uuid", "location_id" "uuid", "all_divisions" boolean, "all_locations" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with me as (
    select sm.id, private.staff_mfa_ok() as mfa_ok
    from public.staff_members sm
    where sm.auth_user_id = (select auth.uid())
      and private.is_staff_jwt()
      and sm.status = 'active'
      and not sm.must_change_password
      and private.staff_session_is_fresh()
  )
  select distinct g.permission_key, g.division_location_id, g.division_id, g.location_id,
         g.all_divisions, g.all_locations
  from me
  cross join lateral private.staff_member_grants(me.id) g
  where not g.requires_mfa or me.mfa_ok;
$$;


ALTER FUNCTION "private"."my_grants"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_live_staff_member"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select sm.id
  from public.staff_members sm
  where sm.auth_user_id = (select auth.uid())
    and private.is_staff_jwt()
    and sm.status in ('active', 'invited')
    and private.staff_session_is_fresh();
$$;


ALTER FUNCTION "private"."my_live_staff_member"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_locations"("p_permission" "text") RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(array_agg(distinct g.location_id), '{}')
  from private.my_grants() g
  where g.permission_key = p_permission;
$$;


ALTER FUNCTION "private"."my_locations"("p_permission" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_order_id"("p_order_ref" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_customer uuid := private.my_customer_id();
  v_id uuid;
begin
  if v_customer is null then
    raise exception 'MAKOLA_FORBIDDEN: sign in to see your orders' using errcode = 'P0001';
  end if;
  select id into v_id from public.orders
  where order_ref = p_order_ref and customer_id = any (private.my_customer_ids()) and channel = 'online';
  if v_id is null then
    raise exception 'MAKOLA_FORBIDDEN: no such order' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;


ALTER FUNCTION "private"."my_order_id"("p_order_ref" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_outlets"("p_permission" "text") RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(array_agg(distinct g.division_location_id), '{}')
  from private.my_grants() g
  where g.permission_key = p_permission;
$$;


ALTER FUNCTION "private"."my_outlets"("p_permission" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_pos_offerings"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(array_agg(distinct o.id), '{}')
  from public.division_offerings o
  join public.products p on p.id = o.product_id and p.archived_at is null
  join public.offering_locations ol on ol.offering_id = o.id and ol.is_listed
  where o.status = 'active' and o.available_pos
    and ol.division_location_id = any ((select private.my_pos_outlets())::uuid[]);
$$;


ALTER FUNCTION "private"."my_pos_offerings"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_pos_outlets"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(array_agg(dl.id), '{}')
  from public.division_locations dl
  join public.divisions d on d.id = dl.division_id
  where dl.is_active and dl.pos_enabled and d.is_active
    and dl.id = any ((select private.my_outlets('pos.order.create'))::uuid[]);
$$;


ALTER FUNCTION "private"."my_pos_outlets"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."staff_sessions" (
    "session_id" "uuid" NOT NULL,
    "family_id" "uuid" NOT NULL,
    "app" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "pos_active_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "staff_sessions_app_check" CHECK (("app" = ANY (ARRAY['admin'::"text", 'pos'::"text"])))
);


ALTER TABLE "private"."staff_sessions" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_pos_session"() RETURNS "private"."staff_sessions"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select s.* from private.staff_sessions s
  where s.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid and s.app = 'pos';
$$;


ALTER FUNCTION "private"."my_pos_session"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_session_family"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select f.id
  from private.staff_sessions ss
  join private.staff_session_families f on f.id = ss.family_id
  join auth.sessions s on s.id = ss.session_id
  join public.staff_members sm on sm.id = f.staff_member_id and sm.auth_user_id = s.user_id
  where ss.session_id = private.jwt_session_id()
    and s.user_id = (select auth.uid())
    and f.ended_at is null
    and f.started_at > now() - interval '12 hours';
$$;


ALTER FUNCTION "private"."my_session_family"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."my_staff_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select sm.id from public.staff_members sm
  where sm.auth_user_id = (select auth.uid()) and private.is_staff_jwt();
$$;


ALTER FUNCTION "private"."my_staff_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."new_device_token"() RETURNS "text"
    LANGUAGE "sql"
    SET "search_path" TO ''
    AS $$
  select rtrim(translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
$$;


ALTER FUNCTION "private"."new_device_token"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."next_daily_number"("p_location_id" "uuid", "p_business_date" "date") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_origin public.record_origin := private.deployment_origin();
  v_k integer;
begin
  insert into private.order_counters as c (location_id, business_date, origin, issued)
  values (p_location_id, p_business_date, v_origin, 1)
  on conflict (location_id, business_date, origin) do update set issued = c.issued + 1
  returning issued into v_k;
  return private.daily_number(v_origin, v_k);
end;
$$;


ALTER FUNCTION "private"."next_daily_number"("p_location_id" "uuid", "p_business_date" "date") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."notification_outbox" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "kind" "text" NOT NULL,
    "recipient" "text" NOT NULL,
    "payload" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "dedupe_key" "text" NOT NULL,
    "order_id" "uuid",
    "fulfillment_group_id" "uuid",
    "send_after" timestamp with time zone DEFAULT "now"() NOT NULL,
    "status" "public"."notification_status" DEFAULT 'queued'::"public"."notification_status" NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "next_attempt_at" timestamp with time zone,
    "last_error" "text",
    "sent_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "notification_outbox_dedupe_key_check" CHECK (("char_length"("dedupe_key") <= 200)),
    CONSTRAINT "notification_outbox_kind_check" CHECK (("kind" ~ '^[a-z_]+$'::"text")),
    CONSTRAINT "notification_outbox_recipient_check" CHECK (("char_length"("recipient") <= 254))
);


ALTER TABLE "public"."notification_outbox" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."notification_view"("p_row" "public"."notification_outbox") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'id', p_row.id,
    'kind', p_row.kind,
    'recipient', p_row.recipient,
    'order', jsonb_build_object(
      'order_ref', o.order_ref, 'display_number', o.display_number, 'contact_name', o.contact_name,
      'placed_at', o.placed_at, 'total_cents', o.total_cents, 'payment_status', o.payment_status,
      'owed_cents', private.order_owed_cents(o.id), 'due_cents', private.order_due_cents(o.id),
      'paid_by_card', exists (select 1 from public.payments p where p.order_id = o.id
                              and p.method = 'card_online' and p.status = 'succeeded'),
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
                             'line_subtotal_cents', i.line_subtotal_cents,
                             'removed_quantity', (private.item_removed(i.id) ->> 'quantity')::numeric)
                             order by i.line_number), '[]'::jsonb)
                           from public.order_items i where i.fulfillment_group_id = g.id))
                 order by g.label), '[]'::jsonb)
               from public.fulfillment_groups g
               join public.divisions d on d.id = g.division_id
               join public.division_locations dl on dl.id = g.division_location_id
               where g.order_id = o.id
                 and (p_row.fulfillment_group_id is null or g.id = p_row.fulfillment_group_id)),
    -- "Your order has changed" (ADR-090): what changed since the email was queued.
    'changes', case when p_row.kind = 'order_adjusted' then jsonb_build_object(
      'removed', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', i.product_name, 'variant_name', i.variant_name, 'quantity', r.quantity,
                    'unit', i.unit_of_measure, 'total_cents', r.total_cents, 'reason', r.reason)
                    order by r.created_at, r.id), '[]'::jsonb)
                  from public.order_item_removals r join public.order_items i on i.id = r.order_item_id
                  where r.order_id = o.id and r.created_at >= (p_row.payload ->> 'since')::timestamptz),
      'cancelled', (select coalesce(jsonb_agg(jsonb_build_object(
                      'division', d.name, 'reason', g.cancel_reason, 'total_cents', g.total_cents)
                      order by g.label), '[]'::jsonb)
                    from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
                    where g.order_id = o.id and g.status = 'cancelled' and not g.charge_kept
                      and g.cancelled_at >= (p_row.payload ->> 'since')::timestamptz),
      'all_cancelled', not exists (select 1 from public.fulfillment_groups g
                                   where g.order_id = o.id and g.status <> 'cancelled'),
      'refund_cents', (select coalesce(sum(f.amount_cents), 0) from public.refunds f
                       where f.order_id = o.id and f.kind::text = 'order_change'
                         and f.status in ('requested', 'sent', 'succeeded')
                         and f.created_at >= (p_row.payload ->> 'since')::timestamptz)) end)
  from public.orders o
  join public.locations l on l.id = o.location_id
  where o.id = p_row.order_id;
$$;


ALTER FUNCTION "private"."notification_view"("p_row" "public"."notification_outbox") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."offering_available"("p_offering_id" "uuid", "p_division_location_id" "uuid", "p_variant_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select not exists (
    select 1 from public.outlet_availability a
    where a.division_location_id = p_division_location_id and a.offering_id = p_offering_id
      and (a.variant_id is null or a.variant_id = p_variant_id)
      and not a.is_available and (a.unavailable_until is null or a.unavailable_until > now()));
$$;


ALTER FUNCTION "private"."offering_available"("p_offering_id" "uuid", "p_division_location_id" "uuid", "p_variant_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."on_auth_user_became_staff"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if private.is_staff_auth_user(new.email, new.raw_app_meta_data)
     and not private.is_staff_auth_user(old.email, old.raw_app_meta_data) then
    delete from public.customers c
    where c.auth_user_id = new.id
      and not exists (select 1 from public.orders o where o.customer_id = c.id)
      and not exists (select 1 from public.customer_notes n where n.customer_id = c.id)
      and not exists (select 1 from public.customers m where m.merged_into_id = c.id);
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."on_auth_user_became_staff"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."on_customer_email_confirmed"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_account uuid;
begin
  if new.email_confirmed_at is null
     or (tg_op = 'UPDATE' and old.email_confirmed_at is not null)
     or private.is_staff_auth_user(new.email, new.raw_app_meta_data) then
    return new;
  end if;
  select c.id into v_account from public.customers c where c.auth_user_id = new.id;
  perform private.link_guest_history(v_account, new.email);
  return new;
end;
$$;


ALTER FUNCTION "private"."on_customer_email_confirmed"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."online_divisions"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(array_agg(distinct dl.division_id), '{}')
  from public.division_locations dl
  where dl.id = any ((select private.online_outlets())::uuid[]);
$$;


ALTER FUNCTION "private"."online_divisions"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."online_outlets"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(array_agg(dl.id), '{}')
  from public.division_locations dl
  join public.divisions d on d.id = dl.division_id
  join public.locations l on l.id = dl.location_id
  where dl.is_active and dl.online_ordering_enabled and d.is_active and l.is_active;
$$;


ALTER FUNCTION "private"."online_outlets"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."order_collection"("p_order_id" "uuid") RETURNS TABLE("starts_at" timestamp with time zone, "minutes" integer, "collect_by" timestamp with time zone)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select x.s, x.m, x.s + make_interval(mins => x.m)
  from (
    select max(greatest(g.ready_at, coalesce(g.scheduled_for, g.ready_at))) as s,
           max(dl.collection_deadline_minutes) as m
    from public.fulfillment_groups g
    join public.division_locations dl on dl.id = g.division_location_id
    where g.order_id = p_order_id and g.status = 'ready' and g.method = 'pickup' and g.ready_at is not null
  ) x
  where x.s is not null
    and not exists (select 1 from public.fulfillment_groups g
                    where g.order_id = p_order_id and g.status not in ('ready', 'completed', 'cancelled'));
$$;


ALTER FUNCTION "private"."order_collection"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."order_context"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_channel text := private.jtext(p, 'channel', 20);
  v_origin text := private.jtext(p, 'origin_app', 20);
  v_location_id uuid := private.juuid(p, 'location_id');
  v_staff_id uuid := private.my_staff_id();
  v_customer_id uuid;
  v_customer jsonb := p -> 'customer';
  v_divisions uuid[];
  v_location public.locations;
  v_count integer;
begin
  if v_channel is null or v_channel not in ('online', 'pos', 'phone') then
    raise exception 'MAKOLA_INVALID_INPUT: channel must be online, pos or phone' using errcode = 'P0001';
  end if;
  if v_customer is not null and jsonb_typeof(v_customer) <> 'null' then
    perform private.assert_keys(v_customer, array['id', 'name', 'email', 'phone'], 'customer');
  else
    v_customer := '{}';
  end if;

  select coalesce(array_agg(distinct private.juuid(g, 'division_id')), '{}') into v_divisions
  from jsonb_array_elements(private.jarray(p, 'groups', 10)) g;

  if v_channel = 'online' then
    if v_staff_id is not null or private.is_staff_jwt() then
      raise exception 'MAKOLA_FORBIDDEN: staff accounts cannot place online orders' using errcode = 'P0001';
    end if;
    if v_origin is null or v_origin not in ('landing', 'kitchen', 'store') then
      raise exception 'MAKOLA_INVALID_INPUT: origin_app must be landing, kitchen or store' using errcode = 'P0001';
    end if;
    if private.juuid(v_customer, 'id') is not null then
      raise exception 'MAKOLA_INVALID_INPUT: an online order cannot name a customer id' using errcode = 'P0001';
    end if;
    v_customer_id := private.my_customer_id();
    if v_location_id is null then
      -- The one location whose online outlets cover every division in the order.
      select count(*), min(x.location_id::text)::uuid into v_count, v_location_id
      from (
        select dl.location_id from public.division_locations dl
        where dl.id = any ((select private.online_outlets())::uuid[]) and dl.division_id = any (v_divisions)
        group by dl.location_id having count(distinct dl.division_id) = cardinality(v_divisions)
      ) x;
      if v_count <> 1 then
        raise exception 'MAKOLA_INVALID_INPUT: location_id is required' using errcode = 'P0001';
      end if;
    end if;
  else
    if v_staff_id is null then
      raise exception 'MAKOLA_FORBIDDEN: % orders are placed by staff', v_channel using errcode = 'P0001';
    end if;
    if v_origin is not null and v_origin <> 'pos' then
      raise exception 'MAKOLA_INVALID_INPUT: origin_app must be pos' using errcode = 'P0001';
    end if;
    v_origin := 'pos';
    if v_location_id is null then
      raise exception 'MAKOLA_INVALID_INPUT: location_id is required' using errcode = 'P0001';
    end if;
    v_customer_id := private.juuid(v_customer, 'id');
  end if;

  select * into v_location from public.locations where id = v_location_id and is_active;
  if v_location.id is null then
    raise exception 'MAKOLA_INVALID_INPUT: unknown location' using errcode = 'P0001';
  end if;

  if v_channel <> 'online' then
    -- A registered POS terminal where the location requires one (ADR-031), and an
    -- unlocked register (FR-P-16). The terminal is recorded on the order.
    perform private.pos_terminal(v_location.id);
    perform private.require_pos_unlocked();
    if v_customer_id is not null then
      if not v_location_id = any ((select private.my_locations('customers.view'))::uuid[]) then
        raise exception 'MAKOLA_FORBIDDEN: you cannot look up customers here' using errcode = 'P0001';
      end if;
      if not exists (select 1 from public.customers c where c.id = v_customer_id and c.merged_into_id is null) then
        raise exception 'MAKOLA_INVALID_INPUT: unknown customer' using errcode = 'P0001';
      end if;
    end if;
  end if;

  if v_channel = 'online' and v_customer_id is not null
     and exists (select 1 from public.customers c where c.id = v_customer_id and c.blocked_at is not null) then
    raise exception 'MAKOLA_FORBIDDEN: this customer cannot place orders online' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'channel', v_channel,
    'origin_app', v_origin,
    'location_id', v_location.id,
    'timezone', v_location.timezone,
    'staff_id', v_staff_id,
    'customer_id', v_customer_id,
    'customer', v_customer,
    'actor_key', case
      when v_staff_id is not null then 'staff:' || v_staff_id
      when v_customer_id is not null then 'customer:' || v_customer_id
      when auth.uid() is not null then 'user:' || auth.uid()
      else 'guest' end
  );
end;
$$;


ALTER FUNCTION "private"."order_context"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."order_due_cents"("p_order_id" "uuid") RETURNS bigint
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select greatest(private.order_owed_cents(p_order_id)
                  - coalesce((select sum(p.amount_cents) from public.payments p
                              where p.order_id = p_order_id and p.status = 'succeeded'), 0)
                  + coalesce((select sum(r.amount_cents) from public.refunds r
                              where r.order_id = p_order_id and r.status in ('requested', 'sent', 'succeeded')), 0),
                  0)::bigint;
$$;


ALTER FUNCTION "private"."order_due_cents"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."order_options"("p" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare
  v_tip integer := coalesce(private.jint(p, 'tip_bps'), 0);
  v_payment text := coalesce(private.jtext(p, 'payment', 20), 'pay_at_pickup');  -- ADR-074
begin
  perform private.assert_keys(p, array[
    'channel', 'origin_app', 'location_id', 'customer', 'groups', 'lines', 'coupon_code', 'tip_bps',
    'related_order_id', 'confirm_after_cutoff', 'expected_total_cents', 'idempotency_key', 'customer_note',
    'cutoff_approvals', 'payment', 'use_reward'], 'an order');
  if v_payment not in ('pay_at_pickup', 'card') then  -- ADR-074
    raise exception 'MAKOLA_INVALID_INPUT: payment is pay_at_pickup or card' using errcode = 'P0001';
  end if;
  if v_tip not between 0 and 5000 then
    raise exception 'MAKOLA_INVALID_INPUT: tip_bps must be between 0 and 5000' using errcode = 'P0001';
  end if;
  return jsonb_build_object('tip_bps', v_tip, 'payment', v_payment);
end;
$$;


ALTER FUNCTION "private"."order_options"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."order_owed_cents"("p_order_id" "uuid") RETURNS bigint
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(sum(private.group_owed_cents(g)), 0)::bigint
  from public.fulfillment_groups g where g.order_id = p_order_id;
$$;


ALTER FUNCTION "private"."order_owed_cents"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."order_result"("p_order_id" "uuid", "p_token" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'order_id', o.id,
    'order_ref', o.order_ref,
    'display_number', o.display_number,
    'public_token', p_token,
    'status', o.status,
    'total_cents', o.total_cents,
    'payment_status', o.payment_status,
    'groups', (select jsonb_agg(jsonb_build_object('id', g.id, 'label', g.label, 'division_id', g.division_id,
                                                   'status', g.status, 'method', g.method, 'version', g.version)
                                order by g.label)
               from public.fulfillment_groups g where g.order_id = o.id))
  from public.orders o where o.id = p_order_id;
$$;


ALTER FUNCTION "private"."order_result"("p_order_id" "uuid", "p_token" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."order_token"("p_order_id" "uuid", "p_idempotency_key" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select encode(extensions.hmac(convert_to(p_order_id::text || ':' || p_idempotency_key::text, 'UTF8'), s.value, 'sha256'), 'hex')
  from private.secrets s where s.name = 'order_token_key';
$$;


ALTER FUNCTION "private"."order_token"("p_order_id" "uuid", "p_idempotency_key" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."outlet_is_open"("p_division_location_id" "uuid", "p_at" timestamp with time zone DEFAULT "now"()) RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_local timestamp;
  v_date date;
  v_time time;
begin
  select p_at at time zone l.timezone into v_local
  from public.division_locations dl
  join public.locations l on l.id = dl.location_id
  where dl.id = p_division_location_id;

  if v_local is null then
    return false;
  end if;

  v_date := v_local::date;
  v_time := v_local::time;

  if exists (select 1 from public.division_location_special_hours s
             where s.division_location_id = p_division_location_id and s.date = v_date) then
    return exists (
      select 1 from public.division_location_special_hours s
      where s.division_location_id = p_division_location_id and s.date = v_date
        and not s.is_closed and v_time >= s.opens_at and v_time < s.closes_at
    ) and not exists (
      select 1 from public.division_location_special_hours s
      where s.division_location_id = p_division_location_id and s.date = v_date and s.is_closed
    );
  end if;

  return exists (
    select 1 from public.division_location_hours h
    where h.division_location_id = p_division_location_id
      and h.weekday = extract(dow from v_date)
      and v_time >= h.opens_at and v_time < h.closes_at
  );
end;
$$;


ALTER FUNCTION "private"."outlet_is_open"("p_division_location_id" "uuid", "p_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."payment_work_due"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
      select 1 from private.card_payment_checks c join public.payments p on p.id = c.payment_id
      where c.next_check_at <= now()
        and ((p.status = 'pending' and p.expires_at <= now())
             or (p.status = 'cancelled' and p.provider_reference is not null
                 and coalesce(p.provider_state, '') not in ('canceled', 'succeeded'))))
    or exists (
      select 1 from private.refund_attempts a join public.refunds r on r.id = a.refund_id
      where a.next_attempt_at <= now() and r.status in ('requested', 'sent'));
$$;


ALTER FUNCTION "private"."payment_work_due"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."pos_idle_minutes"() RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select 10;
$$;


ALTER FUNCTION "private"."pos_idle_minutes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."pos_order_json"("p_order_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'id', o.id,
    'number', o.display_number,
    'order_ref', o.order_ref,
    'channel', o.channel,
    'status', o.status,
    'payment_status', o.payment_status,
    'placed_at', o.placed_at,
    'customer', o.contact_name,
    'phone', o.contact_phone_e164,
    'note', o.customer_note,
    'addon_to', (select r.display_number from public.orders r where r.id = o.related_order_id),
    'addons', (select coalesce(jsonb_agg(a.display_number order by a.placed_at), '[]'::jsonb)
               from public.orders a where a.related_order_id = o.id and a.status <> 'cancelled'),
    'placed_by', (select s.display_name from public.staff_members s where s.id = o.assisted_by_staff_id),
    'placed_by_me', o.assisted_by_staff_id = private.my_staff_id(),
    'terminal', (select d.name from public.devices d where d.id = o.pos_device_id),
    'subtotal_cents', o.subtotal_cents,
    'discount_cents', o.discount_cents,
    'tax_cents', o.tax_cents,
    'total_cents', o.total_cents,
    'owed_cents', private.order_owed_cents(o.id),
    'due_cents', private.order_due_cents(o.id),
    'paid_cents', (select coalesce(sum(p.amount_cents), 0) from public.payments p
                   where p.order_id = o.id and p.status = 'succeeded'),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('method', p.method, 'amount_cents', p.amount_cents,
                                                              'change_cents', p.change_cents, 'at', p.succeeded_at)
                                           order by p.succeeded_at), '[]'::jsonb)
                 from public.payments p where p.order_id = o.id and p.status = 'succeeded'),
    'groups', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', g.id, 'label', g.label, 'division', d.name, 'division_code', d.code, 'method', g.method,
                 'status', g.status, 'hold_reason', g.hold_reason, 'scheduled_for', g.scheduled_for,
                 'ready_at', g.ready_at, 'cancel_reason', g.cancel_reason, 'division_location_id', g.division_location_id,
                 'items', (select coalesce(jsonb_agg(jsonb_build_object(
                             'name', i.product_name, 'variant', i.variant_name, 'quantity', i.quantity,
                             'unit', i.unit_of_measure,
                             'removed_quantity', (private.item_removed(i.id) ->> 'quantity')::numeric,
                             'line_total_cents', i.line_total_cents, 'note', i.notes,
                             'modifiers', (select coalesce(jsonb_agg(m.option_name order by m.id), '[]'::jsonb)
                                           from public.order_item_modifiers m where m.order_item_id = i.id))
                             order by i.line_number), '[]'::jsonb)
                           from public.order_items i where i.fulfillment_group_id = g.id))
               order by g.label), '[]'::jsonb)
               from public.fulfillment_groups g join public.divisions d on d.id = g.division_id
               where g.order_id = o.id))
  from public.orders o where o.id = p_order_id;
$$;


ALTER FUNCTION "private"."pos_order_json"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."pos_terminal"("p_location_id" "uuid", "p_needed" boolean DEFAULT true) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_token text := private.request_device_token();
  v_hash bytea;
  v public.devices;
begin
  if v_token is null then
    if p_needed and coalesce((select require_registered_pos_terminal from public.locations where id = p_location_id),
                             true) then
      raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: this location takes orders only from a registered POS terminal'
        using errcode = 'P0001';
    end if;
    return null;
  end if;
  v_hash := extensions.digest(v_token, 'sha256');
  select * into v from public.devices where token_hash = v_hash and kind = 'pos_terminal';
  if v.id is null then
    select * into v from public.devices
    where token_hash_previous = v_hash and previous_valid_until > now() and status = 'active' and kind = 'pos_terminal';
  end if;
  if v.id is null then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: unknown POS terminal' using errcode = 'P0001';
  end if;
  if v.status = 'revoked' then
    raise exception 'MAKOLA_DEVICE_REVOKED: this till was disconnected by a manager' using errcode = 'P0001';
  end if;
  if v.status <> 'active' then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: the POS terminal is not paired' using errcode = 'P0001';
  end if;
  if v.location_id is distinct from p_location_id then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: this till belongs to another location' using errcode = 'P0001';
  end if;
  perform set_config('makola.pos_terminal_id', v.id::text, true);
  return v.id;
end;
$$;


ALTER FUNCTION "private"."pos_terminal"("p_location_id" "uuid", "p_needed" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."prepare_offering"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  new.fulfillment_division_id := coalesce(new.fulfillment_division_id, new.division_id);
  if new.image_id is not null and not exists (
    select 1 from public.product_images i where i.id = new.image_id and i.product_id = new.product_id
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: the image belongs to another product' using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."prepare_offering"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."prepare_offering_stock"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if new.inventory_location_id is null and exists (
    select 1 from public.division_offerings o
    where o.id = new.offering_id and o.inventory_mode <> 'untracked'
  ) then
    select il.id into new.inventory_location_id
    from public.inventory_locations il
    where il.division_location_id = new.division_location_id and il.is_default;
  end if;
  if new.inventory_location_id is not null and not exists (
    select 1 from public.inventory_locations il
    where il.id = new.inventory_location_id and il.division_location_id = new.division_location_id
  ) then
    raise exception 'MAKOLA_INVALID_SCOPE: the inventory location belongs to another outlet' using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."prepare_offering_stock"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."price_cart"("p_cart" "jsonb", "p_order_discount_cents" bigint DEFAULT 0, "p_tip_bps" integer DEFAULT 0) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare
  v_lines jsonb := p_cart -> 'lines';
  v_groups jsonb := p_cart -> 'groups';
  v_n integer := jsonb_array_length(p_cart -> 'lines');
  v_sub bigint[];
  v_ldisc bigint[];
  v_weight bigint[];
  v_alloc bigint[];
  v_tax bigint[];
  v_idx integer[];
  v_part bigint[];
  v_key record;
  v_discount bigint;
  v_group jsonb;
  v_out_groups jsonb := '[]'::jsonb;
  v_out_lines jsonb := '[]'::jsonb;
  v_gi integer;
  v_g_sub bigint;
  v_g_disc bigint;
  v_g_tax bigint;
  v_fee bigint;
  v_tip bigint;
  v_has_delivery boolean := false;
begin
  if p_order_discount_cents < 0 or p_tip_bps < 0 or p_tip_bps > 5000 then
    raise exception 'MAKOLA_INVALID_INPUT: discount and tip must be within range' using errcode = 'P0001';
  end if;

  select array_agg(round(((l ->> 'unit_price_cents')::numeric + (l ->> 'modifiers_unit_cents')::numeric)
                         * (l ->> 'quantity')::numeric)::bigint order by o),
         array_agg(coalesce((l ->> 'line_discount_cents')::bigint, 0) order by o),
         array_agg(case when coalesce((l ->> 'discount_eligible')::boolean, true) then 1 else 0 end order by o)
  into v_sub, v_ldisc, v_weight
  from jsonb_array_elements(v_lines) with ordinality e(l, o);

  for i in 1 .. v_n loop
    if v_ldisc[i] < 0 or v_ldisc[i] > v_sub[i] then
      raise exception 'MAKOLA_INVALID_INPUT: a line discount is out of range' using errcode = 'P0001';
    end if;
    v_weight[i] := v_weight[i] * (v_sub[i] - v_ldisc[i]);
  end loop;

  select least(p_order_discount_cents, coalesce(sum(w), 0)) into v_discount from unnest(v_weight) w;
  v_alloc := private.allocate(v_discount, v_weight);
  v_tax := array_fill(0::bigint, array[v_n]);

  for v_key in
    select distinct (l ->> 'group_index')::integer gi, l ->> 'tax_category_code' code, (l ->> 'tax_rate_bps')::integer bps
    from jsonb_array_elements(v_lines) l
  loop
    select array_agg(o::integer order by o) into v_idx
    from jsonb_array_elements(v_lines) with ordinality e(l, o)
    where (l ->> 'group_index')::integer = v_key.gi and l ->> 'tax_category_code' = v_key.code
      and (l ->> 'tax_rate_bps')::integer = v_key.bps;
    v_part := private.allocate(
      round((select sum(v_sub[x] - v_ldisc[x] - v_alloc[x]) from unnest(v_idx) x)::numeric * v_key.bps / 10000)::bigint,
      array(select v_sub[x] - v_ldisc[x] - v_alloc[x] from unnest(v_idx) x order by x));
    for i in 1 .. cardinality(v_idx) loop
      v_tax[v_idx[i]] := v_part[i];
    end loop;
  end loop;

  for i in 1 .. v_n loop
    v_out_lines := v_out_lines || jsonb_build_array(v_lines -> (i - 1) || jsonb_build_object(
      'line_subtotal_cents', v_sub[i],
      'line_discount_cents', v_ldisc[i],
      'order_discount_alloc_cents', v_alloc[i],
      'taxable_cents', v_sub[i] - v_ldisc[i] - v_alloc[i],
      'tax_cents', v_tax[i],
      'line_total_cents', v_sub[i] - v_ldisc[i] - v_alloc[i] + v_tax[i]));
  end loop;

  for v_group in select value from jsonb_array_elements(v_groups) loop
    v_gi := (v_group ->> 'index')::integer;
    select coalesce(sum((l ->> 'line_subtotal_cents')::bigint), 0),
           coalesce(sum((l ->> 'line_discount_cents')::bigint + (l ->> 'order_discount_alloc_cents')::bigint), 0),
           coalesce(sum((l ->> 'tax_cents')::bigint), 0)
    into v_g_sub, v_g_disc, v_g_tax
    from jsonb_array_elements(v_out_lines) l where (l ->> 'group_index')::integer = v_gi;

    v_fee := 0;
    v_tip := 0;
    if v_group ->> 'method' = 'delivery' then
      v_has_delivery := true;
      if v_g_sub - v_g_disc < coalesce((v_group ->> 'delivery_minimum_cents')::bigint, 0) then
        raise exception 'MAKOLA_INVALID_INPUT: the delivery minimum is % cents', v_group ->> 'delivery_minimum_cents'
          using errcode = 'P0001';
      end if;
      if coalesce((v_group ->> 'delivery_fee_taxable')::boolean, false) then
        -- Taxing the delivery fee waits for the accountant's answer (Q-04).
        raise exception 'MAKOLA_INVALID_INPUT: taxable delivery fees are not supported yet' using errcode = 'P0001';
      end if;
      v_fee := case when (v_group ->> 'free_delivery_threshold_cents') is not null
                         and v_g_sub - v_g_disc >= (v_group ->> 'free_delivery_threshold_cents')::bigint
                    then 0 else coalesce((v_group ->> 'delivery_fee_cents')::bigint, 0) end;
      v_tip := round((v_g_sub - v_g_disc)::numeric * p_tip_bps / 10000)::bigint;
    end if;

    v_out_groups := v_out_groups || jsonb_build_array(v_group || jsonb_build_object(
      'subtotal_cents', v_g_sub,
      'discount_cents', v_g_disc,
      'tax_cents', v_g_tax,
      'fee_cents', v_fee,
      'tip_cents', v_tip,
      'total_cents', v_g_sub - v_g_disc + v_g_tax + v_fee + v_tip));
  end loop;

  if p_tip_bps > 0 and not v_has_delivery then
    raise exception 'MAKOLA_INVALID_INPUT: tips are taken on delivery orders only' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'lines', v_out_lines,
    'groups', v_out_groups,
    'subtotal_cents', (select coalesce(sum((g ->> 'subtotal_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'discount_cents', (select coalesce(sum((g ->> 'discount_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'tax_cents', (select coalesce(sum((g ->> 'tax_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'fee_cents', (select coalesce(sum((g ->> 'fee_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'tip_cents', (select coalesce(sum((g ->> 'tip_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g),
    'total_cents', (select coalesce(sum((g ->> 'total_cents')::bigint), 0) from jsonb_array_elements(v_out_groups) g)
  );
end;
$$;


ALTER FUNCTION "private"."price_cart"("p_cart" "jsonb", "p_order_discount_cents" bigint, "p_tip_bps" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."product_image_variant_check"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if new.variant_id is not null and not exists (
    select 1 from public.product_variants v where v.id = new.variant_id and v.product_id = new.product_id
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: the size belongs to another product' using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."product_image_variant_check"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."promotion_amount"("p" "jsonb") RETURNS TABLE("kind" "text", "value" integer)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $_$
begin
  kind := private.jtext(p, 'kind', 10);
  value := private.jint(p, 'value');
  if kind = 'percent' and value between 1 and 90 then
    return next;
  elsif kind = 'amount' and value between 1 and 100000 then
    return next;
  else
    raise exception 'MAKOLA_INVALID_INPUT: the saving is 1–90%% or $0.01–$1,000 off' using errcode = 'P0001';
  end if;
end;
$_$;


ALTER FUNCTION "private"."promotion_amount"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."promotion_dates"("p" "jsonb") RETURNS TABLE("starts_at" timestamp with time zone, "ends_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
begin
  starts_at := private.jtimestamp(p, 'starts_at');
  ends_at := private.jtimestamp(p, 'ends_at');
  if ends_at is not null and starts_at is not null and ends_at <= starts_at then
    raise exception 'MAKOLA_INVALID_INPUT: the end must come after the start' using errcode = 'P0001';
  end if;
  return next;
end;
$$;


ALTER FUNCTION "private"."promotion_dates"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."promotion_row"("p_kind" "text", "p_id" "uuid") RETURNS TABLE("division_id" "uuid", "entity_type" "text", "row_data" "jsonb")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if p_kind = 'offer' then
    return query select o.division_id, 'offer'::text, to_jsonb(o) from public.offers o
                 where o.id = p_id and o.archived_at is null;
  elsif p_kind = 'code' then
    return query select c.division_id, 'promo_code'::text, to_jsonb(c) from public.promo_codes c
                 where c.id = p_id and c.archived_at is null;
  elsif p_kind = 'banner' then
    return query select b.division_id, 'promo_banner'::text, to_jsonb(b) from public.promo_banners b
                 where b.id = p_id and b.archived_at is null;
  else
    raise exception 'MAKOLA_INVALID_INPUT: kind is offer, code or banner' using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."promotion_row"("p_kind" "text", "p_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."promotion_state"("p_active" boolean, "p_starts" timestamp with time zone, "p_ends" timestamp with time zone) RETURNS "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select case when not p_active then 'off'
              when p_ends is not null and p_ends <= now() then 'ended'
              when p_starts is not null and p_starts > now() then 'scheduled'
              else 'live' end;
$$;


ALTER FUNCTION "private"."promotion_state"("p_active" boolean, "p_starts" timestamp with time zone, "p_ends" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."promotions_allowed"("p_division_id" "uuid", "p_permission" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select exists (
    select 1 from public.division_locations dl
    where dl.division_id = p_division_id
      and dl.id = any ((select private.my_outlets(p_permission))::uuid[]));
$$;


ALTER FUNCTION "private"."promotions_allowed"("p_division_id" "uuid", "p_permission" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."protect_columns"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_col text;
begin
  foreach v_col in array tg_argv loop
    if v_old -> v_col is distinct from v_new -> v_col then
      raise exception 'MAKOLA_IMMUTABLE: %.% cannot be changed', tg_table_name, v_col
        using errcode = 'P0001';
    end if;
  end loop;
  return new;
end;
$$;


ALTER FUNCTION "private"."protect_columns"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."public_offerings"() RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(array_agg(distinct o.id), '{}')
  from public.division_offerings o
  join public.products p on p.id = o.product_id and p.archived_at is null
  join public.offering_locations ol on ol.offering_id = o.id and ol.is_listed
  where o.status = 'active' and o.available_online
    and ol.division_location_id = any ((select private.online_outlets())::uuid[]);
$$;


ALTER FUNCTION "private"."public_offerings"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."purge_old_records"() RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  delete from public.notification_outbox
  where status in ('sent', 'failed', 'withdrawn') and created_at < now() - interval '90 days';
  delete from private.device_pairing_failures where failed_at < now() - interval '1 day';
$$;


ALTER FUNCTION "private"."purge_old_records"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."put_staff_details"("p_staff_member_id" "uuid", "p_clean" "jsonb") RETURNS "text"[]
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_old jsonb;
  v_new jsonb;
  v_changed text[];
  d private.staff_details;
  v_name text;
begin
  insert into private.staff_details (staff_member_id) values (p_staff_member_id) on conflict do nothing;
  select to_jsonb(x) || jsonb_build_object('first_name', s.first_name, 'last_name', s.last_name, 'email', s.contact_email)
    into v_old
  from public.staff_members s join private.staff_details x on x.staff_member_id = s.id
  where s.id = p_staff_member_id for update;
  v_new := v_old || p_clean;
  select coalesce(array_agg(k order by k), '{}'::text[]) into v_changed
  from jsonb_object_keys(p_clean) k where v_old ->> k is distinct from v_new ->> k;
  if cardinality(v_changed) = 0 then
    return v_changed;
  end if;
  if v_changed && array['first_name', 'last_name'] and v_new ->> 'first_name' is null then
    raise exception 'MAKOLA_INVALID_INPUT: give a first name' using errcode = 'P0001';
  end if;
  if 'staff_number' = any (v_changed) and exists (
    select 1 from private.staff_details x
    where lower(x.staff_number) = lower(v_new ->> 'staff_number') and x.staff_member_id <> p_staff_member_id
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: that staff number is taken' using errcode = 'P0001';
  end if;

  d := jsonb_populate_record(null::private.staff_details, v_new);
  update private.staff_details x set
    phone = d.phone, job_title = d.job_title, start_date = d.start_date, employment_type = d.employment_type,
    staff_number = d.staff_number, emergency_name = d.emergency_name, emergency_phone = d.emergency_phone,
    emergency_relationship = d.emergency_relationship, date_of_birth = d.date_of_birth, address = d.address,
    notes = d.notes
  where x.staff_member_id = p_staff_member_id;
  v_name := nullif(concat_ws(' ', v_new ->> 'first_name', v_new ->> 'last_name'), '');
  update public.staff_members s set
    first_name = v_new ->> 'first_name', last_name = v_new ->> 'last_name',
    contact_email = (v_new ->> 'email')::extensions.citext,
    display_name = case when p_clean ?| array['first_name', 'last_name'] and v_name is not null
                        then v_name else s.display_name end
  where s.id = p_staff_member_id;
  return v_changed;
end;
$$;


ALTER FUNCTION "private"."put_staff_details"("p_staff_member_id" "uuid", "p_clean" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."queue_order_adjusted"("p_order_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id;
  if v_order.contact_email is null or exists (
    select 1 from public.notification_outbox n
    where n.order_id = p_order_id and n.kind = 'order_adjusted' and n.status = 'queued') then
    return;
  end if;
  insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id, send_after)
  values ('order_adjusted', v_order.contact_email, jsonb_build_object('order_id', p_order_id, 'since', now()),
          'order_adjusted:' || p_order_id || ':' || gen_random_uuid(), p_order_id, now() + interval '3 minutes');
end;
$$;


ALTER FUNCTION "private"."queue_order_adjusted"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."queue_order_ready"("p_order_id" "uuid", "p_trigger" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id;
  if v_order.contact_email is null or not exists (select 1 from private.order_collection(p_order_id)) then
    return;
  end if;
  if exists (
    select 1 from public.notification_outbox n
    where n.order_id = p_order_id and n.kind = 'order_ready' and n.status in ('queued', 'sending', 'sent')
      and n.created_at >= coalesce((select max(e.created_at) from public.order_events e
                                    where e.order_id = p_order_id and e.event_type = 'undone'), '-infinity')) then
    return;
  end if;
  insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id, send_after)
  values ('order_ready', v_order.contact_email, jsonb_build_object('order_id', p_order_id),
          'order_ready:' || p_order_id || ':' || p_trigger, p_order_id, now() + interval '60 seconds')
  on conflict (dedupe_key) do nothing;
end;
$$;


ALTER FUNCTION "private"."queue_order_ready"("p_order_id" "uuid", "p_trigger" "text") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payments" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "method" "public"."payment_method" NOT NULL,
    "status" "public"."payment_status" NOT NULL,
    "amount_cents" bigint NOT NULL,
    "currency" character(3) DEFAULT 'USD'::"bpchar" NOT NULL,
    "provider" "text",
    "provider_reference" "text",
    "collected_by_staff_id" "uuid",
    "collected_on_device_id" "uuid",
    "received_cents" bigint,
    "change_cents" bigint,
    "card_brand" "text",
    "card_last4" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "succeeded_at" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "livemode" boolean,
    "expires_at" timestamp with time zone,
    "provider_state" "text",
    "provider_state_at" timestamp with time zone,
    "failure_message" "text",
    "wallet" "text",
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "payments_amount_cents_check" CHECK (("amount_cents" >= 0)),
    CONSTRAINT "payments_card_brand_check" CHECK (("char_length"("card_brand") <= 20)),
    CONSTRAINT "payments_card_last4_check" CHECK (("card_last4" ~ '^[0-9]{4}$'::"text")),
    CONSTRAINT "payments_card_online_check" CHECK ((("method" <> 'card_online'::"public"."payment_method") OR (("provider" = 'stripe'::"text") AND ("expires_at" IS NOT NULL)))),
    CONSTRAINT "payments_change_cents_check" CHECK (("change_cents" >= 0)),
    CONSTRAINT "payments_check" CHECK ((("status" = 'succeeded'::"public"."payment_status") <= ("succeeded_at" IS NOT NULL))),
    CONSTRAINT "payments_check1" CHECK ((("method" <> ALL (ARRAY['cash'::"public"."payment_method", 'card_present'::"public"."payment_method"])) OR ("collected_by_staff_id" IS NOT NULL))),
    CONSTRAINT "payments_failure_message_check" CHECK (("char_length"("failure_message") <= 300)),
    CONSTRAINT "payments_provider_check" CHECK (("provider" = 'stripe'::"text")),
    CONSTRAINT "payments_provider_state_check" CHECK (("provider_state" = ANY (ARRAY['requires_payment_method'::"text", 'requires_confirmation'::"text", 'requires_action'::"text", 'processing'::"text", 'requires_capture'::"text", 'succeeded'::"text", 'canceled'::"text"]))),
    CONSTRAINT "payments_received_cents_check" CHECK (("received_cents" >= 0)),
    CONSTRAINT "payments_wallet_check" CHECK (("wallet" ~ '^[a-z_]{1,30}$'::"text"))
);


ALTER TABLE "public"."payments" OWNER TO "postgres";


COMMENT ON COLUMN "public"."payments"."provider_state" IS 'The provider''s own state (Stripe PaymentIntent status) and, in provider_state_at, the event time it came from.';



COMMENT ON COLUMN "public"."payments"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."payments"."origin" IS 'Where the row was made; never changes';



CREATE OR REPLACE FUNCTION "private"."queue_part_refund"("p_payment" "public"."payments", "p_kind" "public"."refund_kind", "p_amount" bigint, "p_reason" "text", "p_staff" "uuid", "p_group_id" "uuid", "p_removal_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid;
  v_actor record;
begin
  select * into v_actor from private.event_actor();
  insert into public.refunds (payment_id, order_id, kind, status, amount_cents, currency, reason, requested_by_staff_id,
                              fulfillment_group_id, order_item_removal_id)
  values (p_payment.id, p_payment.order_id, p_kind, 'requested', p_amount, p_payment.currency, left(p_reason, 300),
          p_staff, p_group_id, p_removal_id)
  returning id into v_id;
  insert into private.refund_attempts (refund_id) values (v_id);
  insert into public.order_events (order_id, fulfillment_group_id, event_type, actor_kind, actor_id, device_id, note)
  values (p_payment.order_id, p_group_id, 'refund_requested', v_actor.actor_kind, v_actor.actor_id, v_actor.device_id,
          left(to_char(p_amount / 100.0, 'FM999999990.00') || ' ' || p_payment.currency
               || coalesce(': ' || p_reason, ''), 300));
  return v_id;
end;
$$;


ALTER FUNCTION "private"."queue_part_refund"("p_payment" "public"."payments", "p_kind" "public"."refund_kind", "p_amount" bigint, "p_reason" "text", "p_staff" "uuid", "p_group_id" "uuid", "p_removal_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."queue_refund"("p_payment" "public"."payments", "p_kind" "public"."refund_kind", "p_amount" bigint, "p_reason" "text", "p_staff" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_id uuid;
  v_actor record;
begin
  select * into v_actor from private.event_actor();
  insert into public.refunds (payment_id, order_id, kind, status, amount_cents, currency, reason, requested_by_staff_id)
  values (p_payment.id, p_payment.order_id, p_kind, 'requested', p_amount, p_payment.currency, p_reason, p_staff)
  returning id into v_id;
  insert into private.refund_attempts (refund_id) values (v_id);
  insert into public.order_events (order_id, event_type, actor_kind, actor_id, note)
  values (p_payment.order_id, 'refund_requested', v_actor.actor_kind, v_actor.actor_id,
          to_char(p_amount / 100.0, 'FM999999990.00') || ' ' || p_payment.currency
            || coalesce(': ' || p_reason, ''));
  return v_id;
end;
$$;


ALTER FUNCTION "private"."queue_refund"("p_payment" "public"."payments", "p_kind" "public"."refund_kind", "p_amount" bigint, "p_reason" "text", "p_staff" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."random_code"("p_length" integer) RETURNS "text"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_code text := '';
  v_bytes bytea;
  v_byte integer;
begin
  while char_length(v_code) < p_length loop
    v_bytes := extensions.gen_random_bytes(16);
    for i in 0 .. 15 loop
      v_byte := get_byte(v_bytes, i);
      -- 248 = 8 × 31: dropping larger bytes keeps every character equally likely.
      if v_byte < 248 and char_length(v_code) < p_length then
        v_code := v_code || substr(v_alphabet, (v_byte % 31) + 1, 1);
      end if;
    end loop;
  end loop;
  return v_code;
end;
$$;


ALTER FUNCTION "private"."random_code"("p_length" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."recent_totp"("p_seconds" integer) RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $_$
  select exists (
    select 1 from jsonb_array_elements(
      case when jsonb_typeof((select auth.jwt()) -> 'amr') = 'array' then (select auth.jwt()) -> 'amr'
           else '[]'::jsonb end) a
    where a ->> 'method' = 'totp'
      and (a ->> 'timestamp') ~ '^[0-9]{1,12}$'
      and (a ->> 'timestamp')::bigint >= extract(epoch from now())::bigint - p_seconds);
$_$;


ALTER FUNCTION "private"."recent_totp"("p_seconds" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."refresh_order_status"("p_order_id" "uuid") RETURNS "public"."order_status"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_status public.order_status;
begin
  select private.derive_order_status(array_agg(g.status), array_agg(g.hold_reason)) into v_status
  from public.fulfillment_groups g where g.order_id = p_order_id;
  update public.orders set status = v_status where id = p_order_id and status is distinct from v_status;
  return v_status;
end;
$$;


ALTER FUNCTION "private"."refresh_order_status"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."refresh_payment_status"("p_order_id" "uuid") RETURNS "public"."order_payment_status"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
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


ALTER FUNCTION "private"."refresh_payment_status"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."refund_committed"("p_payment_id" "uuid") RETURNS bigint
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(sum(amount_cents), 0)::bigint from public.refunds
  where payment_id = p_payment_id and status in ('requested', 'sent', 'succeeded');
$$;


ALTER FUNCTION "private"."refund_committed"("p_payment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."refund_excess"("p_order_id" "uuid", "p_group_id" "uuid", "p_removal_id" "uuid", "p_reason" "text") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_pay public.payments;
  v_excess bigint;
begin
  select * into v_pay from public.payments
  where order_id = p_order_id and method = 'card_online' and status = 'succeeded'
  order by succeeded_at desc limit 1 for update;
  if v_pay.id is null then
    return 0;
  end if;
  select coalesce(sum(p.amount_cents), 0) - private.order_owed_cents(p_order_id)
         - (select coalesce(sum(r.amount_cents), 0) from public.refunds r
            where r.order_id = p_order_id and r.status in ('requested', 'sent', 'succeeded'))
  into v_excess
  from public.payments p where p.order_id = p_order_id and p.status = 'succeeded';
  v_excess := least(v_excess, v_pay.amount_cents - private.refund_committed(v_pay.id));
  if v_excess <= 0 then
    return 0;
  end if;
  perform private.queue_part_refund(v_pay, 'order_change', v_excess, p_reason, null, p_group_id, p_removal_id);
  perform private.audit('payment.refund_requested', 'payment', v_pay.id, null,
                        jsonb_build_object('order_id', p_order_id, 'amount_cents', v_excess, 'reason', p_reason,
                                           'automatic', true, 'fulfillment_group_id', p_group_id,
                                           'order_item_removal_id', p_removal_id),
                        null, (select o.location_id from public.orders o where o.id = p_order_id));
  return v_excess;
end;
$$;


ALTER FUNCTION "private"."refund_excess"("p_order_id" "uuid", "p_group_id" "uuid", "p_removal_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."refund_status_from_provider"("p_status" "text") RETURNS "public"."refund_status"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select case p_status
    when 'succeeded' then 'succeeded'
    when 'failed' then 'failed'
    when 'canceled' then 'canceled'
    else 'sent' end::public.refund_status;
$$;


ALTER FUNCTION "private"."refund_status_from_provider"("p_status" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."reject_blocked_online_order"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_email text := nullif(lower(btrim(new.contact_email)), '');
begin
  if new.channel = 'online' and exists (
    select 1 from public.customers c
    where c.blocked_at is not null and c.merged_into_id is null
      and (c.id = new.customer_id
           or c.id = (select g.merged_into_id from public.customers g where g.id = new.customer_id)
           or (v_email is not null and c.email_normalized = v_email))
  ) then
    raise exception 'MAKOLA_FORBIDDEN: this customer cannot place orders online' using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."reject_blocked_online_order"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."reject_change"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  raise exception 'MAKOLA_IMMUTABLE: % is append-only', tg_table_name using errcode = 'P0001';
end;
$$;


ALTER FUNCTION "private"."reject_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."release_due_groups"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v record;
  v_to public.fulfillment_status;
  v_count integer := 0;
begin
  for v in
    select g.id, g.order_id, o.channel, dl.auto_accept_online, dl.auto_accept_pos
    from public.fulfillment_groups g
    join public.orders o on o.id = g.order_id
    join public.division_locations dl on dl.id = g.division_location_id
    where g.status = 'held' and g.hold_reason = 'scheduled' and g.release_at <= now()
    order by g.release_at, g.id
    for update of g skip locked
  loop
    v_to := case when (v.channel = 'online' and v.auto_accept_online) or (v.channel <> 'online' and v.auto_accept_pos)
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


ALTER FUNCTION "private"."release_due_groups"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."release_paid_order"("p_order_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v record;
  v_to public.fulfillment_status;
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  for v in
    select g.*, dl.auto_accept_online
    from public.fulfillment_groups g join public.division_locations dl on dl.id = g.division_location_id
    where g.order_id = p_order_id and g.status = 'held' and g.hold_reason = 'awaiting_payment'
    order by g.label
  loop
    if v.release_at > now() then
      update public.fulfillment_groups set hold_reason = 'scheduled', version = version + 1 where id = v.id;
      insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                       note)
      values (p_order_id, v.id, 'payment_received', 'held', 'held', 'system', 'held: scheduled');
    else
      v_to := case when v.auto_accept_online then 'accepted' else 'pending' end::public.fulfillment_status;
      update public.fulfillment_groups set
        status = v_to, hold_reason = null, released_at = now(), version = version + 1,
        accepted_at = case when v_to = 'accepted' then now() end
      where id = v.id;
      insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind)
      values (p_order_id, v.id, 'released', 'held', v_to::text, 'system');
      perform private.route_print_jobs('on_release', p_order_id, v.id);
      if v_to = 'accepted' then
        perform private.route_print_jobs('on_accept', p_order_id, v.id);
      end if;
    end if;
  end loop;

  update public.orders set paid_online_at = now() where id = p_order_id;
  perform private.refresh_order_status(p_order_id);
  perform private.route_print_jobs('on_submit', p_order_id);
  perform private.route_print_jobs('on_payment', p_order_id);
  -- The confirmation waits for the payment (it was not sent when the order was placed).
  if v_order.contact_email is not null then
    insert into public.notification_outbox (kind, recipient, payload, dedupe_key, order_id)
    values ('order_confirmation', v_order.contact_email, jsonb_build_object('order_id', p_order_id),
            'order_confirmation:' || p_order_id, p_order_id)
    on conflict (dedupe_key) do nothing;
  end if;
  -- A part cancelled while the payment was on its way is refunded the difference (ADR-090).
  perform private.refund_excess(p_order_id, null, null, 'Part of the order was cancelled before it was paid');
  perform private.refresh_payment_status(p_order_id);
  perform private.signal_order(p_order_id);
end;
$$;


ALTER FUNCTION "private"."release_paid_order"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."request_device_token"() RETURNS "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-makola-device-token', '');
$$;


ALTER FUNCTION "private"."request_device_token"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."request_header"("p_name" "text") RETURNS "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select nullif(current_setting('request.headers', true), '')::json ->> lower(p_name);
$$;


ALTER FUNCTION "private"."request_header"("p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_customer_manager"() RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if private.my_staff_id() is null or cardinality(private.my_outlets('customers.manage')) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: changing customers needs customers.manage and two-step verification'
      using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."require_customer_manager"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_customer_viewer"() RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if private.my_staff_id() is null or cardinality(private.my_outlets('customers.view')) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: customers need customers.view' using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."require_customer_viewer"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_device"("p_capability" "public"."device_capability" DEFAULT NULL::"public"."device_capability") RETURNS "public"."devices"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_token text := private.request_device_token();
  v_hash bytea;
  v public.devices;
begin
  if v_token is null or char_length(v_token) <> 43 then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: no device token' using errcode = 'P0001';
  end if;
  v_hash := extensions.digest(v_token, 'sha256');
  select * into v from public.devices where token_hash = v_hash;
  if v.id is null then
    select * into v from public.devices
    where token_hash_previous = v_hash and previous_valid_until > now() and status = 'active';
  end if;
  if v.id is null then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: unknown device token' using errcode = 'P0001';
  end if;
  if v.status = 'revoked' then
    raise exception 'MAKOLA_DEVICE_REVOKED: this device was disconnected by a manager' using errcode = 'P0001';
  end if;
  if v.status <> 'active' then
    raise exception 'MAKOLA_DEVICE_UNAUTHORIZED: the device is not paired' using errcode = 'P0001';
  end if;
  if p_capability is not null and not (p_capability = any (v.capabilities)) then
    raise exception 'MAKOLA_FORBIDDEN: this device cannot do that' using errcode = 'P0001';
  end if;
  -- The first request with a new token ends the old one's grace period early.
  if v.token_hash = v_hash and v.token_hash_previous is not null then
    update public.devices set token_hash_previous = null, previous_valid_until = null where id = v.id;
  end if;
  if v.last_seen_at is null or v.last_seen_at < now() - interval '30 seconds' then
    update public.devices set last_seen_at = now() where id = v.id;
  end if;
  perform set_config('makola.device_id', v.id::text, true);
  return v;
end;
$$;


ALTER FUNCTION "private"."require_device"("p_capability" "public"."device_capability") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_device_manager"("p_location_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_staff uuid := private.my_staff_id();
begin
  if v_staff is null or p_location_id is null
     or not (p_location_id = any (private.my_locations('devices.manage'))) then
    raise exception 'MAKOLA_FORBIDDEN: managing devices needs devices.manage at this location' using errcode = 'P0001';
  end if;
  return v_staff;
end;
$$;


ALTER FUNCTION "private"."require_device_manager"("p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_display_manager"("p_location_id" "uuid", "p_division_location_id" "uuid", "p_kind" "public"."device_kind") RETURNS "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_staff uuid := private.my_staff_id();
begin
  if v_staff is null or p_location_id is null then
    raise exception 'MAKOLA_FORBIDDEN: managing devices needs devices.manage at this location' using errcode = 'P0001';
  end if;
  if p_location_id = any (private.my_locations('devices.manage')) then
    return v_staff;
  end if;
  if p_kind = 'kds_display'
     and p_division_location_id = any (private.my_outlets('displays.manage'))
     and exists (select 1 from public.division_locations dl
                 where dl.id = p_division_location_id and dl.location_id = p_location_id) then
    return v_staff;
  end if;
  raise exception 'MAKOLA_FORBIDDEN: managing Kitchen displays needs displays.manage at this outlet' using errcode = 'P0001';
end;
$$;


ALTER FUNCTION "private"."require_display_manager"("p_location_id" "uuid", "p_division_location_id" "uuid", "p_kind" "public"."device_kind") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."division_locations" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_id" "uuid" NOT NULL,
    "location_id" "uuid" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "online_ordering_enabled" boolean DEFAULT false NOT NULL,
    "pos_enabled" boolean DEFAULT false NOT NULL,
    "allow_guest_checkout" boolean DEFAULT true NOT NULL,
    "ordering_paused_until" timestamp with time zone,
    "last_order_cutoff_minutes" integer DEFAULT 15 NOT NULL,
    "pickup_enabled" boolean DEFAULT true NOT NULL,
    "delivery_enabled" boolean DEFAULT false NOT NULL,
    "delivery_fee_cents" bigint DEFAULT 0 NOT NULL,
    "delivery_fee_taxable" boolean DEFAULT false NOT NULL,
    "delivery_minimum_cents" bigint DEFAULT 0 NOT NULL,
    "free_delivery_threshold_cents" bigint,
    "currency" character(3) DEFAULT 'USD'::"bpchar" NOT NULL,
    "prep_minutes_min" integer DEFAULT 15 NOT NULL,
    "prep_minutes_max" integer DEFAULT 30 NOT NULL,
    "auto_accept_online" boolean DEFAULT false NOT NULL,
    "auto_accept_pos" boolean DEFAULT true NOT NULL,
    "require_payment_before_handover" boolean DEFAULT true NOT NULL,
    "customer_cancel_window_minutes" integer DEFAULT 5 NOT NULL,
    "allowed_pos_methods" "public"."fulfillment_method"[] DEFAULT '{pickup}'::"public"."fulfillment_method"[] NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "collection_deadline_minutes" integer DEFAULT 60 NOT NULL,
    "kds_warning_minutes" integer DEFAULT 10 NOT NULL,
    "kds_late_minutes" integer DEFAULT 20 NOT NULL,
    "kds_scheduled_lead_minutes" integer DEFAULT 240 NOT NULL,
    "kds_alert_minutes" integer,
    "kds_sound_on_new" boolean DEFAULT true NOT NULL,
    "kds_show_upcoming" boolean DEFAULT true NOT NULL,
    "kds_ready_visible_minutes" integer DEFAULT 10 NOT NULL,
    "delivery_origin_latitude" numeric(9,6),
    "delivery_origin_longitude" numeric(9,6),
    "card_payments_enabled" boolean DEFAULT false NOT NULL,
    "card_payment_minutes" integer DEFAULT 30 NOT NULL,
    CONSTRAINT "division_locations_allowed_pos_methods_check" CHECK (((("cardinality"("allowed_pos_methods") >= 1) AND ("cardinality"("allowed_pos_methods") <= 3)) AND ("array_position"("allowed_pos_methods", NULL::"public"."fulfillment_method") IS NULL))),
    CONSTRAINT "division_locations_card_payment_minutes_check" CHECK ((("card_payment_minutes" >= 10) AND ("card_payment_minutes" <= 120))),
    CONSTRAINT "division_locations_check" CHECK (("prep_minutes_min" <= "prep_minutes_max")),
    CONSTRAINT "division_locations_collection_deadline_minutes_check" CHECK ((("collection_deadline_minutes" >= 15) AND ("collection_deadline_minutes" <= 1440))),
    CONSTRAINT "division_locations_currency_check" CHECK (("currency" ~ '^[A-Z]{3}$'::"text")),
    CONSTRAINT "division_locations_customer_cancel_window_minutes_check" CHECK ((("customer_cancel_window_minutes" >= 0) AND ("customer_cancel_window_minutes" <= 120))),
    CONSTRAINT "division_locations_delivery_fee_cents_check" CHECK ((("delivery_fee_cents" >= 0) AND ("delivery_fee_cents" <= 100000))),
    CONSTRAINT "division_locations_delivery_minimum_cents_check" CHECK ((("delivery_minimum_cents" >= 0) AND ("delivery_minimum_cents" <= 10000000))),
    CONSTRAINT "division_locations_delivery_origin_latitude_check" CHECK ((("delivery_origin_latitude" >= ('-90'::integer)::numeric) AND ("delivery_origin_latitude" <= (90)::numeric))),
    CONSTRAINT "division_locations_delivery_origin_longitude_check" CHECK ((("delivery_origin_longitude" >= ('-180'::integer)::numeric) AND ("delivery_origin_longitude" <= (180)::numeric))),
    CONSTRAINT "division_locations_delivery_origin_pair" CHECK ((("delivery_origin_latitude" IS NULL) = ("delivery_origin_longitude" IS NULL))),
    CONSTRAINT "division_locations_free_delivery_threshold_cents_check" CHECK ((("free_delivery_threshold_cents" >= 0) AND ("free_delivery_threshold_cents" <= 10000000))),
    CONSTRAINT "division_locations_kds_alert_minutes_check" CHECK ((("kds_alert_minutes" >= 1) AND ("kds_alert_minutes" <= 120))),
    CONSTRAINT "division_locations_kds_late_after_warning" CHECK (("kds_late_minutes" > "kds_warning_minutes")),
    CONSTRAINT "division_locations_kds_late_minutes_check" CHECK ((("kds_late_minutes" >= 1) AND ("kds_late_minutes" <= 480))),
    CONSTRAINT "division_locations_kds_ready_visible_minutes_check" CHECK ((("kds_ready_visible_minutes" >= 1) AND ("kds_ready_visible_minutes" <= 120))),
    CONSTRAINT "division_locations_kds_scheduled_lead_minutes_check" CHECK ((("kds_scheduled_lead_minutes" >= 15) AND ("kds_scheduled_lead_minutes" <= 1440))),
    CONSTRAINT "division_locations_kds_warning_minutes_check" CHECK ((("kds_warning_minutes" >= 1) AND ("kds_warning_minutes" <= 240))),
    CONSTRAINT "division_locations_last_order_cutoff_minutes_check" CHECK ((("last_order_cutoff_minutes" >= 0) AND ("last_order_cutoff_minutes" <= 240))),
    CONSTRAINT "division_locations_prep_minutes_max_check" CHECK ((("prep_minutes_max" >= 0) AND ("prep_minutes_max" <= 1440))),
    CONSTRAINT "division_locations_prep_minutes_min_check" CHECK ((("prep_minutes_min" >= 0) AND ("prep_minutes_min" <= 1440)))
);


ALTER TABLE "public"."division_locations" OWNER TO "postgres";


COMMENT ON COLUMN "public"."division_locations"."delivery_fee_cents" IS 'Unused since 0041 (ADR-070): delivery fees come from delivery_fee_tiers by distance.';



COMMENT ON COLUMN "public"."division_locations"."collection_deadline_minutes" IS 'How long a ready pickup order waits before it is cancelled as not collected (ADR-052).';



COMMENT ON COLUMN "public"."division_locations"."kds_warning_minutes" IS 'Kitchen displays: a ticket turns amber this many minutes after it reached the kitchen (ADR-059).';



COMMENT ON COLUMN "public"."division_locations"."kds_late_minutes" IS 'Kitchen displays: a ticket turns red (late) this many minutes after it reached the kitchen (ADR-059).';



COMMENT ON COLUMN "public"."division_locations"."kds_scheduled_lead_minutes" IS 'Kitchen displays: scheduled orders appear under Scheduled later this many minutes before they start (ADR-059).';



COMMENT ON COLUMN "public"."division_locations"."kds_alert_minutes" IS 'Missed-order alert: email the Kitchen''s alert recipients when an order waits this many minutes without being accepted. Null: off (ADR-061).';



COMMENT ON COLUMN "public"."division_locations"."card_payments_enabled" IS 'Checkout offers Pay now (card, Apple Pay, Google Pay) when on and the server has Stripe keys (ADR-074).';



COMMENT ON COLUMN "public"."division_locations"."card_payment_minutes" IS 'Time to pay: an unpaid Pay now order is cancelled after this many minutes (ADR-074).';



CREATE OR REPLACE FUNCTION "private"."require_online_pauser"("p_division_location_id" "uuid") RETURNS "public"."division_locations"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations;
begin
  select * into v from public.division_locations where id = p_division_location_id for update;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('orders.pause_online'))::uuid[])
             or v.id = any ((select private.my_outlets('settings.edit'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: pausing online orders needs orders.pause_online at this outlet' using errcode = 'P0001';
  end if;
  return v;
end;
$$;


ALTER FUNCTION "private"."require_online_pauser"("p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_outlet_settings_editor"("p_division_location_id" "uuid") RETURNS "public"."division_locations"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.division_locations;
begin
  select * into v from public.division_locations where id = p_division_location_id for update;
  if v.id is null or private.my_staff_id() is null
     or not (v.id = any ((select private.my_outlets('settings.edit'))::uuid[])) then
    raise exception 'MAKOLA_FORBIDDEN: changing outlet settings needs settings.edit at this outlet' using errcode = 'P0001';
  end if;
  return v;
end;
$$;


ALTER FUNCTION "private"."require_outlet_settings_editor"("p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_pos_unlocked"() RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v private.staff_sessions := private.my_pos_session();
begin
  if v.session_id is not null and v.pos_active_at < now() - make_interval(mins => private.pos_idle_minutes()) then
    raise exception 'MAKOLA_POS_LOCKED: the register is locked; enter your password to continue'
      using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."require_pos_unlocked"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_price_permission"("p_division_id" "uuid", "p_location_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if p_location_id is null then
    if not private.has_division_permission('catalogue.price', p_division_id) then
      raise exception 'MAKOLA_FORBIDDEN: catalogue.price is required at every outlet of the division'
        using errcode = 'P0001';
    end if;
  elsif not exists (
    select 1 from public.division_locations dl
    where dl.division_id = p_division_id and dl.location_id = p_location_id
      and private.has_permission('catalogue.price', dl.id)
  ) then
    raise exception 'MAKOLA_FORBIDDEN: catalogue.price is required at this outlet' using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."require_price_permission"("p_division_id" "uuid", "p_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_promotions"("p_division_id" "uuid", "p_permission" "text") RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if p_division_id is null or not private.promotions_allowed(p_division_id, p_permission) then
    if p_permission = 'promotions.manage' and private.promotions_allowed(p_division_id, 'promotions.view') then
      raise exception 'MAKOLA_FORBIDDEN: changing promotions needs a manager with the authenticator code'
        using errcode = 'P0001';
    end if;
    raise exception 'MAKOLA_FORBIDDEN: you cannot see promotions here' using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."require_promotions"("p_division_id" "uuid", "p_permission" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_staff_admin"() RETURNS "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if private.my_staff_id() is null or not private.has_platform_permission('staff.manage') then
    raise exception 'MAKOLA_FORBIDDEN: only the admin manages staff, signed in with two-step verification'
      using errcode = 'P0001';
  end if;
  return private.my_staff_id();
end;
$$;


ALTER FUNCTION "private"."require_staff_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."require_tax_admin"() RETURNS "void"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if private.my_staff_id() is null or not private.has_platform_permission('platform.manage') then
    raise exception 'MAKOLA_FORBIDDEN: only the admin sees and changes sales tax, signed in with two-step verification'
      using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."require_tax_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."resolve_cart"("p" "jsonb", "p_ctx" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_channel text := p_ctx ->> 'channel';
  v_online boolean := (p_ctx ->> 'channel') = 'online';
  v_location_id uuid := (p_ctx ->> 'location_id')::uuid;
  v_customer_id uuid := (p_ctx ->> 'customer_id')::uuid;
  v_confirm boolean := coalesce(private.jbool(p, 'confirm_after_cutoff'), false);
  v_groups jsonb := private.jarray(p, 'groups', 10);
  v_lines jsonb := private.jarray(p, 'lines', 100);
  v_out_groups jsonb := '[]'::jsonb;
  v_out_lines jsonb := '[]'::jsonb;
  v_overrides jsonb := '[]'::jsonb;
  v_group jsonb;
  v_line jsonb;
  v_index integer := 0;
  v_division_id uuid;
  v_method text;
  v_scheduled timestamptz;
  v_address jsonb;
  v_address_id uuid;
  v_delivery_fee bigint;
  v_dl public.division_locations;
  v_short char(1);
  v_open boolean;
  v_offering public.division_offerings;
  v_ol public.offering_locations;
  v_variant public.product_variants;
  v_product public.products;
  v_price public.offering_prices;
  v_kos public.kitchen_offering_settings;
  v_tax_code text;
  v_rate integer;
  v_station uuid;
  v_qty numeric;
  v_options jsonb;
  v_option_id uuid;
  v_mods jsonb;
  v_mod record;
  v_mod_total bigint;
  v_group_index integer;
  v_group_dl uuid;
begin
  if jsonb_array_length(v_groups) = 0 or jsonb_array_length(v_lines) = 0 then
    raise exception 'MAKOLA_INVALID_INPUT: an order needs at least one group and one line' using errcode = 'P0001';
  end if;

  -- Groups: one per division, each at that division's outlet at the order's location.
  for v_group in select value from jsonb_array_elements(v_groups) loop
    v_index := v_index + 1;
    perform private.assert_keys(v_group, array['division_id', 'method', 'scheduled_for', 'delivery_address_id'],
                                'a group');
    v_division_id := private.juuid(v_group, 'division_id');
    v_method := private.jtext(v_group, 'method', 30);
    v_scheduled := private.jtimestamp(v_group, 'scheduled_for');
    v_address_id := private.juuid(v_group, 'delivery_address_id');

    if v_division_id is null then
      raise exception 'MAKOLA_INVALID_INPUT: every group needs a division_id' using errcode = 'P0001';
    end if;
    if v_out_groups @> jsonb_build_array(jsonb_build_object('division_id', v_division_id)) then
      raise exception 'MAKOLA_INVALID_INPUT: one group per division' using errcode = 'P0001';
    end if;
    if v_method is null or not v_method = any (enum_range(null::public.fulfillment_method)::text[]) then
      raise exception 'MAKOLA_INVALID_INPUT: unknown fulfillment method' using errcode = 'P0001';
    end if;

    select dl.* into v_dl
    from public.division_locations dl
    join public.divisions d on d.id = dl.division_id and d.is_active
    where dl.division_id = v_division_id and dl.location_id = v_location_id and dl.is_active
      and ((v_online and dl.online_ordering_enabled) or (not v_online and dl.pos_enabled));
    if v_dl.id is null then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: this division does not take % orders here', v_channel
        using errcode = 'P0001';
    end if;
    select short_label into v_short from public.divisions where id = v_division_id;

    if not v_online and not private.has_permission('pos.order.create', v_dl.id) then
      raise exception 'MAKOLA_FORBIDDEN: you cannot take orders for this outlet' using errcode = 'P0001';
    end if;

    -- Method
    if v_online then
      if not ((v_method = 'pickup' and v_dl.pickup_enabled) or (v_method = 'delivery' and v_dl.delivery_enabled)) then
        raise exception 'MAKOLA_INVALID_INPUT: % is not offered here', v_method using errcode = 'P0001';
      end if;
    elsif not v_method::public.fulfillment_method = any (v_dl.allowed_pos_methods)
          or (v_channel = 'phone' and v_method = 'counter_handover') then
      raise exception 'MAKOLA_INVALID_INPUT: % is not offered here', v_method using errcode = 'P0001';
    end if;

    -- Delivery address: one of the order's customer's own saved addresses.
    v_address := null;
    if v_method = 'delivery' then
      select jsonb_strip_nulls(jsonb_build_object(
               'line1', a.line1, 'line2', a.line2, 'city', a.city, 'region', a.region,
               'postal_code', a.postal_code, 'country', a.country, 'instructions', a.delivery_instructions))
      into v_address
      from public.customer_addresses a
      where a.id = v_address_id and a.customer_id = v_customer_id and a.archived_at is null;
      if v_address is null then
        raise exception 'MAKOLA_INVALID_INPUT: delivery needs one of the customer''s saved addresses'
          using errcode = 'P0001';
      end if;
      -- The fee by straight-line distance (ADR-070); outside the last tier, no delivery.
      select (private.delivery_quote(v_dl.id, a.latitude, a.longitude) ->> 'fee_cents')::bigint
      into v_delivery_fee
      from public.customer_addresses a where a.id = v_address_id;
    elsif v_address_id is not null then
      raise exception 'MAKOLA_INVALID_INPUT: only delivery groups take an address' using errcode = 'P0001';
    end if;

    -- Hours, pause and cutoff
    if v_scheduled is not null then
      if v_method = 'counter_handover' then
        raise exception 'MAKOLA_INVALID_INPUT: a counter handover cannot be scheduled' using errcode = 'P0001';
      end if;
      if v_scheduled < now() or v_scheduled > now() + interval '14 days' then
        raise exception 'MAKOLA_INVALID_INPUT: scheduled_for must be within the next 14 days' using errcode = 'P0001';
      end if;
      if not private.outlet_is_open(v_dl.id, v_scheduled) then
        raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is closed at the scheduled time' using errcode = 'P0001';
      end if;
    end if;
    if v_online and v_dl.ordering_paused_until > now() then
      raise exception 'MAKOLA_OUTLET_CLOSED: ordering is paused' using errcode = 'P0001';
    end if;
    if v_scheduled is null then
      v_open := private.outlet_is_open(v_dl.id, now())
                and private.outlet_is_open(v_dl.id, now() + make_interval(mins => v_dl.last_order_cutoff_minutes));
      if not v_open then
        if v_online then
          raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is not taking orders now' using errcode = 'P0001';
        elsif v_confirm and (private.has_permission('pos.order.override_cutoff', v_dl.id)
                             or coalesce(p_ctx -> 'approved_overrides', '[]'::jsonb)
                                @> jsonb_build_array(jsonb_build_object('division_location_id', v_dl.id))) then
          v_overrides := v_overrides || to_jsonb(v_dl.id);
        else
          raise exception 'MAKOLA_OUTLET_CLOSED: the outlet is past its cutoff; a manager can approve an override'
            using errcode = 'P0001';
        end if;
      end if;
    end if;

    v_out_groups := v_out_groups || jsonb_build_array(jsonb_build_object(
      'index', v_index,
      'division_id', v_division_id,
      'division_location_id', v_dl.id,
      'short_label', v_short,
      'method', v_method,
      'scheduled_for', v_scheduled,
      'delivery_address', v_address,
      'prep_minutes_max', v_dl.prep_minutes_max,
      'auto_accept', case when v_online then v_dl.auto_accept_online else v_dl.auto_accept_pos end,
      'allow_guest_checkout', v_dl.allow_guest_checkout,
      'delivery_fee_cents', case when v_method = 'delivery' then v_delivery_fee else v_dl.delivery_fee_cents end,
      'delivery_fee_taxable', v_dl.delivery_fee_taxable,
      'delivery_minimum_cents', v_dl.delivery_minimum_cents,
      'free_delivery_threshold_cents', v_dl.free_delivery_threshold_cents
    ));
  end loop;

  -- Lines
  v_index := 0;
  for v_line in select value from jsonb_array_elements(v_lines) loop
    v_index := v_index + 1;
    perform private.assert_keys(v_line,
      array['division_id', 'offering_id', 'variant_id', 'quantity', 'modifier_option_ids', 'notes'], 'a line');
    v_division_id := private.juuid(v_line, 'division_id');

    select (g ->> 'index')::integer, (g ->> 'division_location_id')::uuid into v_group_index, v_group_dl
    from jsonb_array_elements(v_out_groups) g where (g ->> 'division_id')::uuid = v_division_id;
    if v_group_index is null then
      raise exception 'MAKOLA_INVALID_INPUT: line % has no group for its division', v_index using errcode = 'P0001';
    end if;

    select * into v_offering from public.division_offerings
    where id = private.juuid(v_line, 'offering_id') and division_id = v_division_id;
    select * into v_variant from public.product_variants
    where id = private.juuid(v_line, 'variant_id') and product_id = v_offering.product_id and archived_at is null;
    select * into v_product from public.products where id = v_offering.product_id and archived_at is null;
    select * into v_ol from public.offering_locations
    where offering_id = v_offering.id and division_location_id = v_group_dl and is_listed;

    if v_offering.id is null or v_variant.id is null or v_product.id is null or v_ol.offering_id is null
       or v_offering.status <> 'active'
       or (v_online and not v_offering.available_online) or (not v_online and not v_offering.available_pos) then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: line % is not sold here', v_index using errcode = 'P0001';
    end if;
    if not private.offering_available(v_offering.id, v_group_dl, v_variant.id) then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: line % is unavailable', v_index using errcode = 'P0001';
    end if;

    v_price := private.current_price(v_offering.id, v_variant.id, v_location_id);
    if v_price.id is null then
      raise exception 'MAKOLA_PRICE_MISSING: line % has no current price', v_index using errcode = 'P0001';
    end if;

    v_qty := private.jquantity(v_line, 'quantity');
    perform private.check_quantity(v_variant.id, v_qty);
    if v_variant.unit_of_measure = 'each' and v_qty > 99 then
      raise exception 'MAKOLA_INVALID_INPUT: line % allows at most 99', v_index using errcode = 'P0001';
    end if;
    if v_variant.sold_by <> 'unit' and v_online then
      raise exception 'MAKOLA_ITEM_UNAVAILABLE: weighed items are sold at the counter only' using errcode = 'P0001';
    end if;

    -- Modifiers: options of groups attached to the offering, available, within min/max.
    v_options := coalesce(v_line -> 'modifier_option_ids', '[]');
    if jsonb_typeof(v_options) <> 'array' or jsonb_array_length(v_options) > 20 then
      raise exception 'MAKOLA_INVALID_INPUT: modifier_option_ids must be a list' using errcode = 'P0001';
    end if;
    v_mods := '[]'::jsonb;
    v_mod_total := 0;
    for v_n in 0 .. jsonb_array_length(v_options) - 1 loop
      v_option_id := private.juuid(jsonb_build_object('id', v_options -> v_n), 'id');
      if v_mods @> jsonb_build_array(jsonb_build_object('option_id', v_option_id)) then
        raise exception 'MAKOLA_INVALID_INPUT: a modifier option is repeated' using errcode = 'P0001';
      end if;
      select mo.id, mo.name, mo.kitchen_name, mo.price_delta_cents, mo.is_available, mg.id as group_id,
             mg.name as group_name
      into v_mod
      from public.modifier_options mo
      join public.modifier_groups mg on mg.id = mo.group_id and mg.archived_at is null
      join public.offering_modifier_groups omg on omg.group_id = mg.id and omg.offering_id = v_offering.id
      where mo.id = v_option_id and mo.archived_at is null;
      if v_mod.id is null then
        raise exception 'MAKOLA_INVALID_INPUT: line % has a modifier that is not offered', v_index
          using errcode = 'P0001';
      end if;
      if not v_mod.is_available then
        raise exception 'MAKOLA_ITEM_UNAVAILABLE: line % has an unavailable modifier', v_index using errcode = 'P0001';
      end if;
      v_mod_total := v_mod_total + v_mod.price_delta_cents;
      v_mods := v_mods || jsonb_build_array(jsonb_build_object(
        'option_id', v_mod.id, 'group_id', v_mod.group_id, 'group_name', v_mod.group_name,
        'option_name', v_mod.name, 'kitchen_name', v_mod.kitchen_name, 'price_delta_cents', v_mod.price_delta_cents));
    end loop;
    if exists (
      select 1
      from public.offering_modifier_groups omg
      join public.modifier_groups mg on mg.id = omg.group_id and mg.archived_at is null
      left join lateral (
        select count(*) n from jsonb_array_elements(v_mods) m where (m ->> 'group_id')::uuid = mg.id
      ) c on true
      where omg.offering_id = v_offering.id
        and c.n not between coalesce(omg.min_override, mg.min_select) and coalesce(omg.max_override, mg.max_select)
    ) then
      raise exception 'MAKOLA_INVALID_INPUT: line % has the wrong number of modifier choices', v_index
        using errcode = 'P0001';
    end if;
    if v_price.price_cents + v_mod_total < 0 then
      raise exception 'MAKOLA_INVALID_INPUT: line % would cost less than nothing', v_index using errcode = 'P0001';
    end if;

    -- Tax, preparation and station
    select tc.code, tr.rate_bps into v_tax_code, v_rate
    from public.tax_categories tc
    left join public.tax_rates tr
      on tr.tax_category_id = tc.id and tr.location_id = v_location_id and tr.effective @> now()
    where tc.id = v_offering.tax_category_id;
    if v_rate is null then
      raise exception 'MAKOLA_PRICE_MISSING: no tax rate for % here', v_tax_code using errcode = 'P0001';
    end if;

    select * into v_kos from public.kitchen_offering_settings where offering_id = v_offering.id;
    v_station := null;
    if v_kos.offering_id is not null then
      select ps.id into v_station from public.prep_stations ps
      where ps.division_location_id = v_group_dl and ps.is_active
        and (ps.code = v_kos.prep_station_code or ps.is_default)
      order by (ps.code = v_kos.prep_station_code) desc limit 1;
    end if;

    v_out_lines := v_out_lines || jsonb_build_array(jsonb_build_object(
      'index', v_index,
      'group_index', v_group_index,
      'division_id', v_division_id,
      'division_location_id', v_group_dl,
      'product_id', v_product.id,
      'variant_id', v_variant.id,
      'offering_id', v_offering.id,
      'offering_price_id', v_price.id,
      'product_name', coalesce(v_offering.display_name, v_product.name),
      'variant_name', v_variant.name,
      'kitchen_name', v_kos.kitchen_name,
      'sold_by', v_variant.sold_by,
      'unit_of_measure', v_variant.unit_of_measure,
      'quantity', v_qty,
      'unit_price_cents', v_price.price_cents,
      'compare_at_cents', v_price.compare_at_cents,
      'modifiers_unit_cents', v_mod_total,
      'tax_category_code', v_tax_code,
      'tax_rate_bps', v_rate,
      'requires_preparation', coalesce(v_kos.requires_preparation, false),
      'prep_station_id', v_station,
      'inventory_mode', v_offering.inventory_mode,
      'inventory_location_id', v_ol.inventory_location_id,
      'notes', private.jtext(v_line, 'notes', 240),
      'modifiers', v_mods
    ));
  end loop;

  if exists (
    select 1 from jsonb_array_elements(v_out_groups) g
    where not v_out_lines @> jsonb_build_array(jsonb_build_object('group_index', (g ->> 'index')::integer))
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: every group needs at least one line' using errcode = 'P0001';
  end if;

  return jsonb_build_object('groups', v_out_groups, 'lines', v_out_lines, 'cutoff_overrides', v_overrides);
end;
$$;


ALTER FUNCTION "private"."resolve_cart"("p" "jsonb", "p_ctx" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."restore_availability"() RETURNS integer
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with restored as (
    update public.outlet_availability
    set is_available = true, unavailable_until = null
    where not is_available and unavailable_until <= now()
    returning 1
  )
  select count(*)::integer from restored;
$$;


ALTER FUNCTION "private"."restore_availability"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."return_reward_points"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_redeem public.reward_ledger;
begin
  if private.sync_applying() then
    return null;
  end if;
  select l.* into v_redeem from public.reward_ledger l
  where l.order_id = new.order_id and l.kind = 'redeem' and l.division_id = new.division_id;
  if v_redeem.id is null or exists (
    select 1 from public.fulfillment_groups g
    where g.order_id = new.order_id and g.division_id = new.division_id and g.status <> 'cancelled') then
    return null;
  end if;
  insert into public.reward_ledger (customer_id, division_id, kind, points, order_id)
  values (v_redeem.customer_id, v_redeem.division_id, 'return', -v_redeem.points, new.order_id)
  on conflict (order_id) where kind = 'return' do nothing;
  return null;
end;
$$;


ALTER FUNCTION "private"."return_reward_points"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."reverse_reward_points"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_total bigint;
  v_row record;
  v_take bigint;
begin
  if private.sync_applying() or new.kind::text = 'order_change' then
    return null;
  end if;
  select o.total_cents into v_total from public.orders o where o.id = new.order_id;
  if coalesce(v_total, 0) <= 0 then
    return null;
  end if;
  for v_row in
    select l.customer_id, l.division_id, sum(l.points) filter (where l.kind = 'earn') as earned,
           coalesce(-sum(l.points) filter (where l.kind = 'reverse'), 0) as reversed
    from public.reward_ledger l
    where l.order_id = new.order_id and l.kind in ('earn', 'reverse')
    group by l.customer_id, l.division_id
  loop
    v_take := least(round(coalesce(v_row.earned, 0)::numeric * least(new.amount_cents, v_total) / v_total)::bigint,
                    coalesce(v_row.earned, 0) - v_row.reversed,
                    private.reward_balance(v_row.customer_id, v_row.division_id));
    if v_take > 0 then
      insert into public.reward_ledger (customer_id, division_id, kind, points, order_id, refund_id)
      values (v_row.customer_id, v_row.division_id, 'reverse', -v_take, new.order_id, new.id)
      on conflict (refund_id, division_id) where kind = 'reverse' do nothing;
    end if;
  end loop;
  return null;
end;
$$;


ALTER FUNCTION "private"."reverse_reward_points"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."reward_account"("p_customer_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select a.id
  from public.customers c
  join public.customers a on a.id = coalesce(c.merged_into_id, c.id)
  where c.id = p_customer_id and a.auth_user_id is not null and a.merged_into_id is null;
$$;


ALTER FUNCTION "private"."reward_account"("p_customer_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."reward_balance"("p_customer_id" "uuid", "p_division_id" "uuid") RETURNS bigint
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(sum(points), 0)::bigint from public.reward_ledger
  where customer_id = p_customer_id and division_id = p_division_id;
$$;


ALTER FUNCTION "private"."reward_balance"("p_customer_id" "uuid", "p_division_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."reward_expires_at"("p_customer_id" "uuid", "p_division_id" "uuid") RETURNS timestamp with time zone
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(max(created_at) filter (where kind in ('earn', 'redeem')), max(created_at)) + interval '12 months'
  from public.reward_ledger
  where customer_id = p_customer_id and division_id = p_division_id;
$$;


ALTER FUNCTION "private"."reward_expires_at"("p_customer_id" "uuid", "p_division_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."route_print_jobs"("p_trigger" "text", "p_order_id" "uuid", "p_group_id" "uuid" DEFAULT NULL::"uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if p_order_id is null or (p_group_id is not null and not exists (
    select 1 from public.fulfillment_groups g where g.id = p_group_id and g.order_id = p_order_id)) then
    raise exception 'MAKOLA_INVALID_INPUT: print routing needs an order and one of its groups' using errcode = 'P0001';
  end if;
  if p_trigger not in ('on_submit', 'on_release', 'on_accept', 'on_ready', 'on_payment', 'on_cancel') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown print trigger %', p_trigger using errcode = 'P0001';
  end if;
  return 0;
end;
$$;


ALTER FUNCTION "private"."route_print_jobs"("p_trigger" "text", "p_order_id" "uuid", "p_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."sales_report_for"("p_outlet_ids" "uuid"[], "p_from" "date", "p_to" "date") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO ''
    AS $$
declare
  v_outlet record;
  v_from timestamptz;
  v_to timestamptz;
  v_summary jsonb;
  v_days jsonb;
  v_items jsonb;
  v_channels jsonb;
  v_payments jsonb;
  v_refunds jsonb;
  v_cashiers jsonb;
  v_prep jsonb;
  v_cancellations jsonb;
begin
  -- Every outlet asked for, not some of them: a null or an unknown one is refused too.
  if coalesce(cardinality(p_outlet_ids), 0) = 0 or private.my_staff_id() is null
     or not coalesce(p_outlet_ids <@ (select private.my_outlets('reports.view'))::uuid[], false) then
    raise exception 'MAKOLA_FORBIDDEN: reports need reports.view at this outlet' using errcode = 'P0001';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'MAKOLA_INVALID_INPUT: choose a start day on or before the end day' using errcode = 'P0001';
  end if;
  if p_to - p_from > 366 then
    raise exception 'MAKOLA_INVALID_INPUT: a report covers at most 367 days' using errcode = 'P0001';
  end if;

  select case when count(*) = 1 then min(dl.id::text) end as id,
         min(dl.currency) as currency, min(l.timezone) as timezone,
         count(distinct dl.currency) = 1 and count(distinct l.timezone) = 1 as alike,
         string_agg(distinct l.name, ' and ') as location_name,
         string_agg(distinct d.name, ' and ') as division_name
  into v_outlet
  from public.division_locations dl
  join public.locations l on l.id = dl.location_id
  join public.divisions d on d.id = dl.division_id
  where dl.id = any (p_outlet_ids);
  -- Money in two currencies cannot be added, and a local day needs one time zone.
  if not v_outlet.alike then
    raise exception 'MAKOLA_INVALID_INPUT: these outlets differ in currency or time zone' using errcode = 'P0001';
  end if;

  -- Local days: from the start of p_from to the start of the day after p_to, in the outlets' zone.
  v_from := p_from::timestamp at time zone v_outlet.timezone;
  v_to := (p_to + 1)::timestamp at time zone v_outlet.timezone;

  -- Summary. An order with a part at two of the outlets is one order.
  select jsonb_build_object(
           'orders', count(distinct g.order_id),
           'gross_cents', coalesce(sum(g.subtotal_cents), 0),
           'discount_cents', coalesce(sum(g.discount_cents), 0),
           'net_cents', coalesce(sum(g.subtotal_cents - g.discount_cents), 0),
           'tax_cents', coalesce(sum(g.tax_cents), 0),
           'fee_cents', coalesce(sum(g.fee_cents), 0),
           'tip_cents', coalesce(sum(g.tip_cents), 0),
           'total_cents', coalesce(sum(g.total_cents), 0),
           'avg_order_cents', case when count(*) = 0 then 0
                                   else round(sum(g.subtotal_cents - g.discount_cents)::numeric / count(distinct g.order_id))::bigint end,
           'prep_avg_seconds', round(avg(extract(epoch from g.ready_at - g.accepted_at))
                                       filter (where g.accepted_at is not null and g.ready_at >= g.accepted_at))::bigint)
  into v_summary
  from private.groups_net g
  where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
    and g.completed_at >= v_from and g.completed_at < v_to;

  -- By day, every day in the range, zeros included.
  select coalesce(jsonb_agg(jsonb_build_object(
           'date', d.day,
           'orders', coalesce(s.orders, 0),
           'net_cents', coalesce(s.net, 0),
           'tax_cents', coalesce(s.tax, 0),
           'total_cents', coalesce(s.total, 0),
           'prep_avg_seconds', s.prep) order by d.day), '[]'::jsonb)
  into v_days
  from generate_series(p_from, p_to, interval '1 day') d0(ts)
  cross join lateral (select d0.ts::date as day) d
  left join (
    select (g.completed_at at time zone v_outlet.timezone)::date as day,
           count(distinct g.order_id) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net,
           sum(g.tax_cents) as tax,
           sum(g.total_cents) as total,
           round(avg(extract(epoch from g.ready_at - g.accepted_at))
                   filter (where g.accepted_at is not null and g.ready_at >= g.accepted_at))::bigint as prep
    from private.groups_net g
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by 1
  ) s on s.day = d.day;

  -- By item: one row per division, product and variant, named by its latest sale.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.name, x.variant_name, x.division), '[]'::jsonb)
  into v_items
  from (
    select d.code as division, i.product_id, i.variant_id,
           (array_agg(i.product_name order by i.created_at desc, i.id))[1] as name,
           (array_agg(i.variant_name order by i.created_at desc, i.id))[1] as variant_name,
           sum(i.quantity) as quantity,
           sum(i.line_subtotal_cents) as gross_cents,
           sum(i.line_discount_cents + i.order_discount_alloc_cents) as discount_cents,
           sum(i.line_subtotal_cents - i.line_discount_cents - i.order_discount_alloc_cents) as net_cents,
           sum(i.tax_cents) as tax_cents
    from private.groups_net g
    join private.items_net i on i.fulfillment_group_id = g.id
    join public.divisions d on d.id = g.division_id
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by d.code, i.product_id, i.variant_id
  ) x;

  -- By channel.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.channel), '[]'::jsonb)
  into v_channels
  from (
    select o.channel::text as channel, count(distinct g.order_id) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net_cents,
           sum(g.total_cents) as total_cents
    from private.groups_net g
    join public.orders o on o.id = g.order_id
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
    group by o.channel
  ) x;

  -- Payments: how the completed sales were paid. Each group gets its share of what was paid on its
  -- order (by group total), and that share is split across the order's payments by amount.
  -- Whatever no payment covers is 'unpaid'.
  with grp as (
    select g.id, g.order_id, g.total_cents
    from private.groups_net g
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
  ),
  pays as (
    select grp.id as group_id, grp.order_id, grp.total_cents,
           pay.methods, pay.amounts, coalesce(pay.paid, 0)::bigint as paid,
           sib.ids, sib.totals, o.total_cents as order_total
    from grp
    join public.orders o on o.id = grp.order_id
    cross join lateral (
      select array_agg(p.method::text order by p.created_at, p.id) as methods,
             array_agg(p.amount_cents order by p.created_at, p.id) as amounts,
             sum(p.amount_cents) as paid
      from public.payments p
      where p.order_id = grp.order_id and p.method <> 'pay_at_pickup'
        and p.status in ('succeeded', 'refunded', 'partially_refunded')
    ) pay
    cross join lateral (
      select array_agg(s.id order by s.id) as ids, array_agg(s.total_cents order by s.id) as totals
      from private.groups_net s where s.order_id = grp.order_id
    ) sib
  ),
  shares as (
    select p.group_id, p.order_id, p.total_cents, p.methods, p.amounts,
           least(p.total_cents,
                 (private.split_cents(least(p.paid, p.order_total), p.totals))[array_position(p.ids, p.group_id)])
             as group_paid
    from pays p
  ),
  lines as (
    select s.order_id, m.method, m.cents
    from shares s
    cross join lateral (
      select u.method, u.cents
      from unnest(s.methods, private.split_cents(s.group_paid, coalesce(s.amounts, '{}'::bigint[])))
             as u(method, cents)
    ) m
    union all
    select s.order_id, 'unpaid', s.total_cents - s.group_paid from shares s
  )
  select coalesce(jsonb_agg(jsonb_build_object('method', x.method, 'orders', x.orders, 'amount_cents', x.cents)
                            order by x.method = 'unpaid', x.cents desc, x.method), '[]'::jsonb)
  into v_payments
  from (
    select l.method, count(distinct l.order_id) as orders, sum(l.cents) as cents
    from lines l where l.cents > 0
    group by l.method
  ) x;

  -- Refunds settled in the range, on orders with a group at one of the outlets; each refund is split
  -- across the order's groups by group total and the outlets keep their shares. A refund that falls
  -- on a completed and on a cancelled part is two rows, so both totals stay exact.
  with r as (
    select f.id, f.amount_cents, f.reason, f.kind::text as kind, f.settled_at, o.order_ref, o.display_number,
           f.order_item_removal_id is not null as taken_out,
           sib.ids, sib.totals, sib.outlet_ids, sib.statuses, sib.divisions
    from public.refunds f
    join public.orders o on o.id = f.order_id
    cross join lateral (
      select array_agg(s.id order by s.id) as ids, array_agg(s.total_cents order by s.id) as totals,
             array_agg(s.division_location_id order by s.id) as outlet_ids,
             array_agg(s.status::text order by s.id) as statuses,
             array_agg(d.code order by s.id) as divisions
      from public.fulfillment_groups s
      join public.divisions d on d.id = s.division_id
      where s.order_id = f.order_id and (f.fulfillment_group_id is null or s.id = f.fulfillment_group_id)
    ) sib
    where f.status = 'succeeded' and f.settled_at >= v_from and f.settled_at < v_to
      and p_outlet_ids && sib.outlet_ids
  ),
  mine as (
    select r.id, r.reason, r.kind, r.settled_at, r.order_ref, r.display_number, r.taken_out,
           sum(part.cents)::bigint as cents,
           part.status = 'completed' as on_completed,
           array_agg(distinct part.division) as divisions
    from r
    cross join lateral (
      select u.cents, u.outlet_id, u.status, u.division
      from unnest(private.split_cents(r.amount_cents, r.totals), r.outlet_ids, r.statuses, r.divisions)
             as u(cents, outlet_id, status, division)
    ) part
    where part.outlet_id = any (p_outlet_ids)
    group by r.id, r.reason, r.kind, r.settled_at, r.order_ref, r.display_number, r.taken_out,
             part.status = 'completed'
  )
  select jsonb_build_object(
           -- Items taken out are already left out of the sales above (ADR-090).
           'completed_cents', coalesce(sum(m.cents) filter (where m.on_completed and not m.taken_out), 0),
           'other_cents', coalesce(sum(m.cents) filter (where not m.on_completed and not m.taken_out), 0),
           'taken_out_cents', coalesce(sum(m.cents) filter (where m.taken_out), 0),
           'count', count(distinct m.id),
           'list', coalesce((select jsonb_agg(jsonb_build_object(
                                'refund_id', l.id, 'order_ref', l.order_ref, 'display_number', l.display_number,
                                'settled_at', l.settled_at, 'kind', l.kind, 'reason', l.reason,
                                'amount_cents', l.cents, 'on_completed_sale', l.on_completed,
                                'taken_out', l.taken_out, 'divisions', l.divisions)
                              order by l.settled_at desc, l.id, l.on_completed desc)
                             from (select * from mine order by settled_at desc, id, on_completed desc limit 200) l), '[]'::jsonb),
           'truncated', count(*) > 200)
  into v_refunds
  from mine m;

  -- Cashiers: till sales by the staff member who rang them up.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.net_cents desc, x.name), '[]'::jsonb)
  into v_cashiers
  from (
    select o.assisted_by_staff_id as staff_id,
           coalesce(sm.display_name, 'Unknown') as name,
           count(distinct g.order_id) as orders,
           sum(g.subtotal_cents - g.discount_cents) as net_cents,
           sum(g.total_cents) as total_cents,
           round(sum(g.subtotal_cents - g.discount_cents)::numeric / count(distinct g.order_id))::bigint as avg_order_cents
    from private.groups_net g
    join public.orders o on o.id = g.order_id
    left join public.staff_members sm on sm.id = o.assisted_by_staff_id
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
      and o.channel = 'pos'
    group by o.assisted_by_staff_id, sm.display_name
  ) x;

  -- Prep time: accepted to ready, for completed groups that have both. Each part is timed by itself.
  select jsonb_build_object(
           'count', count(*),
           'avg_seconds', round(avg(x.s))::bigint,
           'median_seconds', round(percentile_cont(0.5) within group (order by x.s))::bigint,
           'p90_seconds', round(percentile_cont(0.9) within group (order by x.s))::bigint,
           'max_seconds', round(max(x.s))::bigint)
  into v_prep
  from (
    select extract(epoch from g.ready_at - g.accepted_at) as s
    from private.groups_net g
    where g.division_location_id = any (p_outlet_ids) and g.status = 'completed'
      and g.completed_at >= v_from and g.completed_at < v_to
      and g.accepted_at is not null and g.ready_at >= g.accepted_at
  ) x;

  -- Cancellations: groups cancelled in the range, who cancelled them and why.
  with c as (
    select g.id, g.order_id, d.code as division, g.total_cents, g.cancelled_at, coalesce(nullif(btrim(g.cancel_reason), ''), 'No reason given') as reason,
           o.order_ref, o.display_number, o.channel::text as channel,
           coalesce(e.actor_kind::text, 'system') as who,
           case e.actor_kind when 'staff' then sm.display_name when 'device' then dv.name end as who_name
    from private.groups_net g
    join public.orders o on o.id = g.order_id
    join public.divisions d on d.id = g.division_id
    left join lateral (
      select ev.actor_kind, ev.actor_id, ev.device_id
      from public.order_events ev
      where ev.fulfillment_group_id = g.id and ev.to_status = 'cancelled'
      order by ev.created_at desc, ev.id
      limit 1
    ) e on true
    left join public.staff_members sm on e.actor_kind = 'staff' and sm.id = e.actor_id
    left join public.devices dv on e.actor_kind = 'device' and dv.id = e.device_id
    where g.division_location_id = any (p_outlet_ids) and g.status = 'cancelled'
      and g.cancelled_at >= v_from and g.cancelled_at < v_to
  )
  select jsonb_build_object(
           'count', (select count(distinct order_id) from c),
           'total_cents', (select coalesce(sum(total_cents), 0) from c),
           'by_who', (select coalesce(jsonb_agg(jsonb_build_object('who', w.who, 'count', w.n, 'total_cents', w.t)
                                                order by w.n desc, w.who), '[]'::jsonb)
                      from (select who, count(distinct order_id) n, sum(total_cents) t from c group by who) w),
           'by_reason', (select coalesce(jsonb_agg(jsonb_build_object('reason', w.reason, 'count', w.n, 'total_cents', w.t)
                                                   order by w.n desc, w.reason), '[]'::jsonb)
                         from (select reason, count(distinct order_id) n, sum(total_cents) t from c group by reason) w),
           'list', (select coalesce(jsonb_agg(jsonb_build_object(
                                      'group_id', l.id, 'order_ref', l.order_ref, 'display_number', l.display_number,
                                      'channel', l.channel, 'cancelled_at', l.cancelled_at, 'who', l.who,
                                      'who_name', l.who_name, 'reason', l.reason, 'total_cents', l.total_cents,
                                      'division', l.division)
                                    order by l.cancelled_at desc, l.id), '[]'::jsonb)
                    from (select * from c order by cancelled_at desc, id limit 200) l),
           'truncated', (select count(*) > 200 from c))
  into v_cancellations;

  return jsonb_build_object(
    'outlet', jsonb_build_object('id', v_outlet.id, 'division', v_outlet.division_name,
                                 'location', v_outlet.location_name, 'currency', v_outlet.currency,
                                 'timezone', v_outlet.timezone),
    'from', p_from,
    'to', p_to,
    'generated_at', now(),
    'summary', v_summary || jsonb_build_object(
                 'refund_cents', (v_refunds ->> 'completed_cents')::bigint,
                 'total_after_refunds_cents', (v_summary ->> 'total_cents')::bigint
                                              - (v_refunds ->> 'completed_cents')::bigint,
                 'cancelled_count', (v_cancellations ->> 'count')::bigint),
    'days', v_days,
    'items', v_items,
    'channels', v_channels,
    'payments', v_payments,
    'refunds', v_refunds,
    'cashiers', v_cashiers,
    'prep', v_prep,
    'cancellations', v_cancellations);
end;
$$;


ALTER FUNCTION "private"."sales_report_for"("p_outlet_ids" "uuid"[], "p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."save_variants"("p_product_id" "uuid", "p_variants" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v jsonb;
  v_id uuid;
  v_defaults integer := 0;
begin
  for v in select * from jsonb_array_elements(p_variants) loop
    if jsonb_typeof(v) <> 'object' then
      raise exception 'MAKOLA_INVALID_INPUT: each variant must be an object' using errcode = 'P0001';
    end if;
    if coalesce(private.jbool(v, 'is_default'), false) then
      v_defaults := v_defaults + 1;
    end if;
  end loop;
  if v_defaults > 1 then
    raise exception 'MAKOLA_INVALID_INPUT: only one variant can be the default' using errcode = 'P0001';
  end if;
  if v_defaults = 1 then
    update public.product_variants set is_default = false where product_id = p_product_id and is_default;
  end if;

  for v in select * from jsonb_array_elements(p_variants) loop
    v_id := private.juuid(v, 'id');
    if v_id is null then
      insert into public.product_variants
        (product_id, name, sku, barcode, sold_by, unit_of_measure, quantity_step, is_default, sort_order)
      values (
        p_product_id,
        coalesce(private.jtext(v, 'name', 80), 'Regular'),
        private.jtext(v, 'sku', 64),
        private.jtext(v, 'barcode', 14),
        coalesce(private.jtext(v, 'sold_by', 10)::public.sold_by, 'unit'),
        coalesce(private.jtext(v, 'unit_of_measure', 4)::public.uom, 'each'),
        coalesce(private.jnum(v, 'quantity_step'), 1),
        coalesce(private.jbool(v, 'is_default'), false),
        coalesce(private.jint(v, 'sort_order'), 0)::integer
      );
    else
      update public.product_variants pv set
        name = case when v ? 'name' then coalesce(private.jtext(v, 'name', 80), pv.name) else pv.name end,
        sku = case when v ? 'sku' then private.jtext(v, 'sku', 64) else pv.sku end,
        barcode = case when v ? 'barcode' then private.jtext(v, 'barcode', 14) else pv.barcode end,
        sold_by = case when v ? 'sold_by' then private.jtext(v, 'sold_by', 10)::public.sold_by else pv.sold_by end,
        unit_of_measure = case when v ? 'unit_of_measure'
                               then private.jtext(v, 'unit_of_measure', 4)::public.uom else pv.unit_of_measure end,
        quantity_step = case when v ? 'quantity_step' then private.jnum(v, 'quantity_step') else pv.quantity_step end,
        is_default = case when v ? 'is_default' then private.jbool(v, 'is_default') else pv.is_default end,
        sort_order = case when v ? 'sort_order' then private.jint(v, 'sort_order')::integer else pv.sort_order end,
        archived_at = case when v ? 'archived'
                           then case when private.jbool(v, 'archived') then coalesce(pv.archived_at, now()) end
                           else pv.archived_at end
      where pv.id = v_id and pv.product_id = p_product_id;
      if not found then
        raise exception 'MAKOLA_INVALID_INPUT: variant % does not belong to this product', v_id using errcode = 'P0001';
      end if;
    end if;
  end loop;
exception
  when invalid_text_representation then
    raise exception 'MAKOLA_INVALID_INPUT: unknown sold_by or unit_of_measure' using errcode = 'P0001';
end;
$$;


ALTER FUNCTION "private"."save_variants"("p_product_id" "uuid", "p_variants" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."savings_summary"("p_cart" "jsonb", "p_priced" "jsonb") RETURNS "jsonb"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select jsonb_build_object(
    'offers_cents', (select coalesce(sum((l ->> 'line_discount_cents')::bigint), 0)
                     from jsonb_array_elements(p_priced -> 'lines') l),
    'code', case when p_cart #>> '{saving,kind}' = 'code' then jsonb_build_object(
              'code', p_cart #>> '{saving,code}', 'status', p_cart #>> '{saving,status}',
              'amount_cents', (p_cart #>> '{saving,amount_cents}')::bigint,
              'code_cents', (p_cart #>> '{saving,code_cents}')::bigint) end,
    'reward', case when p_cart #>> '{saving,kind}' = 'reward' then jsonb_build_object(
              'points', (p_cart #>> '{saving,points}')::integer,
              'amount_cents', (p_cart #>> '{saving,amount_cents}')::bigint) end);
$$;


ALTER FUNCTION "private"."savings_summary"("p_cart" "jsonb", "p_priced" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."set_inventory_location_site"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  select dl.location_id into new.location_id
  from public.division_locations dl where dl.id = new.division_location_id;
  return new;
end;
$$;


ALTER FUNCTION "private"."set_inventory_location_site"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."set_price"("p_offering_id" "uuid", "p_variant_id" "uuid", "p_location_id" "uuid", "p_price_cents" bigint, "p_compare_at_cents" bigint DEFAULT NULL::bigint, "p_from" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_from timestamptz := coalesce(p_from, now());
  v_current public.offering_prices;
  v_next timestamptz;
  v_id uuid;
begin
  if v_from < now() then
    raise exception 'MAKOLA_INVALID_INPUT: prices cannot be backdated' using errcode = 'P0001';
  end if;
  if p_price_cents is null or p_price_cents < 0 then
    raise exception 'MAKOLA_INVALID_INPUT: price_cents must be zero or more' using errcode = 'P0001';
  end if;

  select * into v_current
  from public.offering_prices x
  where x.offering_id = p_offering_id and x.variant_id = p_variant_id
    and x.location_id is not distinct from p_location_id
    and x.effective @> v_from
  for update;

  if found then
    if lower(v_current.effective) = v_from then
      raise exception 'MAKOLA_INVALID_INPUT: a price already starts at that moment' using errcode = 'P0001';
    end if;
    update public.offering_prices
    set effective = tstzrange(lower(v_current.effective), v_from)
    where id = v_current.id;
  end if;

  select min(lower(x.effective)) into v_next
  from public.offering_prices x
  where x.offering_id = p_offering_id and x.variant_id = p_variant_id
    and x.location_id is not distinct from p_location_id
    and lower(x.effective) > v_from;

  insert into public.offering_prices
    (offering_id, variant_id, location_id, price_cents, compare_at_cents, effective, created_by)
  values
    (p_offering_id, p_variant_id, p_location_id, p_price_cents, p_compare_at_cents,
     tstzrange(v_from, v_next), private.my_staff_id())
  returning id into v_id;

  return v_id;
end;
$$;


ALTER FUNCTION "private"."set_price"("p_offering_id" "uuid", "p_variant_id" "uuid", "p_location_id" "uuid", "p_price_cents" bigint, "p_compare_at_cents" bigint, "p_from" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."short_name"("p_name" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select case
    when nullif(btrim(p_name), '') is null then null
    when position(' ' in btrim(p_name)) = 0 then btrim(p_name)
    else split_part(btrim(p_name), ' ', 1) || ' '
         || upper(left(regexp_replace(btrim(p_name), '^.*\s', ''), 1)) || '.'
  end;
$$;


ALTER FUNCTION "private"."short_name"("p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."signal_group"("p_group_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v record;
  v_payload jsonb;
begin
  select g.id, g.order_id, g.version, g.division_location_id, dl.location_id into v
  from public.fulfillment_groups g join public.division_locations dl on dl.id = g.division_location_id
  where g.id = p_group_id;
  v_payload := jsonb_build_object('kind', 'group_changed', 'group_id', v.id, 'v', v.version);
  perform realtime.send(v_payload, 'signal', 'outlet:' || v.division_location_id, true);
  perform realtime.send(v_payload, 'signal', 'location:' || v.location_id, true);
  perform realtime.send(jsonb_build_object('kind', 'order_changed', 'order_id', v.order_id),
                        'signal', 'order:' || v.order_id, true);
  perform realtime.send(jsonb_build_object('kind', 'board_changed'), 'signal', 'sig:' || d.signal_topic, false)
  from public.devices d
  where d.status = 'active'
    -- A mixed order's other screens too: they show how far this part is (ADR-095).
    and d.division_location_id in (select s.division_location_id from public.fulfillment_groups s
                                   where s.order_id = v.order_id);
end;
$$;


ALTER FUNCTION "private"."signal_group"("p_group_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."signal_order"("p_order_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_group uuid;
begin
  for v_group in select id from public.fulfillment_groups where order_id = p_order_id loop
    perform private.signal_group(v_group);
  end loop;
end;
$$;


ALTER FUNCTION "private"."signal_order"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."signal_outlet_screens"("p_division_location_id" "uuid") RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select realtime.send(jsonb_build_object('kind', 'board_changed'), 'signal', 'sig:' || d.signal_topic, false)
  from public.devices d
  where d.division_location_id = p_division_location_id and d.status = 'active' and d.kind = 'kds_display';
$$;


ALTER FUNCTION "private"."signal_outlet_screens"("p_division_location_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."slugify"("p_text" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select left(nullif(btrim(regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', '-', 'g'), '-'), ''), 80);
$$;


ALTER FUNCTION "private"."slugify"("p_text" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."split_cents"("p_total" bigint, "p_weights" bigint[]) RETURNS bigint[]
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v_n integer := coalesce(cardinality(p_weights), 0);
  v_sum numeric := 0;
  v_out bigint[];
  v_left bigint;
  v_pick integer;
begin
  if v_n = 0 then
    return '{}'::bigint[];
  end if;
  if p_total is null or p_total < 0 then
    raise exception 'MAKOLA_INVALID_INPUT: split a total of zero or more cents' using errcode = 'P0001';
  end if;
  for v_i in 1 .. v_n loop
    if p_weights[v_i] is null or p_weights[v_i] < 0 then
      raise exception 'MAKOLA_INVALID_INPUT: weights are zero or more' using errcode = 'P0001';
    end if;
    v_sum := v_sum + p_weights[v_i];
  end loop;
  v_out := array_fill(0::bigint, array[v_n]);
  if v_sum = 0 or p_total = 0 then
    return v_out;
  end if;
  for v_i in 1 .. v_n loop
    v_out[v_i] := floor(p_total::numeric * p_weights[v_i] / v_sum)::bigint;
  end loop;
  v_left := p_total - (select sum(x) from unnest(v_out) x);
  -- The cents left over go to the largest remainders; ties go to the earlier weight.
  for v_pick in
    select r.i
    from unnest(p_weights) with ordinality r(w, i)
    order by mod(p_total::numeric * r.w, v_sum) desc, r.i
    limit v_left
  loop
    v_out[v_pick] := v_out[v_pick] + 1;
  end loop;
  return v_out;
end;
$$;


ALTER FUNCTION "private"."split_cents"("p_total" bigint, "p_weights" bigint[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."staff_access_json"("p_staff_member_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with src as (
    select rp.permission_key, 'role' as kind, r.name, a.division_id, a.location_id, null::timestamptz as expires_at
    from public.staff_role_assignments a
    join public.roles r on r.id = a.role_id
    join public.role_permissions rp on rp.role_id = r.id
    where a.staff_member_id = p_staff_member_id and a.revoked_at is null
    union all
    select g.permission_key, 'extra', null, g.division_id, g.location_id, g.expires_at
    from public.staff_permission_grants g
    where g.staff_member_id = p_staff_member_id and g.revoked_at is null
      and (g.expires_at is null or g.expires_at > now())
  ),
  held as materialized (
    select distinct g.permission_key, g.division_location_id from private.staff_member_grants(p_staff_member_id) g
  )
  select jsonb_agg(jsonb_build_object(
    'key', p.key, 'module', p.module, 'label', p.label, 'requires_mfa', p.requires_mfa, 'is_live', p.is_live,
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('kind', s.kind, 'name', s.name,
                                          'division_id', s.division_id, 'division', d.name,
                                          'location_id', s.location_id, 'location', l.name,
                                          'expires_at', s.expires_at)
                       order by s.kind desc, s.name, d.name nulls first, l.name nulls first)
      from src s
      left join public.divisions d on d.id = s.division_id
      left join public.locations l on l.id = s.location_id
      where s.permission_key = p.key and (not p.cross_division or s.division_id is null)), '[]'),
    'missing', coalesce((
      select jsonb_agg(m.label order by m.label)
      from public.permissions m
      where (m.key = any (p.needs) and exists (
               select 1 from held h where h.permission_key = p.key and not exists (
                 select 1 from held x where x.division_location_id = h.division_location_id and x.permission_key = m.key)))
         or (m.key = p.apps[1] and exists (
               select 1 from held h where h.permission_key = p.key and not exists (
                 select 1 from held x where x.division_location_id = h.division_location_id
                                        and x.permission_key = any (p.apps))))), '[]')
  ) order by p.module, p.key)
  from public.permissions p;
$$;


ALTER FUNCTION "private"."staff_access_json"("p_staff_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."staff_holds_at"("p_staff_member_id" "uuid", "p_division_id" "uuid", "p_location_id" "uuid", "p_until" timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS "text"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with outlets as (
    select dl.id, dl.division_id, dl.location_id from public.division_locations dl
    where (p_division_id is null or dl.division_id = p_division_id)
      and (p_location_id is null or dl.location_id = p_location_id)
  ),
  src as (
    select rp.permission_key, a.division_id, a.location_id
    from public.staff_role_assignments a
    join public.role_permissions rp on rp.role_id = a.role_id
    where a.staff_member_id = p_staff_member_id and a.revoked_at is null
    union all
    select g.permission_key, g.division_id, g.location_id
    from public.staff_permission_grants g
    where g.staff_member_id = p_staff_member_id and g.revoked_at is null
      and (g.expires_at is null or (g.expires_at > now() and g.expires_at >= p_until))
  )
  select coalesce(array_agg(k.permission_key), '{}')
  from (
    select s.permission_key
    from src s
    join public.permissions p on p.key = s.permission_key
    join outlets o on (s.division_id is null or s.division_id = o.division_id)
                  and (s.location_id is null or s.location_id = o.location_id)
    where not p.cross_division or s.division_id is null
    group by s.permission_key
    having count(distinct o.id) = (select count(*) from outlets)
  ) k;
$$;


ALTER FUNCTION "private"."staff_holds_at"("p_staff_member_id" "uuid", "p_division_id" "uuid", "p_location_id" "uuid", "p_until" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."staff_member_grants"("p_staff_member_id" "uuid") RETURNS TABLE("permission_key" "text", "division_location_id" "uuid", "division_id" "uuid", "location_id" "uuid", "all_divisions" boolean, "all_locations" boolean, "requires_mfa" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with scopes as (
    select rp.permission_key, a.division_id, a.location_id
    from public.staff_role_assignments a
    join public.role_permissions rp on rp.role_id = a.role_id
    where a.staff_member_id = p_staff_member_id and a.revoked_at is null
    union
    select g.permission_key, g.division_id, g.location_id
    from public.staff_permission_grants g
    where g.staff_member_id = p_staff_member_id
      and g.revoked_at is null
      and (g.expires_at is null or g.expires_at > now())
  )
  select distinct
    p.key, dl.id, dl.division_id, dl.location_id,
    s.division_id is null, s.location_id is null, p.requires_mfa
  from scopes s
  join public.permissions p on p.key = s.permission_key
  join public.division_locations dl
    on (s.division_id is null or dl.division_id = s.division_id)
   and (s.location_id is null or dl.location_id = s.location_id)
  where not p.cross_division or s.division_id is null;
$$;


ALTER FUNCTION "private"."staff_member_grants"("p_staff_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."staff_member_outlets"("p_staff_member_id" "uuid") RETURNS "uuid"[]
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(array_agg(distinct dl.id), '{}')
  from public.staff_role_assignments a
  join public.division_locations dl
    on (a.division_id is null or dl.division_id = a.division_id)
   and (a.location_id is null or dl.location_id = a.location_id)
  where a.staff_member_id = p_staff_member_id and a.revoked_at is null;
$$;


ALTER FUNCTION "private"."staff_member_outlets"("p_staff_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."staff_mfa_ok"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
      or exists (
        select 1 from private.staff_session_families f
        where f.id = private.my_session_family() and f.mfa_verified_at is not null
      );
$$;


ALTER FUNCTION "private"."staff_mfa_ok"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."staff_roles_json"("p_staff_member_id" "uuid") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'role_key', r.key, 'role', r.name, 'division_id', a.division_id, 'division', d.name,
           'location_id', a.location_id, 'location', l.name, 'granted_at', a.created_at,
           'granted_by', (select s.display_name from public.staff_members s where s.id = a.granted_by))
         order by r.name, d.name nulls first, l.name nulls first), '[]')
  from public.staff_role_assignments a
  join public.roles r on r.id = a.role_id
  left join public.divisions d on d.id = a.division_id
  left join public.locations l on l.id = a.location_id
  where a.staff_member_id = p_staff_member_id and a.revoked_at is null;
$$;


ALTER FUNCTION "private"."staff_roles_json"("p_staff_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."staff_session_is_fresh"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select private.my_session_family() is not null;
$$;


ALTER FUNCTION "private"."staff_session_is_fresh"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."staff_members" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "auth_user_id" "uuid" NOT NULL,
    "username" "extensions"."citext" NOT NULL,
    "display_name" "text" NOT NULL,
    "contact_email" "extensions"."citext",
    "status" "public"."staff_status" DEFAULT 'invited'::"public"."staff_status" NOT NULL,
    "must_change_password" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "default_workspace_key" "text",
    "default_division_id" "uuid",
    "default_location_id" "uuid",
    "first_name" "text",
    "last_name" "text",
    CONSTRAINT "staff_members_contact_email_check" CHECK (("contact_email" OPERATOR("extensions".~) '^[^@\s]+@[^@\s]+\.[^@\s]+$'::"extensions"."citext")),
    CONSTRAINT "staff_members_display_name_check" CHECK ((("char_length"("display_name") >= 1) AND ("char_length"("display_name") <= 80))),
    CONSTRAINT "staff_members_first_name_check" CHECK ((("char_length"("first_name") >= 1) AND ("char_length"("first_name") <= 39))),
    CONSTRAINT "staff_members_last_name_check" CHECK ((("char_length"("last_name") >= 1) AND ("char_length"("last_name") <= 39))),
    CONSTRAINT "staff_members_username_check" CHECK (("username" OPERATOR("extensions".~) '^[a-z0-9][a-z0-9._-]{2,31}$'::"extensions"."citext"))
);


ALTER TABLE "public"."staff_members" OWNER TO "postgres";


COMMENT ON COLUMN "public"."staff_members"."contact_email" IS 'Notifications only. Never an auth identifier: staff sign in with username + password.';



COMMENT ON COLUMN "public"."staff_members"."default_workspace_key" IS 'Where sign-in lands (with default_division_id/default_location_id). Set by a manager with staff.manage through api.set_default_workspace (Q-36). Ignored when no longer authorized.';



COMMENT ON COLUMN "public"."staff_members"."first_name" IS 'With last_name, writes display_name, which every screen shows. Null for names given in one box.';



CREATE OR REPLACE FUNCTION "private"."staff_target"("p_staff_member_id" "uuid") RETURNS "public"."staff_members"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v public.staff_members;
begin
  select * into v from public.staff_members where id = p_staff_member_id for update;
  if v.id is null then
    raise exception 'MAKOLA_NOT_FOUND: no such staff member' using errcode = 'P0001';
  end if;
  if v.id = private.my_staff_id() then
    raise exception 'MAKOLA_FORBIDDEN: you cannot change your own access; ask another admin'
      using errcode = 'P0001';
  end if;
  return v;
end;
$$;


ALTER FUNCTION "private"."staff_target"("p_staff_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."staff_workspace_instances"("p_staff_member_id" "uuid", "p_mfa_ok" boolean) RETURNS TABLE("workspace_key" "text", "division_id" "uuid", "location_id" "uuid")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with g as (
    select x.permission_key, x.division_location_id, x.location_id, x.all_divisions, x.all_locations
    from private.staff_member_grants(p_staff_member_id) x
    where p_mfa_ok or not x.requires_mfa
  ),
  candidates as (
    select w.key, w.instance_scope, w.required_all, w.required_any,
           dl.id as division_location_id, dl.division_id, dl.location_id
    from public.workspaces w
    join public.division_locations dl on dl.is_active
    join public.divisions d on d.id = dl.division_id and d.is_active
    join public.locations l on l.id = dl.location_id and l.is_active
    where w.instance_scope = 'outlet' and (w.division_code is null or d.code = w.division_code)
    union all
    select w.key, w.instance_scope, w.required_all, w.required_any, null, null, l.id
    from public.workspaces w
    join public.locations l on l.is_active
    where w.instance_scope = 'location'
    union all
    select w.key, w.instance_scope, w.required_all, w.required_any, null, null, null
    from public.workspaces w
    where w.instance_scope = 'none'
  )
  select c.key, c.division_id, c.location_id
  from candidates c
  where not exists (
      select 1 from unnest(c.required_all) k(key)
      where not exists (
        select 1 from g
        where g.permission_key = k.key
          and case c.instance_scope
                when 'outlet' then g.division_location_id = c.division_location_id
                when 'location' then g.location_id = c.location_id
                else g.all_divisions and g.all_locations
              end))
    and (cardinality(c.required_any) = 0 or exists (
      select 1 from g
      where g.permission_key = any (c.required_any)
        and case c.instance_scope
              when 'outlet' then g.division_location_id = c.division_location_id
              when 'location' then g.location_id = c.location_id
              else g.all_divisions and g.all_locations
            end));
$$;


ALTER FUNCTION "private"."staff_workspace_instances"("p_staff_member_id" "uuid", "p_mfa_ok" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."stamp_pos_terminal"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_terminal uuid := nullif(current_setting('makola.pos_terminal_id', true), '')::uuid;
begin
  if v_terminal is null then
    return new;
  end if;
  if tg_table_name = 'orders' then
    if new.channel in ('pos', 'phone') and new.pos_device_id is null then
      new.pos_device_id := v_terminal;
    end if;
  elsif new.collected_on_device_id is null then
    new.collected_on_device_id := v_terminal;
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."stamp_pos_terminal"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."stock_item"("p_outlet_id" "uuid", "p_variant_id" "uuid", "p_permission" "text") RETURNS TABLE("offering_id" "uuid", "division_id" "uuid", "location_id" "uuid", "inventory_location_id" "uuid", "mode" "public"."inventory_mode", "name" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if p_outlet_id is null or not (p_outlet_id = any (private.my_outlets(p_permission))) then
    raise exception 'MAKOLA_FORBIDDEN: stock needs % at this outlet', p_permission using errcode = 'P0001';
  end if;
  return query
    select o.id, o.division_id, dl.location_id, ol.inventory_location_id, o.inventory_mode,
           coalesce(o.display_name, p.name) || case when (select count(*) from public.product_variants x
                                                          where x.product_id = p.id and x.archived_at is null) > 1
                                                    then ' (' || v.name || ')' else '' end
    from public.product_variants v
    join public.products p on p.id = v.product_id
    join public.division_offerings o on o.product_id = p.id
    join public.offering_locations ol on ol.offering_id = o.id and ol.division_location_id = p_outlet_id
    join public.division_locations dl on dl.id = ol.division_location_id
    where v.id = p_variant_id and v.archived_at is null and o.inventory_mode <> 'untracked'
      and ol.inventory_location_id is not null
    limit 1;
  if not found then
    raise exception 'MAKOLA_INVALID_INPUT: this item does not track stock here' using errcode = 'P0001';
  end if;
end;
$$;


ALTER FUNCTION "private"."stock_item"("p_outlet_id" "uuid", "p_variant_id" "uuid", "p_permission" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."stock_quantity"("p" "jsonb", "p_key" "text", "p_label" "text") RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
declare
  v numeric;
begin
  begin
    v := (p ->> p_key)::numeric;
  exception when others then
    v := null;
  end;
  if v is null or v <> round(v, 3) or abs(v) > 100000 then
    raise exception 'MAKOLA_INVALID_INPUT: % is a number up to 100,000', p_label using errcode = 'P0001';
  end if;
  return v;
end;
$$;


ALTER FUNCTION "private"."stock_quantity"("p" "jsonb", "p_key" "text", "p_label" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."sync_applying"() RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  select coalesce(current_setting('makola.sync_apply', true), '') = 'on';
$$;


ALTER FUNCTION "private"."sync_applying"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."tax_location_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  select l.id from public.locations l where l.is_active order by l.id limit 1;
$$;


ALTER FUNCTION "private"."tax_location_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."touch_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  new.updated_at := now();
  return new;
end;
$$;


ALTER FUNCTION "private"."touch_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."track_offering_stock"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
begin
  if new.inventory_mode <> 'untracked' then
    update public.offering_locations ol
    set inventory_location_id = il.id
    from public.inventory_locations il
    where ol.offering_id = new.id and ol.inventory_location_id is null
      and il.division_location_id = ol.division_location_id and il.is_default;
  end if;
  return null;
end;
$$;


ALTER FUNCTION "private"."track_offering_stock"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."transition_fulfillment"("p_group_id" "uuid", "p_to" "public"."fulfillment_status", "p_expected_version" integer, "p_reason" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v_group public.fulfillment_groups;
  v_rule private.fulfillment_transitions;
  v_dl public.division_locations;
  v_order public.orders;
  v_actor record;
  v_mov record;
  v_reason text := nullif(btrim(p_reason), '');
begin
  select * into v_group from public.fulfillment_groups where id = p_group_id for update;
  if v_group.id is null or not private.has_permission('orders.view', v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: no such order group' using errcode = 'P0001';
  end if;
  if p_expected_version is distinct from v_group.version then
    raise exception 'MAKOLA_STALE: group % is % at version %', v_group.label, v_group.status, v_group.version
      using errcode = 'P0001',
            detail = jsonb_build_object('status', v_group.status, 'version', v_group.version)::text;
  end if;

  select * into v_rule from private.fulfillment_transitions t
  where t.from_status = v_group.status and t.to_status = p_to and (t.method is null or t.method = v_group.method);
  if v_rule.permission is null then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: % cannot go from % to %', v_group.label, v_group.status, p_to
      using errcode = 'P0001';
  end if;
  if not private.has_permission(v_rule.permission, v_group.division_location_id) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot move this group to %', p_to using errcode = 'P0001';
  end if;
  if v_rule.requires_reason and v_reason is null then
    raise exception 'MAKOLA_INVALID_INPUT: a reason is required' using errcode = 'P0001';
  end if;
  if char_length(v_reason) > 300 then
    raise exception 'MAKOLA_INVALID_INPUT: the reason is longer than 300 characters' using errcode = 'P0001';
  end if;

  select * into v_dl from public.division_locations where id = v_group.division_location_id;
  select * into v_order from public.orders where id = v_group.order_id for update;

  if v_group.status = 'accepted' and p_to = 'ready' and exists (
    select 1 from public.order_items i where i.fulfillment_group_id = v_group.id and i.requires_preparation
  ) then
    raise exception 'MAKOLA_TRANSITION_NOT_ALLOWED: start preparing first' using errcode = 'P0001';
  end if;
  if v_rule.max_age_seconds is not null
     and now() > v_group.ready_at + make_interval(secs => v_rule.max_age_seconds) then
    raise exception 'MAKOLA_UNDO_WINDOW_PASSED: % has been ready for too long to undo', v_group.label
      using errcode = 'P0001';
  end if;
  if p_to = 'completed' and v_group.method = 'pickup' and v_dl.require_payment_before_handover
     and v_order.payment_status in ('unpaid', 'pending', 'partially_paid') then
    raise exception 'MAKOLA_PAYMENT_REQUIRED: record the payment before handing over' using errcode = 'P0001';
  end if;

  update public.fulfillment_groups set
    status = p_to,
    hold_reason = null,
    version = version + 1,
    accepted_at = case when p_to = 'accepted' then now() else accepted_at end,
    started_at = case when p_to = 'preparing' then coalesce(started_at, now()) else started_at end,
    ready_at = case when p_to = 'ready' then now() when p_to = 'preparing' then null else ready_at end,
    completed_at = case when p_to = 'completed' then now() else completed_at end,
    cancelled_at = case when p_to = 'cancelled' then now() else cancelled_at end,
    cancel_reason = case when p_to = 'cancelled' then v_reason else cancel_reason end
  where id = v_group.id
  returning * into v_group;

  select * into v_actor from private.event_actor();
  insert into public.order_events (order_id, fulfillment_group_id, event_type, from_status, to_status, actor_kind,
                                   actor_id, device_id, note)
  values (v_group.order_id, v_group.id,
          case when v_rule.max_age_seconds is not null then 'undone' else 'status_changed' end,
          v_rule.from_status::text, p_to::text, v_actor.actor_kind, v_actor.actor_id, v_actor.device_id, v_reason);

  if p_to = 'cancelled' then
    -- Compensating movements put tracked stock back (§7.4).
    for v_mov in
      select m.inventory_location_id, m.variant_id, m.quantity, m.order_item_id
      from public.inventory_movements m
      join public.order_items i on i.id = m.order_item_id
      where i.fulfillment_group_id = v_group.id and m.reason = 'sale'
      order by m.inventory_location_id, m.variant_id, m.order_item_id
    loop
      perform private.apply_movement(v_mov.inventory_location_id, v_mov.variant_id, -v_mov.quantity, 'return',
                                     true, v_mov.order_item_id, 'cancelled');
    end loop;
    perform private.route_print_jobs('on_cancel', v_group.order_id, v_group.id);
    -- The customer pays only for the rest (ADR-090): a card payment gets the part back.
    perform private.refund_excess(v_group.order_id, v_group.id, null,
                                  'Cancelled: ' || coalesce(v_reason, 'no reason given'));
    perform private.queue_order_adjusted(v_group.order_id);
    -- What is left may now all be ready.
    perform private.queue_order_ready(v_group.order_id, v_group.id || ':' || v_group.version);
  elsif p_to = 'accepted' then
    perform private.route_print_jobs('on_accept', v_group.order_id, v_group.id);
  elsif p_to = 'ready' then
    perform private.route_print_jobs('on_ready', v_group.order_id, v_group.id);
    if v_group.method = 'pickup' then
      perform private.queue_order_ready(v_group.order_id, v_group.id || ':' || v_group.version);
    end if;
  end if;
  if v_rule.max_age_seconds is not null then
    -- An undo withdraws a "ready" email that has not gone out yet.
    update public.notification_outbox set status = 'withdrawn'
    where order_id = v_group.order_id and kind = 'order_ready' and status = 'queued';
  end if;

  perform private.refresh_payment_status(v_group.order_id);
  perform private.refresh_order_status(v_group.order_id);
  perform private.signal_group(v_group.id);
  return jsonb_build_object('id', v_group.id, 'status', v_group.status, 'version', v_group.version);
end;
$$;


ALTER FUNCTION "private"."transition_fulfillment"("p_group_id" "uuid", "p_to" "public"."fulfillment_status", "p_expected_version" integer, "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."us_time_zones"() RETURNS "text"[]
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
  select array['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix',
               'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'];
$$;


ALTER FUNCTION "private"."us_time_zones"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."validate_timezone"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'MAKOLA_INVALID_INPUT: unknown time zone %', new.timezone using errcode = 'P0001';
  end if;
  return new;
end;
$$;


ALTER FUNCTION "private"."validate_timezone"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."with_needed_permissions"("p_keys" "text"[], "p_held" "text"[] DEFAULT '{}'::"text"[]) RETURNS "text"[]
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
declare
  v text[] := (select coalesce(array_agg(distinct k), '{}') from unnest(p_keys) k);
  v_more text[];
  v_apps text[];
begin
  loop
    select array_agg(distinct n) into v_more
    from public.permissions p, unnest(p.needs) n
    where p.key = any (v) and n <> all (v) and n <> all (p_held);
    exit when v_more is null;
    v := v || v_more;
  end loop;
  -- The single-app permissions first: they settle the app for those used in either.
  for v_apps in
    select p.apps from public.permissions p
    where p.key = any (v) and cardinality(p.apps) > 0
    order by cardinality(p.apps), p.key
  loop
    if not v_apps && (v || p_held) then
      v := v || v_apps[1];
    end if;
  end loop;
  return v;
end;
$$;


ALTER FUNCTION "private"."with_needed_permissions"("p_keys" "text"[], "p_held" "text"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "private"."workspace_instances_from"("p_staff_member_id" "uuid", "p_mfa_ok" boolean, "p_roles_only" boolean) RETURNS TABLE("workspace_key" "text", "division_id" "uuid", "location_id" "uuid")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with scopes as (
    select rp.permission_key, a.division_id, a.location_id
    from public.staff_role_assignments a
    join public.role_permissions rp on rp.role_id = a.role_id
    where a.staff_member_id = p_staff_member_id and a.revoked_at is null
    union
    select gr.permission_key, gr.division_id, gr.location_id
    from public.staff_permission_grants gr
    where not p_roles_only
      and gr.staff_member_id = p_staff_member_id
      and gr.revoked_at is null
      and (gr.expires_at is null or gr.expires_at > now())
  ),
  g as (
    select distinct
      p.key as permission_key, dl.id as division_location_id, dl.location_id,
      s.division_id is null as all_divisions, s.location_id is null as all_locations
    from scopes s
    join public.permissions p on p.key = s.permission_key
    join public.division_locations dl
      on (s.division_id is null or dl.division_id = s.division_id)
     and (s.location_id is null or dl.location_id = s.location_id)
    where (not p.cross_division or s.division_id is null)
      and (p_mfa_ok or not p.requires_mfa)
  ),
  candidates as (
    select w.key, w.instance_scope, w.required_all, w.required_any,
           dl.id as division_location_id, dl.division_id, dl.location_id
    from public.workspaces w
    join public.division_locations dl on dl.is_active
    join public.divisions d on d.id = dl.division_id and d.is_active
    join public.locations l on l.id = dl.location_id and l.is_active
    where w.instance_scope = 'outlet' and (w.division_code is null or d.code = w.division_code)
    union all
    select w.key, w.instance_scope, w.required_all, w.required_any, null, null, l.id
    from public.workspaces w
    join public.locations l on l.is_active
    where w.instance_scope = 'location'
    union all
    select w.key, w.instance_scope, w.required_all, w.required_any, null, null, null
    from public.workspaces w
    where w.instance_scope = 'none'
  )
  select c.key, c.division_id, c.location_id
  from candidates c
  where not exists (
      select 1 from unnest(c.required_all) k(key)
      where not exists (
        select 1 from g
        where g.permission_key = k.key
          and case c.instance_scope
                when 'outlet' then g.division_location_id = c.division_location_id
                when 'location' then g.location_id = c.location_id
                else g.all_divisions and g.all_locations
              end))
    and (cardinality(c.required_any) = 0 or exists (
      select 1 from g
      where g.permission_key = any (c.required_any)
        and case c.instance_scope
              when 'outlet' then g.division_location_id = c.division_location_id
              when 'location' then g.location_id = c.location_id
              else g.all_divisions and g.all_locations
            end));
$$;


ALTER FUNCTION "private"."workspace_instances_from"("p_staff_member_id" "uuid", "p_mfa_ok" boolean, "p_roles_only" boolean) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."card_payment_checks" (
    "payment_id" "uuid" NOT NULL,
    "next_check_at" timestamp with time zone NOT NULL,
    "checks" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "private"."card_payment_checks" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."customer_auth_attempts" (
    "id" bigint NOT NULL,
    "kind" "text" NOT NULL,
    "email_hash" "text" NOT NULL,
    "ip_hash" "text",
    "succeeded" boolean,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "customer_auth_attempts_email_hash_check" CHECK (("email_hash" ~ '^[0-9a-f]{64}$'::"text")),
    CONSTRAINT "customer_auth_attempts_ip_hash_check" CHECK (("ip_hash" ~ '^[0-9a-f]{64}$'::"text")),
    CONSTRAINT "customer_auth_attempts_kind_check" CHECK (("kind" = ANY (ARRAY['sign_in'::"text", 'sign_up'::"text", 'reset'::"text"])))
);


ALTER TABLE "private"."customer_auth_attempts" OWNER TO "postgres";


ALTER TABLE "private"."customer_auth_attempts" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "private"."customer_auth_attempts_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "private"."deployment" (
    "singleton" boolean DEFAULT true NOT NULL,
    "site_id" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "deployment_singleton_check" CHECK ("singleton")
);


ALTER TABLE "private"."deployment" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."device_pairing_codes" (
    "device_id" "uuid" NOT NULL,
    "code_prefix" "text" NOT NULL,
    "code_hash" "bytea" NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "device_pairing_codes_code_prefix_check" CHECK (("code_prefix" ~ '^[2-9A-HJKMNP-Z]{4}$'::"text"))
);


ALTER TABLE "private"."device_pairing_codes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."device_pairing_failures" (
    "id" bigint NOT NULL,
    "failed_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "private"."device_pairing_failures" OWNER TO "postgres";


ALTER TABLE "private"."device_pairing_failures" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "private"."device_pairing_failures_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "private"."fulfillment_transitions" (
    "from_status" "public"."fulfillment_status" NOT NULL,
    "to_status" "public"."fulfillment_status" NOT NULL,
    "method" "public"."fulfillment_method",
    "permission" "text" NOT NULL,
    "max_age_seconds" integer,
    "requires_reason" boolean DEFAULT false NOT NULL
);


ALTER TABLE "private"."fulfillment_transitions" OWNER TO "postgres";


CREATE OR REPLACE VIEW "private"."groups_net" AS
 SELECT "g"."id",
    "g"."order_id",
    "g"."division_location_id",
    "g"."division_id",
    "g"."label",
    "g"."method",
    "g"."status",
    "g"."hold_reason",
    "g"."scheduled_for",
    "g"."release_at",
    "g"."prep_estimate_minutes",
    "g"."released_at",
    "g"."accepted_at",
    "g"."started_at",
    "g"."ready_at",
    "g"."completed_at",
    "g"."cancelled_at",
    "g"."cancel_reason",
    "g"."version",
    "g"."charge_kept",
    "g"."created_at",
    ("g"."subtotal_cents" - "r"."subtotal_cents") AS "subtotal_cents",
    ("g"."discount_cents" - "r"."discount_cents") AS "discount_cents",
    ("g"."tax_cents" - "r"."tax_cents") AS "tax_cents",
    "g"."fee_cents",
    "g"."tip_cents",
    ("g"."total_cents" - "r"."total_cents") AS "total_cents"
   FROM ("public"."fulfillment_groups" "g"
     CROSS JOIN LATERAL "private"."group_removed"("g"."id") "r"("quantity", "subtotal_cents", "discount_cents", "tax_cents", "total_cents"));


ALTER VIEW "private"."groups_net" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_item_removals" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "fulfillment_group_id" "uuid" NOT NULL,
    "order_item_id" "uuid" NOT NULL,
    "quantity" numeric(12,3) NOT NULL,
    "subtotal_cents" bigint NOT NULL,
    "discount_cents" bigint NOT NULL,
    "tax_cents" bigint NOT NULL,
    "total_cents" bigint NOT NULL,
    "reason" "text" NOT NULL,
    "staff_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "order_item_removals_check" CHECK (("total_cents" = (("subtotal_cents" - "discount_cents") + "tax_cents"))),
    CONSTRAINT "order_item_removals_discount_cents_check" CHECK (("discount_cents" >= 0)),
    CONSTRAINT "order_item_removals_quantity_check" CHECK (("quantity" > (0)::numeric)),
    CONSTRAINT "order_item_removals_reason_check" CHECK ((("char_length"("reason") >= 3) AND ("char_length"("reason") <= 300))),
    CONSTRAINT "order_item_removals_subtotal_cents_check" CHECK (("subtotal_cents" >= 0)),
    CONSTRAINT "order_item_removals_tax_cents_check" CHECK (("tax_cents" >= 0)),
    CONSTRAINT "order_item_removals_total_cents_check" CHECK (("total_cents" >= 0))
);


ALTER TABLE "public"."order_item_removals" OWNER TO "postgres";


COMMENT ON TABLE "public"."order_item_removals" IS 'Items taken out of an order before it was handed over (M5.4, ADR-090). Append-only; the line itself never changes.';



CREATE TABLE IF NOT EXISTS "public"."order_items" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "fulfillment_group_id" "uuid" NOT NULL,
    "line_number" integer NOT NULL,
    "division_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "variant_id" "uuid" NOT NULL,
    "offering_id" "uuid" NOT NULL,
    "offering_price_id" "uuid" NOT NULL,
    "product_name" "text" NOT NULL,
    "variant_name" "text" NOT NULL,
    "kitchen_name" "text",
    "sold_by" "public"."sold_by" NOT NULL,
    "unit_of_measure" "public"."uom" NOT NULL,
    "quantity" numeric(12,3) NOT NULL,
    "unit_price_cents" bigint NOT NULL,
    "modifiers_unit_cents" bigint DEFAULT 0 NOT NULL,
    "line_subtotal_cents" bigint NOT NULL,
    "line_discount_cents" bigint DEFAULT 0 NOT NULL,
    "order_discount_alloc_cents" bigint DEFAULT 0 NOT NULL,
    "taxable_cents" bigint NOT NULL,
    "tax_category_code" "text" NOT NULL,
    "tax_rate_bps" integer NOT NULL,
    "tax_cents" bigint NOT NULL,
    "line_total_cents" bigint NOT NULL,
    "requires_preparation" boolean NOT NULL,
    "prep_station_id" "uuid",
    "notes" "text",
    "pricing_details" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "order_items_check" CHECK ((("unit_of_measure" <> 'each'::"public"."uom") OR (("quantity" = "trunc"("quantity")) AND (("quantity" >= (1)::numeric) AND ("quantity" <= (99)::numeric))))),
    CONSTRAINT "order_items_check1" CHECK ((("unit_price_cents" + "modifiers_unit_cents") >= 0)),
    CONSTRAINT "order_items_check2" CHECK (("taxable_cents" = (("line_subtotal_cents" - "line_discount_cents") - "order_discount_alloc_cents"))),
    CONSTRAINT "order_items_check3" CHECK (("line_total_cents" = ("taxable_cents" + "tax_cents"))),
    CONSTRAINT "order_items_line_discount_cents_check" CHECK (("line_discount_cents" >= 0)),
    CONSTRAINT "order_items_line_number_check" CHECK (("line_number" > 0)),
    CONSTRAINT "order_items_line_subtotal_cents_check" CHECK (("line_subtotal_cents" >= 0)),
    CONSTRAINT "order_items_notes_check" CHECK (("char_length"("notes") <= 240)),
    CONSTRAINT "order_items_order_discount_alloc_cents_check" CHECK (("order_discount_alloc_cents" >= 0)),
    CONSTRAINT "order_items_quantity_check" CHECK (("quantity" > (0)::numeric)),
    CONSTRAINT "order_items_tax_cents_check" CHECK (("tax_cents" >= 0)),
    CONSTRAINT "order_items_tax_rate_bps_check" CHECK ((("tax_rate_bps" >= 0) AND ("tax_rate_bps" <= 10000))),
    CONSTRAINT "order_items_taxable_cents_check" CHECK (("taxable_cents" >= 0)),
    CONSTRAINT "order_items_unit_price_cents_check" CHECK (("unit_price_cents" >= 0))
);


ALTER TABLE "public"."order_items" OWNER TO "postgres";


COMMENT ON COLUMN "public"."order_items"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."order_items"."origin" IS 'Where the row was made; never changes';



CREATE OR REPLACE VIEW "private"."items_net" AS
 SELECT "i"."id",
    "i"."fulfillment_group_id",
    "i"."line_number",
    "i"."division_id",
    "i"."product_id",
    "i"."variant_id",
    "i"."offering_id",
    "i"."product_name",
    "i"."variant_name",
    "i"."unit_of_measure",
    "i"."created_at",
    ("i"."quantity" - "r"."quantity") AS "quantity",
    (("i"."line_subtotal_cents")::numeric - "r"."subtotal_cents") AS "line_subtotal_cents",
    ((("i"."line_discount_cents" + "i"."order_discount_alloc_cents"))::numeric - "r"."discount_cents") AS "line_discount_cents",
    (0)::bigint AS "order_discount_alloc_cents",
    (("i"."tax_cents")::numeric - "r"."tax_cents") AS "tax_cents"
   FROM ("public"."order_items" "i"
     CROSS JOIN LATERAL ( SELECT COALESCE("sum"("x"."quantity"), (0)::numeric) AS "quantity",
            COALESCE("sum"("x"."subtotal_cents"), (0)::numeric) AS "subtotal_cents",
            COALESCE("sum"("x"."discount_cents"), (0)::numeric) AS "discount_cents",
            COALESCE("sum"("x"."tax_cents"), (0)::numeric) AS "tax_cents"
           FROM "public"."order_item_removals" "x"
          WHERE ("x"."order_item_id" = "i"."id")) "r")
  WHERE ("i"."quantity" > "r"."quantity");


ALTER VIEW "private"."items_net" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."login_attempts" (
    "id" bigint NOT NULL,
    "username" "extensions"."citext" NOT NULL,
    "ip_hash" "text",
    "kind" "text" NOT NULL,
    "succeeded" boolean,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "login_attempts_ip_hash_check" CHECK (("char_length"("ip_hash") = 64)),
    CONSTRAINT "login_attempts_kind_check" CHECK (("kind" = ANY (ARRAY['sign_in'::"text", 'approval'::"text"])))
);


ALTER TABLE "private"."login_attempts" OWNER TO "postgres";


ALTER TABLE "private"."login_attempts" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "private"."login_attempts_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "private"."mutable_columns" (
    "table_name" "text" NOT NULL,
    "column_name" "text" NOT NULL
);


ALTER TABLE "private"."mutable_columns" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."order_counters" (
    "location_id" "uuid" NOT NULL,
    "business_date" "date" NOT NULL,
    "issued" integer NOT NULL,
    "origin" "public"."record_origin" NOT NULL
);


ALTER TABLE "private"."order_counters" OWNER TO "postgres";


COMMENT ON TABLE "private"."order_counters" IS 'Orders issued per location, business date and origin; private.daily_number maps the count into the origin''s range (ADR-076).';



CREATE TABLE IF NOT EXISTS "private"."order_limits" (
    "id" boolean DEFAULT true NOT NULL,
    "online_per_contact_per_hour" integer DEFAULT 8 NOT NULL,
    "pos_per_cashier_per_10_minutes" integer DEFAULT 60 NOT NULL,
    CONSTRAINT "order_limits_id_check" CHECK ("id"),
    CONSTRAINT "order_limits_online_per_contact_per_hour_check" CHECK (("online_per_contact_per_hour" > 0)),
    CONSTRAINT "order_limits_pos_per_cashier_per_10_minutes_check" CHECK (("pos_per_cashier_per_10_minutes" > 0))
);


ALTER TABLE "private"."order_limits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."order_requests" (
    "actor_key" "text" NOT NULL,
    "idempotency_key" "uuid" NOT NULL,
    "payload_hash" "bytea" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "private"."order_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."payments_sweep_state" (
    "id" boolean DEFAULT true NOT NULL,
    "last_run_at" timestamp with time zone,
    CONSTRAINT "payments_sweep_state_id_check" CHECK ("id")
);


ALTER TABLE "private"."payments_sweep_state" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."refund_attempts" (
    "refund_id" "uuid" NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "next_attempt_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_error" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "refund_attempts_last_error_check" CHECK (("char_length"("last_error") <= 300))
);


ALTER TABLE "private"."refund_attempts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."secrets" (
    "name" "text" NOT NULL,
    "value" "bytea" NOT NULL
);


ALTER TABLE "private"."secrets" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."staff_details" (
    "staff_member_id" "uuid" NOT NULL,
    "phone" "text",
    "job_title" "text",
    "start_date" "date",
    "employment_type" "text",
    "staff_number" "text",
    "emergency_name" "text",
    "emergency_phone" "text",
    "emergency_relationship" "text",
    "date_of_birth" "date",
    "address" "text",
    "notes" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "staff_details_address_check" CHECK (("char_length"("address") <= 300)),
    CONSTRAINT "staff_details_emergency_name_check" CHECK (("char_length"("emergency_name") <= 80)),
    CONSTRAINT "staff_details_emergency_phone_check" CHECK (("char_length"("emergency_phone") <= 30)),
    CONSTRAINT "staff_details_emergency_relationship_check" CHECK (("char_length"("emergency_relationship") <= 40)),
    CONSTRAINT "staff_details_employment_type_check" CHECK (("employment_type" = ANY (ARRAY['full_time'::"text", 'part_time'::"text", 'temporary'::"text"]))),
    CONSTRAINT "staff_details_job_title_check" CHECK (("char_length"("job_title") <= 80)),
    CONSTRAINT "staff_details_notes_check" CHECK (("char_length"("notes") <= 1000)),
    CONSTRAINT "staff_details_phone_check" CHECK (("char_length"("phone") <= 30)),
    CONSTRAINT "staff_details_staff_number_check" CHECK (("char_length"("staff_number") <= 30))
);


ALTER TABLE "private"."staff_details" OWNER TO "postgres";


COMMENT ON TABLE "private"."staff_details" IS 'Contact, work and personal details of staff (ADR-086). Read and written only through api.staff_member and api.save_staff_details.';



CREATE TABLE IF NOT EXISTS "private"."staff_session_families" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "staff_member_id" "uuid" NOT NULL,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "mfa_verified_at" timestamp with time zone,
    "ended_at" timestamp with time zone,
    "end_reason" "text",
    "origin" "text" DEFAULT 'cloud'::"text" NOT NULL,
    CONSTRAINT "staff_session_families_check" CHECK ((("ended_at" IS NULL) = ("end_reason" IS NULL))),
    CONSTRAINT "staff_session_families_end_reason_check" CHECK (("end_reason" = ANY (ARRAY['sign_out'::"text", 'suspended'::"text", 'deactivated'::"text", 'revoked'::"text"]))),
    CONSTRAINT "staff_session_families_origin_check" CHECK (("origin" = ANY (ARRAY['cloud'::"text", 'site'::"text"])))
);


ALTER TABLE "private"."staff_session_families" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "private"."workspace_handoffs" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "secret_hash" "bytea" NOT NULL,
    "family_id" "uuid" NOT NULL,
    "source_session_id" "uuid" NOT NULL,
    "workspace_key" "text" NOT NULL,
    "division_id" "uuid",
    "location_id" "uuid",
    "target_app" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "used_at" timestamp with time zone,
    CONSTRAINT "workspace_handoffs_target_app_check" CHECK (("target_app" = ANY (ARRAY['admin'::"text", 'pos'::"text"])))
);


ALTER TABLE "private"."workspace_handoffs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."allocation_reservations" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "allocation_id" "uuid" NOT NULL,
    "order_item_id" "uuid" NOT NULL,
    "quantity" numeric(12,3) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "allocation_reservations_quantity_check" CHECK (("quantity" > (0)::numeric))
);


ALTER TABLE "public"."allocation_reservations" OWNER TO "postgres";


COMMENT ON TABLE "public"."allocation_reservations" IS 'Append-only reservations the cloud makes against a site''s allocations (ADR-046). Unused until L5.';



CREATE TABLE IF NOT EXISTS "public"."approvals" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "action_key" "text" NOT NULL,
    "target_type" "text" NOT NULL,
    "target_id" "uuid" NOT NULL,
    "division_location_id" "uuid" NOT NULL,
    "requested_by_session" "uuid" NOT NULL,
    "requester_staff_id" "uuid" NOT NULL,
    "approver_staff_id" "uuid" NOT NULL,
    "method" "public"."approval_method" NOT NULL,
    "reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "used_at" timestamp with time zone,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "approvals_check" CHECK (("approver_staff_id" <> "requester_staff_id")),
    CONSTRAINT "approvals_check1" CHECK (("expires_at" > "created_at")),
    CONSTRAINT "approvals_reason_check" CHECK (("char_length"("reason") <= 300)),
    CONSTRAINT "approvals_target_type_check" CHECK ((("char_length"("target_type") >= 1) AND ("char_length"("target_type") <= 60)))
);


ALTER TABLE "public"."approvals" OWNER TO "postgres";


COMMENT ON TABLE "public"."approvals" IS 'Single-use manager approvals: valid 2 minutes, bound to the action, target, outlet and requesting session. Created by api.create_approval, consumed by private.consume_approval.';



COMMENT ON COLUMN "public"."approvals"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."approvals"."origin" IS 'Where the row was made; never changes';



CREATE TABLE IF NOT EXISTS "public"."audit_logs" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "occurred_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "actor_kind" "public"."audit_actor_kind" NOT NULL,
    "actor_id" "uuid",
    "device_id" "uuid",
    "division_id" "uuid",
    "location_id" "uuid",
    "action" "text" NOT NULL,
    "entity_type" "text" NOT NULL,
    "entity_id" "uuid",
    "before" "jsonb",
    "after" "jsonb",
    "request_id" "text",
    "ip_hash" "text",
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "audit_logs_action_check" CHECK ((("action" ~ '^[a-z_]+(\.[a-z_]+)+$'::"text") AND ("char_length"("action") <= 80))),
    CONSTRAINT "audit_logs_entity_type_check" CHECK ((("char_length"("entity_type") >= 1) AND ("char_length"("entity_type") <= 60))),
    CONSTRAINT "audit_logs_ip_hash_check" CHECK (("char_length"("ip_hash") = 64)),
    CONSTRAINT "audit_logs_request_id_check" CHECK (("char_length"("request_id") <= 120))
);


ALTER TABLE "public"."audit_logs" OWNER TO "postgres";


COMMENT ON TABLE "public"."audit_logs" IS 'Append-only audit trail (DATABASE_DESIGN §12). Written by private.audit(); read with audit.view.';



COMMENT ON COLUMN "public"."audit_logs"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."audit_logs"."origin" IS 'Where the row was made; never changes';



CREATE TABLE IF NOT EXISTS "public"."categories" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_id" "uuid" NOT NULL,
    "parent_id" "uuid",
    "slug" "text" NOT NULL,
    "name" "text" NOT NULL,
    "icon" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_visible" boolean DEFAULT true NOT NULL,
    "archived_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "categories_check" CHECK (("parent_id" IS DISTINCT FROM "id")),
    CONSTRAINT "categories_icon_check" CHECK (("char_length"("icon") <= 40)),
    CONSTRAINT "categories_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 60))),
    CONSTRAINT "categories_slug_check" CHECK ((("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::"text") AND ("char_length"("slug") <= 60)))
);


ALTER TABLE "public"."categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."category_assignments" (
    "category_id" "uuid" NOT NULL,
    "offering_id" "uuid" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."category_assignments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."customer_addresses" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "customer_id" "uuid" NOT NULL,
    "label" "text",
    "line1" "text" NOT NULL,
    "line2" "text",
    "city" "text" NOT NULL,
    "region" "text" NOT NULL,
    "postal_code" "text" NOT NULL,
    "country" character(2) DEFAULT 'US'::"bpchar" NOT NULL,
    "delivery_instructions" "text",
    "is_default" boolean DEFAULT false NOT NULL,
    "archived_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "latitude" numeric(9,6),
    "longitude" numeric(9,6),
    "geocoded_at" timestamp with time zone,
    CONSTRAINT "customer_addresses_city_check" CHECK ((("char_length"("city") >= 1) AND ("char_length"("city") <= 80))),
    CONSTRAINT "customer_addresses_country_check" CHECK (("country" ~ '^[A-Z]{2}$'::"text")),
    CONSTRAINT "customer_addresses_delivery_instructions_check" CHECK (("char_length"("delivery_instructions") <= 300)),
    CONSTRAINT "customer_addresses_label_check" CHECK (("char_length"("label") <= 40)),
    CONSTRAINT "customer_addresses_latitude_check" CHECK ((("latitude" >= ('-90'::integer)::numeric) AND ("latitude" <= (90)::numeric))),
    CONSTRAINT "customer_addresses_line1_check" CHECK ((("char_length"("line1") >= 1) AND ("char_length"("line1") <= 120))),
    CONSTRAINT "customer_addresses_line2_check" CHECK (("char_length"("line2") <= 120)),
    CONSTRAINT "customer_addresses_longitude_check" CHECK ((("longitude" >= ('-180'::integer)::numeric) AND ("longitude" <= (180)::numeric))),
    CONSTRAINT "customer_addresses_point_pair" CHECK ((("latitude" IS NULL) = ("longitude" IS NULL))),
    CONSTRAINT "customer_addresses_postal_code_check" CHECK ((("char_length"("postal_code") >= 1) AND ("char_length"("postal_code") <= 20))),
    CONSTRAINT "customer_addresses_region_check" CHECK ((("char_length"("region") >= 1) AND ("char_length"("region") <= 80)))
);


ALTER TABLE "public"."customer_addresses" OWNER TO "postgres";


COMMENT ON COLUMN "public"."customer_addresses"."latitude" IS 'Set by the server''s map lookup only (ADR-070); cleared when the address changes.';



CREATE TABLE IF NOT EXISTS "public"."customer_notes" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "customer_id" "uuid" NOT NULL,
    "body" "text" NOT NULL,
    "author_staff_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "customer_notes_body_check" CHECK ((("char_length"("body") >= 1) AND ("char_length"("body") <= 500)))
);


ALTER TABLE "public"."customer_notes" OWNER TO "postgres";


COMMENT ON TABLE "public"."customer_notes" IS 'Staff notes on a customer (ADR-072). Shared by every division; never shown to the customer. Only api functions read or write them.';



CREATE TABLE IF NOT EXISTS "public"."delivery_fee_tiers" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_location_id" "uuid" NOT NULL,
    "up_to_miles" numeric(5,2) NOT NULL,
    "fee_cents" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "delivery_fee_tiers_fee_cents_check" CHECK ((("fee_cents" >= 0) AND ("fee_cents" <= 100000))),
    CONSTRAINT "delivery_fee_tiers_up_to_miles_check" CHECK ((("up_to_miles" > (0)::numeric) AND ("up_to_miles" <= (50)::numeric)))
);


ALTER TABLE "public"."delivery_fee_tiers" OWNER TO "postgres";


COMMENT ON TABLE "public"."delivery_fee_tiers" IS 'Delivery fee by straight-line distance from the outlet (ADR-070): the first tier whose up_to_miles covers the address.';



CREATE TABLE IF NOT EXISTS "public"."division_location_hours" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_location_id" "uuid" NOT NULL,
    "weekday" smallint NOT NULL,
    "opens_at" time without time zone NOT NULL,
    "closes_at" time without time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "division_location_hours_check" CHECK (("opens_at" < "closes_at")),
    CONSTRAINT "division_location_hours_weekday_check" CHECK ((("weekday" >= 0) AND ("weekday" <= 6)))
);


ALTER TABLE "public"."division_location_hours" OWNER TO "postgres";


COMMENT ON TABLE "public"."division_location_hours" IS 'Weekly hours. Several rows per day allow split shifts; a shift past midnight is two rows.';



CREATE TABLE IF NOT EXISTS "public"."division_location_special_hours" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_location_id" "uuid" NOT NULL,
    "date" "date" NOT NULL,
    "is_closed" boolean DEFAULT false NOT NULL,
    "opens_at" time without time zone,
    "closes_at" time without time zone,
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "division_location_special_hours_check" CHECK ((("is_closed" AND ("opens_at" IS NULL) AND ("closes_at" IS NULL)) OR ((NOT "is_closed") AND ("opens_at" IS NOT NULL) AND ("closes_at" IS NOT NULL) AND ("opens_at" < "closes_at")))),
    CONSTRAINT "division_location_special_hours_note_check" CHECK (("char_length"("note") <= 200))
);


ALTER TABLE "public"."division_location_special_hours" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."division_offerings" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "status" "public"."offering_status" DEFAULT 'draft'::"public"."offering_status" NOT NULL,
    "available_online" boolean DEFAULT true NOT NULL,
    "available_pos" boolean DEFAULT true NOT NULL,
    "display_name" "text",
    "short_description" "text",
    "image_id" "uuid",
    "tax_category_id" "uuid" NOT NULL,
    "fulfillment_division_id" "uuid" NOT NULL,
    "inventory_mode" "public"."inventory_mode" DEFAULT 'untracked'::"public"."inventory_mode" NOT NULL,
    "is_featured" boolean DEFAULT false NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "archived_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "division_offerings_check" CHECK ((("status" = 'archived'::"public"."offering_status") = ("archived_at" IS NOT NULL))),
    CONSTRAINT "division_offerings_display_name_check" CHECK ((("char_length"("display_name") >= 1) AND ("char_length"("display_name") <= 120))),
    CONSTRAINT "division_offerings_short_description_check" CHECK (("char_length"("short_description") <= 500))
);


ALTER TABLE "public"."division_offerings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."divisions" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "short_label" character(1) NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "divisions_code_check" CHECK ((("code" ~ '^[a-z][a-z0-9_]*$'::"text") AND ("char_length"("code") <= 30))),
    CONSTRAINT "divisions_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 120))),
    CONSTRAINT "divisions_short_label_check" CHECK (("short_label" ~ '^[A-Z]$'::"text"))
);


ALTER TABLE "public"."divisions" OWNER TO "postgres";


COMMENT ON COLUMN "public"."divisions"."is_active" IS 'Operating: the division may sell on any channel enabled for its outlets (ADR-033). Not "storefront live".';



CREATE TABLE IF NOT EXISTS "public"."inventory_locations" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_location_id" "uuid" NOT NULL,
    "location_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "is_default" boolean DEFAULT false NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "inventory_locations_check" CHECK (((NOT "is_default") OR "is_active")),
    CONSTRAINT "inventory_locations_code_check" CHECK ((("code" ~ '^[a-z][a-z0-9_]*$'::"text") AND ("char_length"("code") <= 30))),
    CONSTRAINT "inventory_locations_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 80)))
);


ALTER TABLE "public"."inventory_locations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."inventory_movements" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "inventory_location_id" "uuid" NOT NULL,
    "variant_id" "uuid" NOT NULL,
    "quantity" numeric(12,3) NOT NULL,
    "reason" "public"."movement_reason" NOT NULL,
    "order_item_id" "uuid",
    "refund_item_id" "uuid",
    "supplier_id" "uuid",
    "unit_cost_cents" bigint,
    "note" "text",
    "actor_kind" "public"."audit_actor_kind" NOT NULL,
    "actor_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "inventory_movements_check" CHECK ((("reason" <> ALL (ARRAY['sale'::"public"."movement_reason", 'waste'::"public"."movement_reason", 'transfer_out'::"public"."movement_reason"])) OR ("quantity" < (0)::numeric))),
    CONSTRAINT "inventory_movements_check1" CHECK ((("reason" <> ALL (ARRAY['receipt'::"public"."movement_reason", 'return'::"public"."movement_reason", 'transfer_in'::"public"."movement_reason"])) OR ("quantity" > (0)::numeric))),
    CONSTRAINT "inventory_movements_note_check" CHECK (("char_length"("note") <= 500)),
    CONSTRAINT "inventory_movements_quantity_check" CHECK (("quantity" <> (0)::numeric)),
    CONSTRAINT "inventory_movements_unit_cost_cents_check" CHECK (("unit_cost_cents" >= 0))
);


ALTER TABLE "public"."inventory_movements" OWNER TO "postgres";


COMMENT ON COLUMN "public"."inventory_movements"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."inventory_movements"."origin" IS 'Where the row was made; never changes';



CREATE TABLE IF NOT EXISTS "public"."kds_hidden_groups" (
    "group_id" "uuid" NOT NULL,
    "status_at_hide" "public"."fulfillment_status" NOT NULL,
    "hidden_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "hidden_by" "uuid" NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL
);


ALTER TABLE "public"."kds_hidden_groups" OWNER TO "postgres";


COMMENT ON COLUMN "public"."kds_hidden_groups"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."kds_hidden_groups"."origin" IS 'Where the row was made; never changes';



CREATE TABLE IF NOT EXISTS "public"."kds_item_picks" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "order_item_id" "uuid" NOT NULL,
    "fulfillment_group_id" "uuid" NOT NULL,
    "device_id" "uuid" NOT NULL,
    "picked_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL
);


ALTER TABLE "public"."kds_item_picks" OWNER TO "postgres";


COMMENT ON TABLE "public"."kds_item_picks" IS 'Order lines ticked as picked on a packing display (M5.5, ADR-095). Progress only: the order never changes.';



CREATE TABLE IF NOT EXISTS "public"."kitchen_alert_recipients" (
    "division_location_id" "uuid" NOT NULL,
    "staff_member_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."kitchen_alert_recipients" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."kitchen_offering_settings" (
    "offering_id" "uuid" NOT NULL,
    "requires_preparation" boolean DEFAULT true NOT NULL,
    "prep_minutes" integer,
    "prep_station_code" "text" DEFAULT 'main'::"text" NOT NULL,
    "kitchen_name" "text",
    "is_batch_item" boolean DEFAULT false NOT NULL,
    "allergens" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "kitchen_offering_settings_allergens_check" CHECK ((("cardinality"("allergens") <= 20) AND ("array_position"("allergens", NULL::"text") IS NULL))),
    CONSTRAINT "kitchen_offering_settings_kitchen_name_check" CHECK ((("char_length"("kitchen_name") >= 1) AND ("char_length"("kitchen_name") <= 24))),
    CONSTRAINT "kitchen_offering_settings_prep_minutes_check" CHECK ((("prep_minutes" >= 0) AND ("prep_minutes" <= 600))),
    CONSTRAINT "kitchen_offering_settings_prep_station_code_check" CHECK (("prep_station_code" ~ '^[a-z][a-z0-9_]*$'::"text"))
);


ALTER TABLE "public"."kitchen_offering_settings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."locations" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "address_line1" "text" NOT NULL,
    "address_line2" "text",
    "city" "text" NOT NULL,
    "region" "text" NOT NULL,
    "postal_code" "text" NOT NULL,
    "country" character(2) DEFAULT 'US'::"bpchar" NOT NULL,
    "timezone" "text" NOT NULL,
    "phone_e164" "text",
    "order_prefix" "text" NOT NULL,
    "require_registered_pos_terminal" boolean DEFAULT true NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "contact_email" "text",
    CONSTRAINT "locations_address_line1_check" CHECK ((("char_length"("address_line1") >= 1) AND ("char_length"("address_line1") <= 120))),
    CONSTRAINT "locations_address_line2_check" CHECK (("char_length"("address_line2") <= 120)),
    CONSTRAINT "locations_city_check" CHECK ((("char_length"("city") >= 1) AND ("char_length"("city") <= 80))),
    CONSTRAINT "locations_code_check" CHECK ((("code" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::"text") AND ("char_length"("code") <= 40))),
    CONSTRAINT "locations_contact_email_check" CHECK ((("contact_email" IS NULL) OR (("length"("contact_email") <= 254) AND ("contact_email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::"text")))),
    CONSTRAINT "locations_country_check" CHECK (("country" ~ '^[A-Z]{2}$'::"text")),
    CONSTRAINT "locations_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 120))),
    CONSTRAINT "locations_order_prefix_check" CHECK (("order_prefix" ~ '^[A-Z]{2,4}$'::"text")),
    CONSTRAINT "locations_phone_e164_check" CHECK (("phone_e164" ~ '^\+[1-9][0-9]{6,14}$'::"text")),
    CONSTRAINT "locations_postal_code_check" CHECK ((("char_length"("postal_code") >= 1) AND ("char_length"("postal_code") <= 20))),
    CONSTRAINT "locations_region_check" CHECK ((("char_length"("region") >= 1) AND ("char_length"("region") <= 80)))
);


ALTER TABLE "public"."locations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."modifier_groups" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "selection" "public"."modifier_selection" DEFAULT 'single'::"public"."modifier_selection" NOT NULL,
    "min_select" integer DEFAULT 0 NOT NULL,
    "max_select" integer DEFAULT 1 NOT NULL,
    "archived_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "modifier_groups_check" CHECK (((0 <= "min_select") AND ("min_select" <= "max_select") AND ("max_select" <= 50))),
    CONSTRAINT "modifier_groups_check1" CHECK ((("selection" = 'multiple'::"public"."modifier_selection") OR ("max_select" = 1))),
    CONSTRAINT "modifier_groups_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 80)))
);


ALTER TABLE "public"."modifier_groups" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."modifier_options" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "kitchen_name" "text",
    "price_delta_cents" bigint DEFAULT 0 NOT NULL,
    "is_default" boolean DEFAULT false NOT NULL,
    "is_available" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "archived_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "modifier_options_kitchen_name_check" CHECK ((("char_length"("kitchen_name") >= 1) AND ("char_length"("kitchen_name") <= 24))),
    CONSTRAINT "modifier_options_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 80))),
    CONSTRAINT "modifier_options_price_delta_cents_check" CHECK ((("price_delta_cents" >= '-1000000'::integer) AND ("price_delta_cents" <= 1000000)))
);


ALTER TABLE "public"."modifier_options" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."offer_targets" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "offer_id" "uuid" NOT NULL,
    "category_id" "uuid",
    "offering_id" "uuid",
    CONSTRAINT "offer_targets_check" CHECK (("num_nonnulls"("category_id", "offering_id") = 1))
);


ALTER TABLE "public"."offer_targets" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."offering_locations" (
    "offering_id" "uuid" NOT NULL,
    "division_location_id" "uuid" NOT NULL,
    "is_listed" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "inventory_location_id" "uuid"
);


ALTER TABLE "public"."offering_locations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."offering_modifier_groups" (
    "offering_id" "uuid" NOT NULL,
    "group_id" "uuid" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "min_override" integer,
    "max_override" integer,
    CONSTRAINT "offering_modifier_groups_check" CHECK ((("min_override" IS NULL) OR ("max_override" IS NULL) OR ("min_override" <= "max_override"))),
    CONSTRAINT "offering_modifier_groups_max_override_check" CHECK (("max_override" >= 0)),
    CONSTRAINT "offering_modifier_groups_min_override_check" CHECK (("min_override" >= 0))
);


ALTER TABLE "public"."offering_modifier_groups" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."offers" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_id" "uuid" NOT NULL,
    "label" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "value" integer NOT NULL,
    "applies_to" "text" NOT NULL,
    "starts_at" timestamp with time zone,
    "ends_at" timestamp with time zone,
    "is_active" boolean DEFAULT true NOT NULL,
    "archived_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "offers_applies_to_check" CHECK (("applies_to" = ANY (ARRAY['all'::"text", 'categories'::"text", 'dishes'::"text"]))),
    CONSTRAINT "offers_check" CHECK (((("kind" = 'percent'::"text") AND (("value" >= 1) AND ("value" <= 90))) OR (("kind" = 'amount'::"text") AND (("value" >= 1) AND ("value" <= 100000))))),
    CONSTRAINT "offers_check1" CHECK ((("ends_at" IS NULL) OR ("starts_at" IS NULL) OR ("ends_at" > "starts_at"))),
    CONSTRAINT "offers_kind_check" CHECK (("kind" = ANY (ARRAY['percent'::"text", 'amount'::"text"]))),
    CONSTRAINT "offers_label_check" CHECK ((("char_length"("btrim"("label")) >= 1) AND ("char_length"("btrim"("label")) <= 40)))
);


ALTER TABLE "public"."offers" OWNER TO "postgres";


COMMENT ON TABLE "public"."offers" IS 'Automatic savings on dishes (ADR-079): % or $ off each dish''s price, for all dishes, some categories or some dishes.';



CREATE TABLE IF NOT EXISTS "public"."order_events" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "fulfillment_group_id" "uuid",
    "event_type" "text" NOT NULL,
    "from_status" "text",
    "to_status" "text",
    "actor_kind" "public"."event_actor_kind" NOT NULL,
    "actor_id" "uuid",
    "device_id" "uuid",
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "order_events_event_type_check" CHECK ((("event_type" ~ '^[a-z_]+$'::"text") AND ("char_length"("event_type") <= 40))),
    CONSTRAINT "order_events_note_check" CHECK (("char_length"("note") <= 300))
);


ALTER TABLE "public"."order_events" OWNER TO "postgres";


COMMENT ON COLUMN "public"."order_events"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."order_events"."origin" IS 'Where the row was made; never changes';



CREATE TABLE IF NOT EXISTS "public"."order_item_modifiers" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "order_item_id" "uuid" NOT NULL,
    "modifier_group_id" "uuid" NOT NULL,
    "modifier_option_id" "uuid" NOT NULL,
    "group_name" "text" NOT NULL,
    "option_name" "text" NOT NULL,
    "kitchen_name" "text",
    "price_delta_cents" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL
);


ALTER TABLE "public"."order_item_modifiers" OWNER TO "postgres";


COMMENT ON COLUMN "public"."order_item_modifiers"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."order_item_modifiers"."origin" IS 'Where the row was made; never changes';



CREATE TABLE IF NOT EXISTS "public"."order_savings" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "division_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "promo_code_id" "uuid",
    "code" "text",
    "points" integer,
    "amount_cents" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "order_savings_amount_cents_check" CHECK (("amount_cents" >= 0)),
    CONSTRAINT "order_savings_check" CHECK (((("kind" = 'code'::"text") AND ("promo_code_id" IS NOT NULL) AND ("code" IS NOT NULL) AND ("points" IS NULL)) OR (("kind" = 'reward'::"text") AND ("points" > 0) AND ("promo_code_id" IS NULL) AND ("code" IS NULL)))),
    CONSTRAINT "order_savings_kind_check" CHECK (("kind" = ANY (ARRAY['code'::"text", 'reward'::"text"])))
);


ALTER TABLE "public"."order_savings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."outlet_availability" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_location_id" "uuid" NOT NULL,
    "offering_id" "uuid" NOT NULL,
    "variant_id" "uuid",
    "is_available" boolean DEFAULT true NOT NULL,
    "unavailable_until" timestamp with time zone,
    "reason" "text",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "outlet_availability_check" CHECK (((NOT "is_available") OR ("unavailable_until" IS NULL))),
    CONSTRAINT "outlet_availability_reason_check" CHECK (("char_length"("reason") <= 200))
);


ALTER TABLE "public"."outlet_availability" OWNER TO "postgres";


COMMENT ON TABLE "public"."outlet_availability" IS 'The 86 switch per outlet (and optionally per size), site-owned so staff can change it offline (ADR-076). Moved from offering_locations.';



COMMENT ON COLUMN "public"."outlet_availability"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."outlet_availability"."origin" IS 'Where the row was made; never changes';



CREATE TABLE IF NOT EXISTS "public"."payment_disputes" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "payment_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "provider" "text" DEFAULT 'stripe'::"text" NOT NULL,
    "provider_reference" "text" NOT NULL,
    "amount_cents" bigint NOT NULL,
    "currency" character(3) NOT NULL,
    "reason" "text",
    "status" "text" NOT NULL,
    "status_at" timestamp with time zone NOT NULL,
    "opened_at" timestamp with time zone NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "payment_disputes_amount_cents_check" CHECK (("amount_cents" >= 0)),
    CONSTRAINT "payment_disputes_provider_check" CHECK (("provider" = 'stripe'::"text")),
    CONSTRAINT "payment_disputes_provider_reference_check" CHECK (("char_length"("provider_reference") <= 255)),
    CONSTRAINT "payment_disputes_reason_check" CHECK (("char_length"("reason") <= 60)),
    CONSTRAINT "payment_disputes_status_check" CHECK (("status" ~ '^[a-z_]{1,40}$'::"text"))
);


ALTER TABLE "public"."payment_disputes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payment_events" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "provider" "text" NOT NULL,
    "provider_event_id" "text" NOT NULL,
    "event_type" "text" NOT NULL,
    "livemode" boolean NOT NULL,
    "occurred_at" timestamp with time zone NOT NULL,
    "payment_id" "uuid",
    "order_id" "uuid",
    "outcome" "text" NOT NULL,
    "detail" "text",
    "received_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "payment_events_detail_check" CHECK (("char_length"("detail") <= 300)),
    CONSTRAINT "payment_events_event_type_check" CHECK ((("char_length"("event_type") >= 1) AND ("char_length"("event_type") <= 100))),
    CONSTRAINT "payment_events_outcome_check" CHECK (("outcome" = ANY (ARRAY['applied'::"text", 'ignored'::"text", 'rejected'::"text", 'refund_required'::"text"]))),
    CONSTRAINT "payment_events_provider_check" CHECK (("provider" = 'stripe'::"text")),
    CONSTRAINT "payment_events_provider_event_id_check" CHECK ((("char_length"("provider_event_id") >= 1) AND ("char_length"("provider_event_id") <= 255)))
);


ALTER TABLE "public"."payment_events" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."permissions" (
    "key" "text" NOT NULL,
    "module" "text" NOT NULL,
    "description" "text" NOT NULL,
    "scope" "public"."permission_scope" NOT NULL,
    "is_sensitive" boolean DEFAULT false NOT NULL,
    "requires_mfa" boolean DEFAULT false NOT NULL,
    "cross_division" boolean DEFAULT false NOT NULL,
    "approvable" boolean DEFAULT false NOT NULL,
    "label" "text" NOT NULL,
    "needs" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "apps" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "admin_only" boolean DEFAULT false NOT NULL,
    "is_live" boolean DEFAULT true NOT NULL,
    CONSTRAINT "permissions_description_check" CHECK ((("char_length"("description") >= 1) AND ("char_length"("description") <= 200))),
    CONSTRAINT "permissions_key_check" CHECK ((("key" ~ '^[a-z_]+(\.[a-z_]+)+$'::"text") AND ("char_length"("key") <= 60))),
    CONSTRAINT "permissions_label_check" CHECK ((("char_length"("label") >= 1) AND ("char_length"("label") <= 60))),
    CONSTRAINT "permissions_module_check" CHECK (("module" ~ '^[a-z_]+$'::"text"))
);


ALTER TABLE "public"."permissions" OWNER TO "postgres";


COMMENT ON COLUMN "public"."permissions"."requires_mfa" IS 'Counts only in an aal2 session.';



COMMENT ON COLUMN "public"."permissions"."cross_division" IS 'Grants visibility across divisions (whole transactions, platform settings). Counts only from assignments without a division scope, whatever role carries it.';



COMMENT ON COLUMN "public"."permissions"."approvable" IS 'A manager present at the device may approve one action of this kind for a caller who lacks the permission (SECURITY §12.6).';



CREATE TABLE IF NOT EXISTS "public"."platform_settings" (
    "id" boolean DEFAULT true NOT NULL,
    "brand_name" "text" NOT NULL,
    "support_email" "extensions"."citext",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "platform_settings_brand_name_check" CHECK ((("char_length"("brand_name") >= 1) AND ("char_length"("brand_name") <= 80))),
    CONSTRAINT "platform_settings_id_check" CHECK ("id"),
    CONSTRAINT "platform_settings_support_email_check" CHECK (("support_email" OPERATOR("extensions".~) '^[^@\s]+@[^@\s]+\.[^@\s]+$'::"extensions"."citext"))
);


ALTER TABLE "public"."platform_settings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."prep_stations" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_location_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "is_default" boolean DEFAULT false NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "prep_stations_check" CHECK (((NOT "is_default") OR "is_active")),
    CONSTRAINT "prep_stations_code_check" CHECK ((("code" ~ '^[a-z][a-z0-9_]*$'::"text") AND ("char_length"("code") <= 30))),
    CONSTRAINT "prep_stations_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 60)))
);


ALTER TABLE "public"."prep_stations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_images" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "product_id" "uuid" NOT NULL,
    "storage_path" "text" NOT NULL,
    "alt_text" "text",
    "width" integer NOT NULL,
    "height" integer NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "variant_id" "uuid",
    CONSTRAINT "product_images_alt_text_check" CHECK (("char_length"("alt_text") <= 200)),
    CONSTRAINT "product_images_check" CHECK (("storage_path" ~ (('^products/'::"text" || ("product_id")::"text") || '/[0-9a-f-]{36}\.(webp|jpg|png)$'::"text"))),
    CONSTRAINT "product_images_height_check" CHECK ((("height" >= 1) AND ("height" <= 10000))),
    CONSTRAINT "product_images_width_check" CHECK ((("width" >= 1) AND ("width" <= 10000)))
);


ALTER TABLE "public"."product_images" OWNER TO "postgres";


COMMENT ON COLUMN "public"."product_images"."variant_id" IS 'Null: a photo of the product. Set: the photo of that size; the newest one is shown.';



CREATE TABLE IF NOT EXISTS "public"."product_variants" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "product_id" "uuid" NOT NULL,
    "name" "text" NOT NULL,
    "sku" "text",
    "barcode" "text",
    "sold_by" "public"."sold_by" DEFAULT 'unit'::"public"."sold_by" NOT NULL,
    "unit_of_measure" "public"."uom" DEFAULT 'each'::"public"."uom" NOT NULL,
    "quantity_step" numeric(12,3) DEFAULT 1 NOT NULL,
    "is_default" boolean DEFAULT false NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "archived_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "product_variants_barcode_check" CHECK (("barcode" ~ '^[0-9]{8,14}$'::"text")),
    CONSTRAINT "product_variants_check" CHECK (((("sold_by" = 'unit'::"public"."sold_by") AND ("unit_of_measure" = 'each'::"public"."uom") AND ("quantity_step" = "trunc"("quantity_step"))) OR (("sold_by" = 'weight'::"public"."sold_by") AND ("unit_of_measure" = ANY (ARRAY['lb'::"public"."uom", 'kg'::"public"."uom", 'oz'::"public"."uom", 'g'::"public"."uom"]))) OR (("sold_by" = 'volume'::"public"."sold_by") AND ("unit_of_measure" = ANY (ARRAY['l'::"public"."uom", 'ml'::"public"."uom"]))))),
    CONSTRAINT "product_variants_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 80))),
    CONSTRAINT "product_variants_quantity_step_check" CHECK ((("quantity_step" > (0)::numeric) AND ("quantity_step" <= (1000)::numeric))),
    CONSTRAINT "product_variants_sku_check" CHECK ((("char_length"("sku") >= 1) AND ("char_length"("sku") <= 64)))
);


ALTER TABLE "public"."product_variants" OWNER TO "postgres";


COMMENT ON COLUMN "public"."product_variants"."quantity_step" IS 'Smallest quantity sold. Whole numbers for each; e.g. 0.01 for weight. Prices of weighted variants are per unit of measure.';



CREATE TABLE IF NOT EXISTS "public"."products" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "slug" "text" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "kind" "public"."product_kind" DEFAULT 'other'::"public"."product_kind" NOT NULL,
    "brand" "text",
    "created_by_division_id" "uuid",
    "archived_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "products_brand_check" CHECK (("char_length"("brand") <= 80)),
    CONSTRAINT "products_description_check" CHECK (("char_length"("description") <= 2000)),
    CONSTRAINT "products_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 120))),
    CONSTRAINT "products_slug_check" CHECK ((("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::"text") AND ("char_length"("slug") <= 90)))
);


ALTER TABLE "public"."products" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "display_name" "text",
    "avatar_path" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "profiles_avatar_path_check" CHECK (("char_length"("avatar_path") <= 300)),
    CONSTRAINT "profiles_display_name_check" CHECK ((("char_length"("display_name") >= 1) AND ("char_length"("display_name") <= 80)))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."promo_banners" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "body" "text",
    "image_path" "text",
    "button_label" "text",
    "link_kind" "text" DEFAULT 'none'::"text" NOT NULL,
    "link_offering_id" "uuid",
    "link_category_id" "uuid",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "starts_at" timestamp with time zone,
    "ends_at" timestamp with time zone,
    "is_active" boolean DEFAULT true NOT NULL,
    "archived_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "promo_banners_body_check" CHECK (("char_length"("body") <= 140)),
    CONSTRAINT "promo_banners_button_label_check" CHECK ((("char_length"("btrim"("button_label")) >= 1) AND ("char_length"("btrim"("button_label")) <= 24))),
    CONSTRAINT "promo_banners_check" CHECK (((("link_kind" = 'none'::"text") AND ("link_offering_id" IS NULL) AND ("link_category_id" IS NULL)) OR (("link_kind" = 'dish'::"text") AND ("link_offering_id" IS NOT NULL) AND ("link_category_id" IS NULL)) OR (("link_kind" = 'category'::"text") AND ("link_category_id" IS NOT NULL) AND ("link_offering_id" IS NULL)))),
    CONSTRAINT "promo_banners_check1" CHECK ((("link_kind" = 'none'::"text") = ("button_label" IS NULL))),
    CONSTRAINT "promo_banners_check2" CHECK ((("ends_at" IS NULL) OR ("starts_at" IS NULL) OR ("ends_at" > "starts_at"))),
    CONSTRAINT "promo_banners_image_path_check" CHECK (("image_path" ~ '^banners/[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'::"text")),
    CONSTRAINT "promo_banners_link_kind_check" CHECK (("link_kind" = ANY (ARRAY['none'::"text", 'dish'::"text", 'category'::"text"]))),
    CONSTRAINT "promo_banners_title_check" CHECK ((("char_length"("btrim"("title")) >= 1) AND ("char_length"("btrim"("title")) <= 60)))
);


ALTER TABLE "public"."promo_banners" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."promo_codes" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_id" "uuid" NOT NULL,
    "code" "extensions"."citext" NOT NULL,
    "kind" "text" NOT NULL,
    "value" integer NOT NULL,
    "min_order_cents" bigint DEFAULT 0 NOT NULL,
    "max_uses" integer,
    "uses_per_customer" integer,
    "starts_at" timestamp with time zone,
    "ends_at" timestamp with time zone,
    "is_active" boolean DEFAULT true NOT NULL,
    "archived_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "promo_codes_check" CHECK (((("kind" = 'percent'::"text") AND (("value" >= 1) AND ("value" <= 90))) OR (("kind" = 'amount'::"text") AND (("value" >= 1) AND ("value" <= 100000))))),
    CONSTRAINT "promo_codes_check1" CHECK ((("ends_at" IS NULL) OR ("starts_at" IS NULL) OR ("ends_at" > "starts_at"))),
    CONSTRAINT "promo_codes_code_check" CHECK ((("code")::"text" ~ '^[A-Z0-9]{4,20}$'::"text")),
    CONSTRAINT "promo_codes_kind_check" CHECK (("kind" = ANY (ARRAY['percent'::"text", 'amount'::"text"]))),
    CONSTRAINT "promo_codes_max_uses_check" CHECK ((("max_uses" >= 1) AND ("max_uses" <= 100000))),
    CONSTRAINT "promo_codes_min_order_cents_check" CHECK ((("min_order_cents" >= 0) AND ("min_order_cents" <= 1000000))),
    CONSTRAINT "promo_codes_uses_per_customer_check" CHECK ((("uses_per_customer" >= 1) AND ("uses_per_customer" <= 100)))
);


ALTER TABLE "public"."promo_codes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."refunds" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "payment_id" "uuid" NOT NULL,
    "order_id" "uuid" NOT NULL,
    "kind" "public"."refund_kind" NOT NULL,
    "status" "public"."refund_status" NOT NULL,
    "amount_cents" bigint NOT NULL,
    "currency" character(3) DEFAULT 'USD'::"bpchar" NOT NULL,
    "reason" "text",
    "provider" "text" DEFAULT 'stripe'::"text" NOT NULL,
    "provider_reference" "text",
    "idempotency_key" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "requested_by_staff_id" "uuid",
    "failure_message" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "sent_at" timestamp with time zone,
    "settled_at" timestamp with time zone,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    "fulfillment_group_id" "uuid",
    "order_item_removal_id" "uuid",
    CONSTRAINT "refunds_amount_cents_check" CHECK (("amount_cents" > 0)),
    CONSTRAINT "refunds_check" CHECK ((("status" = 'succeeded'::"public"."refund_status") <= ("settled_at" IS NOT NULL))),
    CONSTRAINT "refunds_check1" CHECK ((("kind" = 'staff'::"public"."refund_kind") = ("requested_by_staff_id" IS NOT NULL))),
    CONSTRAINT "refunds_failure_message_check" CHECK (("char_length"("failure_message") <= 300)),
    CONSTRAINT "refunds_provider_check" CHECK (("provider" = 'stripe'::"text")),
    CONSTRAINT "refunds_provider_reference_check" CHECK (("char_length"("provider_reference") <= 255)),
    CONSTRAINT "refunds_reason_check" CHECK (("char_length"("reason") <= 300))
);


ALTER TABLE "public"."refunds" OWNER TO "postgres";


COMMENT ON COLUMN "public"."refunds"."owner_site_id" IS 'Who may change this row: null = the cloud, otherwise that site (ADR-045, ADR-076)';



COMMENT ON COLUMN "public"."refunds"."origin" IS 'Where the row was made; never changes';



COMMENT ON COLUMN "public"."refunds"."fulfillment_group_id" IS 'The part this refund is for (a part cancelled or an item taken out, or a staff refund of one part). Null: the order.';



CREATE TABLE IF NOT EXISTS "public"."review_flags" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "site_id" "uuid",
    "entity" "text" NOT NULL,
    "entity_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "detail" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "resolved_by_staff_id" "uuid",
    "resolved_at" timestamp with time zone,
    "resolution" "text",
    CONSTRAINT "review_flags_entity_check" CHECK ((("char_length"("entity") >= 1) AND ("char_length"("entity") <= 60))),
    CONSTRAINT "review_flags_kind_check" CHECK (("kind" = ANY (ARRAY['stale_price'::"text", 'unavailable_item'::"text", 'permission_revoked'::"text", 'oversell'::"text", 'customer_merge'::"text", 'other'::"text"]))),
    CONSTRAINT "review_flags_resolution_check" CHECK (("char_length"("resolution") <= 300))
);


ALTER TABLE "public"."review_flags" OWNER TO "postgres";


COMMENT ON TABLE "public"."review_flags" IS 'Facts accepted at ingest that a person should look at (OFFLINE_FIRST §8.6). Unused until L3.';



CREATE TABLE IF NOT EXISTS "public"."reward_ledger" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "customer_id" "uuid" NOT NULL,
    "division_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "points" integer NOT NULL,
    "order_id" "uuid",
    "fulfillment_group_id" "uuid",
    "refund_id" "uuid",
    "staff_id" "uuid",
    "reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "reward_ledger_check" CHECK (((("kind" = ANY (ARRAY['earn'::"text", 'return'::"text"])) AND ("points" > 0)) OR (("kind" = ANY (ARRAY['redeem'::"text", 'reverse'::"text", 'expire'::"text"])) AND ("points" < 0)) OR ("kind" = 'adjust'::"text"))),
    CONSTRAINT "reward_ledger_check1" CHECK ((("kind" = 'earn'::"text") = ("fulfillment_group_id" IS NOT NULL))),
    CONSTRAINT "reward_ledger_check2" CHECK ((("kind" = 'reverse'::"text") = ("refund_id" IS NOT NULL))),
    CONSTRAINT "reward_ledger_check3" CHECK ((("kind" = 'adjust'::"text") = ("staff_id" IS NOT NULL))),
    CONSTRAINT "reward_ledger_kind_check" CHECK (("kind" = ANY (ARRAY['earn'::"text", 'redeem'::"text", 'return'::"text", 'reverse'::"text", 'adjust'::"text", 'expire'::"text"]))),
    CONSTRAINT "reward_ledger_points_check" CHECK (("points" <> 0)),
    CONSTRAINT "reward_ledger_reason_check" CHECK (("char_length"("reason") <= 200))
);


ALTER TABLE "public"."reward_ledger" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."reward_programs" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "division_id" "uuid" NOT NULL,
    "is_active" boolean DEFAULT false NOT NULL,
    "points_per_dollar" integer DEFAULT 1 NOT NULL,
    "reward_points" integer DEFAULT 100 NOT NULL,
    "reward_value_cents" bigint DEFAULT 500 NOT NULL,
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "reward_programs_points_per_dollar_check" CHECK ((("points_per_dollar" >= 1) AND ("points_per_dollar" <= 100))),
    CONSTRAINT "reward_programs_reward_points_check" CHECK ((("reward_points" >= 10) AND ("reward_points" <= 100000))),
    CONSTRAINT "reward_programs_reward_value_cents_check" CHECK ((("reward_value_cents" >= 50) AND ("reward_value_cents" <= 100000)))
);


ALTER TABLE "public"."reward_programs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."role_permissions" (
    "role_id" "uuid" NOT NULL,
    "permission_key" "text" NOT NULL
);


ALTER TABLE "public"."role_permissions" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."sellable_items" WITH ("security_invoker"='true') AS
 SELECT "dl"."id" AS "division_location_id",
    "dl"."location_id",
    "o"."division_id",
    "d"."code" AS "division_code",
    "o"."id" AS "offering_id",
    "p"."id" AS "product_id",
    "v"."id" AS "variant_id",
    COALESCE("o"."display_name", "p"."name") AS "name",
    "v"."name" AS "variant_name",
    "v"."is_default" AS "is_default_variant",
    "v"."sold_by",
    "v"."unit_of_measure",
    "v"."quantity_step",
    "pr"."id" AS "offering_price_id",
    "pr"."price_cents",
    "pr"."compare_at_cents",
    "pr"."currency",
    ((NOT (EXISTS ( SELECT 1
           FROM "public"."outlet_availability" "a"
          WHERE (("a"."division_location_id" = "dl"."id") AND ("a"."offering_id" = "o"."id") AND (("a"."variant_id" IS NULL) OR ("a"."variant_id" = "v"."id")) AND (NOT "a"."is_available") AND (("a"."unavailable_until" IS NULL) OR ("a"."unavailable_until" > "now"())))))) AND "private"."in_stock"("o"."inventory_mode", "ol"."inventory_location_id", "v"."id")) AS "is_available",
    "o"."available_online",
    "o"."available_pos",
    "o"."tax_category_id",
    COALESCE("oi"."storage_path", "pi"."storage_path") AS "image_path",
    COALESCE(( SELECT "array_agg"("ca"."category_id" ORDER BY "ca"."sort_order") AS "array_agg"
           FROM "public"."category_assignments" "ca"
          WHERE ("ca"."offering_id" = "o"."id")), '{}'::"uuid"[]) AS "category_ids",
    "o"."is_featured",
    "o"."sort_order",
    "v"."sort_order" AS "variant_sort_order",
    "vi"."storage_path" AS "variant_image_path",
    "bo"."offer_id",
    "bo"."label" AS "offer_label",
    "bo"."unit_discount_cents" AS "offer_unit_discount_cents",
    "private"."low_stock_left"("o"."inventory_mode", "ol"."inventory_location_id", "v"."id") AS "low_stock_left"
   FROM (((((((((("public"."division_offerings" "o"
     JOIN "public"."divisions" "d" ON ((("d"."id" = "o"."division_id") AND "d"."is_active")))
     JOIN "public"."products" "p" ON ((("p"."id" = "o"."product_id") AND ("p"."archived_at" IS NULL))))
     JOIN "public"."product_variants" "v" ON ((("v"."product_id" = "p"."id") AND ("v"."archived_at" IS NULL))))
     JOIN "public"."offering_locations" "ol" ON ((("ol"."offering_id" = "o"."id") AND "ol"."is_listed")))
     JOIN "public"."division_locations" "dl" ON ((("dl"."id" = "ol"."division_location_id") AND "dl"."is_active")))
     CROSS JOIN LATERAL ( SELECT "x"."id",
            "x"."price_cents",
            "x"."compare_at_cents",
            "x"."currency"
           FROM "public"."offering_prices" "x"
          WHERE (("x"."offering_id" = "o"."id") AND ("x"."variant_id" = "v"."id") AND (("x"."location_id" = "dl"."location_id") OR ("x"."location_id" IS NULL)) AND ("x"."effective" @> "now"()))
          ORDER BY "x"."location_id"
         LIMIT 1) "pr")
     LEFT JOIN "public"."product_images" "oi" ON (("oi"."id" = "o"."image_id")))
     LEFT JOIN LATERAL ( SELECT "i"."storage_path"
           FROM "public"."product_images" "i"
          WHERE (("i"."product_id" = "p"."id") AND ("i"."variant_id" IS NULL))
          ORDER BY "i"."sort_order", "i"."created_at"
         LIMIT 1) "pi" ON (true))
     LEFT JOIN LATERAL ( SELECT "i"."storage_path"
           FROM "public"."product_images" "i"
          WHERE ("i"."variant_id" = "v"."id")
          ORDER BY "i"."created_at" DESC, "i"."sort_order" DESC
         LIMIT 1) "vi" ON (true))
     LEFT JOIN LATERAL "private"."best_offer"("o"."division_id", "o"."id", "pr"."price_cents", "pr"."compare_at_cents") "bo"("offer_id", "label", "kind", "value", "unit_discount_cents") ON (true))
  WHERE ("o"."status" = 'active'::"public"."offering_status");


ALTER VIEW "public"."sellable_items" OWNER TO "postgres";


COMMENT ON VIEW "public"."sellable_items" IS 'One row per outlet × active offering × live variant with a current price (DATABASE_DESIGN §4). Callers filter on available_online / available_pos for their channel. variant_image_path is the size''s own photo (0033), null when the size shows image_path.';



CREATE TABLE IF NOT EXISTS "public"."sites" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "location_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "status" "text" DEFAULT 'provisioning'::"text" NOT NULL,
    "min_version" "text",
    "last_contact_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "sites_code_check" CHECK (("code" ~ '^[a-z][a-z0-9-]{1,30}$'::"text")),
    CONSTRAINT "sites_min_version_check" CHECK (("char_length"("min_version") <= 40)),
    CONSTRAINT "sites_status_check" CHECK (("status" = ANY (ARRAY['provisioning'::"text", 'active'::"text", 'suspended'::"text", 'retired'::"text"])))
);


ALTER TABLE "public"."sites" OWNER TO "postgres";


COMMENT ON TABLE "public"."sites" IS 'A location''s Local Operations Server (ADR-044). Its server authenticates as a site_server device (ADR-045).';



CREATE TABLE IF NOT EXISTS "public"."staff_permission_grants" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "staff_member_id" "uuid" NOT NULL,
    "permission_key" "text" NOT NULL,
    "division_id" "uuid",
    "location_id" "uuid",
    "granted_by" "uuid",
    "reason" "text" NOT NULL,
    "expires_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "revoked_at" timestamp with time zone,
    "revoked_by" "uuid",
    "added_with" "uuid",
    CONSTRAINT "staff_permission_grants_check" CHECK ((("revoked_by" IS NULL) OR ("revoked_at" IS NOT NULL))),
    CONSTRAINT "staff_permission_grants_check1" CHECK ((("expires_at" IS NULL) OR ("expires_at" > "created_at"))),
    CONSTRAINT "staff_permission_grants_reason_check" CHECK ((("char_length"("reason") >= 1) AND ("char_length"("reason") <= 300)))
);


ALTER TABLE "public"."staff_permission_grants" OWNER TO "postgres";


COMMENT ON TABLE "public"."staff_permission_grants" IS 'One permission for one employee, optionally time-limited. Counts like a role assignment while unrevoked and unexpired (ADR-047).';



COMMENT ON COLUMN "public"."staff_permission_grants"."added_with" IS 'The extra permission this one was added for (ADR-082); null for one the admin chose.';



CREATE TABLE IF NOT EXISTS "public"."staff_role_assignments" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "staff_member_id" "uuid" NOT NULL,
    "role_id" "uuid" NOT NULL,
    "division_id" "uuid",
    "location_id" "uuid",
    "granted_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "revoked_at" timestamp with time zone,
    "revoked_by" "uuid",
    CONSTRAINT "staff_role_assignments_check" CHECK ((("revoked_by" IS NULL) OR ("revoked_at" IS NOT NULL)))
);


ALTER TABLE "public"."staff_role_assignments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."stock_allocations" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "site_id" "uuid" NOT NULL,
    "offering_id" "uuid" NOT NULL,
    "variant_id" "uuid" NOT NULL,
    "quantity" numeric(12,3) NOT NULL,
    "valid_until" timestamp with time zone NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "owner_site_id" "uuid" DEFAULT "private"."deployment_site_id"(),
    "origin" "public"."record_origin" DEFAULT "private"."deployment_origin"() NOT NULL,
    CONSTRAINT "stock_allocations_quantity_check" CHECK (("quantity" >= (0)::numeric))
);


ALTER TABLE "public"."stock_allocations" OWNER TO "postgres";


COMMENT ON TABLE "public"."stock_allocations" IS 'Append-only grants of tracked stock a site makes to online sales (ADR-046). Unused until L5.';



CREATE TABLE IF NOT EXISTS "public"."tax_categories" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "code" "text" NOT NULL,
    "name" "text" NOT NULL,
    "description" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "tax_categories_code_check" CHECK ((("code" ~ '^[a-z][a-z0-9_]*$'::"text") AND ("char_length"("code") <= 40))),
    CONSTRAINT "tax_categories_description_check" CHECK (("char_length"("description") <= 300)),
    CONSTRAINT "tax_categories_name_check" CHECK ((("char_length"("name") >= 1) AND ("char_length"("name") <= 80)))
);


ALTER TABLE "public"."tax_categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."tax_rates" (
    "id" "uuid" DEFAULT "public"."uuid_v7"() NOT NULL,
    "location_id" "uuid" NOT NULL,
    "tax_category_id" "uuid" NOT NULL,
    "rate_bps" integer NOT NULL,
    "effective" "tstzrange" NOT NULL,
    "is_confirmed" boolean DEFAULT false NOT NULL,
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "tax_rates_effective_check" CHECK (((NOT "isempty"("effective")) AND ("lower"("effective") IS NOT NULL))),
    CONSTRAINT "tax_rates_note_check" CHECK (("char_length"("note") <= 300)),
    CONSTRAINT "tax_rates_rate_bps_check" CHECK ((("rate_bps" >= 0) AND ("rate_bps" <= 10000)))
);


ALTER TABLE "public"."tax_rates" OWNER TO "postgres";


COMMENT ON COLUMN "public"."tax_rates"."is_confirmed" IS 'False until the accountant confirms the rate (Q-04). Settings shows unconfirmed rates; launch gate G-TAX.';



CREATE TABLE IF NOT EXISTS "public"."workspaces" (
    "key" "text" NOT NULL,
    "app" "text" NOT NULL,
    "path" "text" NOT NULL,
    "label" "text" NOT NULL,
    "description" "text" NOT NULL,
    "instance_scope" "text" NOT NULL,
    "division_code" "text",
    "required_all" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "required_any" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "availability" "text" NOT NULL,
    "sort_order" integer NOT NULL,
    CONSTRAINT "workspaces_app_check" CHECK (("app" = ANY (ARRAY['admin'::"text", 'pos'::"text"]))),
    CONSTRAINT "workspaces_availability_check" CHECK (("availability" = ANY (ARRAY['live'::"text", 'planned'::"text"]))),
    CONSTRAINT "workspaces_check" CHECK ((("division_code" IS NULL) OR ("instance_scope" = 'outlet'::"text"))),
    CONSTRAINT "workspaces_description_check" CHECK ((("char_length"("description") >= 1) AND ("char_length"("description") <= 200))),
    CONSTRAINT "workspaces_division_code_check" CHECK (("division_code" = ANY (ARRAY['kitchen'::"text", 'store'::"text"]))),
    CONSTRAINT "workspaces_instance_scope_check" CHECK (("instance_scope" = ANY (ARRAY['none'::"text", 'location'::"text", 'outlet'::"text"]))),
    CONSTRAINT "workspaces_key_check" CHECK ((("key" ~ '^[a-z]+(\.[a-z_]+)+$'::"text") AND ("char_length"("key") <= 60))),
    CONSTRAINT "workspaces_label_check" CHECK ((("char_length"("label") >= 1) AND ("char_length"("label") <= 60))),
    CONSTRAINT "workspaces_path_check" CHECK ((("path" ~ '^/[a-z0-9/_-]*$'::"text") AND ("char_length"("path") <= 100))),
    CONSTRAINT "workspaces_required_all_check" CHECK (("cardinality"("required_all") > 0))
);


ALTER TABLE "public"."workspaces" OWNER TO "postgres";


COMMENT ON COLUMN "public"."workspaces"."instance_scope" IS 'none: one instance (platform-wide permissions); location: one per location; outlet: one per division-location, optionally limited to division_code.';



COMMENT ON COLUMN "public"."workspaces"."availability" IS 'live: the route exists and enforces its own authorization. planned: listed, not openable.';



ALTER TABLE ONLY "private"."card_payment_checks"
    ADD CONSTRAINT "card_payment_checks_pkey" PRIMARY KEY ("payment_id");



ALTER TABLE ONLY "private"."customer_auth_attempts"
    ADD CONSTRAINT "customer_auth_attempts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "private"."deployment"
    ADD CONSTRAINT "deployment_pkey" PRIMARY KEY ("singleton");



ALTER TABLE ONLY "private"."device_pairing_codes"
    ADD CONSTRAINT "device_pairing_codes_code_prefix_key" UNIQUE ("code_prefix");



ALTER TABLE ONLY "private"."device_pairing_codes"
    ADD CONSTRAINT "device_pairing_codes_pkey" PRIMARY KEY ("device_id");



ALTER TABLE ONLY "private"."device_pairing_failures"
    ADD CONSTRAINT "device_pairing_failures_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "private"."fulfillment_transitions"
    ADD CONSTRAINT "fulfillment_transitions_from_status_to_status_method_key" UNIQUE NULLS NOT DISTINCT ("from_status", "to_status", "method");



ALTER TABLE ONLY "private"."login_attempts"
    ADD CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "private"."mutable_columns"
    ADD CONSTRAINT "mutable_columns_pkey" PRIMARY KEY ("table_name", "column_name");



ALTER TABLE ONLY "private"."order_counters"
    ADD CONSTRAINT "order_counters_pkey" PRIMARY KEY ("location_id", "business_date", "origin");



ALTER TABLE ONLY "private"."order_limits"
    ADD CONSTRAINT "order_limits_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "private"."order_requests"
    ADD CONSTRAINT "order_requests_pkey" PRIMARY KEY ("actor_key", "idempotency_key");



ALTER TABLE ONLY "private"."payments_sweep_state"
    ADD CONSTRAINT "payments_sweep_state_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "private"."refund_attempts"
    ADD CONSTRAINT "refund_attempts_pkey" PRIMARY KEY ("refund_id");



ALTER TABLE ONLY "private"."secrets"
    ADD CONSTRAINT "secrets_pkey" PRIMARY KEY ("name");



ALTER TABLE ONLY "private"."staff_details"
    ADD CONSTRAINT "staff_details_pkey" PRIMARY KEY ("staff_member_id");



ALTER TABLE ONLY "private"."staff_session_families"
    ADD CONSTRAINT "staff_session_families_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "private"."staff_sessions"
    ADD CONSTRAINT "staff_sessions_pkey" PRIMARY KEY ("session_id");



ALTER TABLE ONLY "private"."workspace_handoffs"
    ADD CONSTRAINT "workspace_handoffs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "private"."workspace_handoffs"
    ADD CONSTRAINT "workspace_handoffs_secret_hash_key" UNIQUE ("secret_hash");



ALTER TABLE ONLY "public"."allocation_reservations"
    ADD CONSTRAINT "allocation_reservations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."approvals"
    ADD CONSTRAINT "approvals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_division_id_slug_key" UNIQUE ("division_id", "slug");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."category_assignments"
    ADD CONSTRAINT "category_assignments_pkey" PRIMARY KEY ("category_id", "offering_id");



ALTER TABLE ONLY "public"."customer_addresses"
    ADD CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customer_notes"
    ADD CONSTRAINT "customer_notes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_auth_user_id_key" UNIQUE ("auth_user_id");



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."delivery_fee_tiers"
    ADD CONSTRAINT "delivery_fee_tiers_division_location_id_up_to_miles_key" UNIQUE ("division_location_id", "up_to_miles");



ALTER TABLE ONLY "public"."delivery_fee_tiers"
    ADD CONSTRAINT "delivery_fee_tiers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."devices"
    ADD CONSTRAINT "devices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."devices"
    ADD CONSTRAINT "devices_signal_topic_key" UNIQUE ("signal_topic");



ALTER TABLE ONLY "public"."devices"
    ADD CONSTRAINT "devices_token_hash_key" UNIQUE ("token_hash");



ALTER TABLE ONLY "public"."division_location_hours"
    ADD CONSTRAINT "division_location_hours_division_location_id_weekday_tsran_excl" EXCLUDE USING "gist" ("division_location_id" WITH =, "weekday" WITH =, "tsrange"(('2000-01-01'::"date" + "opens_at"), ('2000-01-01'::"date" + "closes_at")) WITH &&);



ALTER TABLE ONLY "public"."division_location_hours"
    ADD CONSTRAINT "division_location_hours_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."division_location_special_hours"
    ADD CONSTRAINT "division_location_special_hou_division_location_id_date_ts_excl" EXCLUDE USING "gist" ("division_location_id" WITH =, "date" WITH =, "tsrange"(('2000-01-01'::"date" + COALESCE("opens_at", '00:00:00'::time without time zone)), ('2000-01-01'::"date" + COALESCE("closes_at", '24:00:00'::time without time zone))) WITH &&);



ALTER TABLE ONLY "public"."division_location_special_hours"
    ADD CONSTRAINT "division_location_special_hours_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."division_locations"
    ADD CONSTRAINT "division_locations_division_id_location_id_key" UNIQUE ("division_id", "location_id");



ALTER TABLE ONLY "public"."division_locations"
    ADD CONSTRAINT "division_locations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."division_offerings"
    ADD CONSTRAINT "division_offerings_division_id_product_id_key" UNIQUE ("division_id", "product_id");



ALTER TABLE ONLY "public"."division_offerings"
    ADD CONSTRAINT "division_offerings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."divisions"
    ADD CONSTRAINT "divisions_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."divisions"
    ADD CONSTRAINT "divisions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."divisions"
    ADD CONSTRAINT "divisions_short_label_key" UNIQUE ("short_label");



ALTER TABLE ONLY "public"."fulfillment_groups"
    ADD CONSTRAINT "fulfillment_groups_order_id_division_location_id_key" UNIQUE ("order_id", "division_location_id");



ALTER TABLE ONLY "public"."fulfillment_groups"
    ADD CONSTRAINT "fulfillment_groups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."inventory_levels"
    ADD CONSTRAINT "inventory_levels_pkey" PRIMARY KEY ("inventory_location_id", "variant_id");



ALTER TABLE ONLY "public"."inventory_locations"
    ADD CONSTRAINT "inventory_locations_division_location_id_code_key" UNIQUE ("division_location_id", "code");



ALTER TABLE ONLY "public"."inventory_locations"
    ADD CONSTRAINT "inventory_locations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."kds_hidden_groups"
    ADD CONSTRAINT "kds_hidden_groups_pkey" PRIMARY KEY ("group_id");



ALTER TABLE ONLY "public"."kds_item_picks"
    ADD CONSTRAINT "kds_item_picks_order_item_id_key" UNIQUE ("order_item_id");



ALTER TABLE ONLY "public"."kds_item_picks"
    ADD CONSTRAINT "kds_item_picks_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."kds_screens"
    ADD CONSTRAINT "kds_screens_device_id_key" UNIQUE ("device_id");



ALTER TABLE ONLY "public"."kds_screens"
    ADD CONSTRAINT "kds_screens_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."kitchen_alert_recipients"
    ADD CONSTRAINT "kitchen_alert_recipients_pkey" PRIMARY KEY ("division_location_id", "staff_member_id");



ALTER TABLE ONLY "public"."kitchen_offering_settings"
    ADD CONSTRAINT "kitchen_offering_settings_pkey" PRIMARY KEY ("offering_id");



ALTER TABLE ONLY "public"."locations"
    ADD CONSTRAINT "locations_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."locations"
    ADD CONSTRAINT "locations_order_prefix_key" UNIQUE ("order_prefix");



ALTER TABLE ONLY "public"."locations"
    ADD CONSTRAINT "locations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."modifier_groups"
    ADD CONSTRAINT "modifier_groups_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."modifier_options"
    ADD CONSTRAINT "modifier_options_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."notification_outbox"
    ADD CONSTRAINT "notification_outbox_dedupe_key_key" UNIQUE ("dedupe_key");



ALTER TABLE ONLY "public"."notification_outbox"
    ADD CONSTRAINT "notification_outbox_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."offer_targets"
    ADD CONSTRAINT "offer_targets_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."offering_locations"
    ADD CONSTRAINT "offering_locations_pkey" PRIMARY KEY ("offering_id", "division_location_id");



ALTER TABLE ONLY "public"."offering_modifier_groups"
    ADD CONSTRAINT "offering_modifier_groups_pkey" PRIMARY KEY ("offering_id", "group_id");



ALTER TABLE ONLY "public"."offering_prices"
    ADD CONSTRAINT "offering_prices_offering_id_variant_id_coalesce_effective_excl" EXCLUDE USING "gist" ("offering_id" WITH =, "variant_id" WITH =, COALESCE("location_id", '00000000-0000-0000-0000-000000000000'::"uuid") WITH =, "effective" WITH &&);



ALTER TABLE ONLY "public"."offering_prices"
    ADD CONSTRAINT "offering_prices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."offers"
    ADD CONSTRAINT "offers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_events"
    ADD CONSTRAINT "order_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_order_item_id_modifier_option_id_key" UNIQUE ("order_item_id", "modifier_option_id");



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_item_removals"
    ADD CONSTRAINT "order_item_removals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_fulfillment_group_id_line_number_key" UNIQUE ("fulfillment_group_id", "line_number");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_savings"
    ADD CONSTRAINT "order_savings_order_id_key" UNIQUE ("order_id");



ALTER TABLE ONLY "public"."order_savings"
    ADD CONSTRAINT "order_savings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_external_source_external_reference_key" UNIQUE ("external_source", "external_reference");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_location_id_business_date_daily_number_key" UNIQUE ("location_id", "business_date", "daily_number");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_order_ref_key" UNIQUE ("order_ref");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_public_token_hash_key" UNIQUE ("public_token_hash");



ALTER TABLE ONLY "public"."outlet_availability"
    ADD CONSTRAINT "outlet_availability_key" UNIQUE NULLS NOT DISTINCT ("division_location_id", "offering_id", "variant_id");



ALTER TABLE ONLY "public"."outlet_availability"
    ADD CONSTRAINT "outlet_availability_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payment_disputes"
    ADD CONSTRAINT "payment_disputes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payment_disputes"
    ADD CONSTRAINT "payment_disputes_provider_provider_reference_key" UNIQUE ("provider", "provider_reference");



ALTER TABLE ONLY "public"."payment_events"
    ADD CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payment_events"
    ADD CONSTRAINT "payment_events_provider_provider_event_id_key" UNIQUE ("provider", "provider_event_id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_provider_provider_reference_key" UNIQUE ("provider", "provider_reference");



ALTER TABLE ONLY "public"."permissions"
    ADD CONSTRAINT "permissions_pkey" PRIMARY KEY ("key");



ALTER TABLE ONLY "public"."platform_settings"
    ADD CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."prep_stations"
    ADD CONSTRAINT "prep_stations_division_location_id_code_key" UNIQUE ("division_location_id", "code");



ALTER TABLE ONLY "public"."prep_stations"
    ADD CONSTRAINT "prep_stations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_images"
    ADD CONSTRAINT "product_images_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_images"
    ADD CONSTRAINT "product_images_storage_path_key" UNIQUE ("storage_path");



ALTER TABLE ONLY "public"."product_variants"
    ADD CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_variants"
    ADD CONSTRAINT "product_variants_sku_key" UNIQUE ("sku");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."promo_banners"
    ADD CONSTRAINT "promo_banners_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."promo_codes"
    ADD CONSTRAINT "promo_codes_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."promo_codes"
    ADD CONSTRAINT "promo_codes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."refunds"
    ADD CONSTRAINT "refunds_idempotency_key_key" UNIQUE ("idempotency_key");



ALTER TABLE ONLY "public"."refunds"
    ADD CONSTRAINT "refunds_order_item_removal_id_key" UNIQUE ("order_item_removal_id");



ALTER TABLE ONLY "public"."refunds"
    ADD CONSTRAINT "refunds_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."refunds"
    ADD CONSTRAINT "refunds_provider_provider_reference_key" UNIQUE ("provider", "provider_reference");



ALTER TABLE ONLY "public"."review_flags"
    ADD CONSTRAINT "review_flags_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."reward_ledger"
    ADD CONSTRAINT "reward_ledger_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."reward_programs"
    ADD CONSTRAINT "reward_programs_division_id_key" UNIQUE ("division_id");



ALTER TABLE ONLY "public"."reward_programs"
    ADD CONSTRAINT "reward_programs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."role_permissions"
    ADD CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id", "permission_key");



ALTER TABLE ONLY "public"."roles"
    ADD CONSTRAINT "roles_key_key" UNIQUE ("key");



ALTER TABLE ONLY "public"."roles"
    ADD CONSTRAINT "roles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."sites"
    ADD CONSTRAINT "sites_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."sites"
    ADD CONSTRAINT "sites_location_id_key" UNIQUE ("location_id");



ALTER TABLE ONLY "public"."sites"
    ADD CONSTRAINT "sites_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."staff_members"
    ADD CONSTRAINT "staff_members_auth_user_id_key" UNIQUE ("auth_user_id");



ALTER TABLE ONLY "public"."staff_members"
    ADD CONSTRAINT "staff_members_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."staff_members"
    ADD CONSTRAINT "staff_members_username_key" UNIQUE ("username");



ALTER TABLE ONLY "public"."staff_permission_grants"
    ADD CONSTRAINT "staff_permission_grants_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."staff_role_assignments"
    ADD CONSTRAINT "staff_role_assignments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."stock_allocations"
    ADD CONSTRAINT "stock_allocations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tax_categories"
    ADD CONSTRAINT "tax_categories_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."tax_categories"
    ADD CONSTRAINT "tax_categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."tax_rates"
    ADD CONSTRAINT "tax_rates_location_id_tax_category_id_effective_excl" EXCLUDE USING "gist" ("location_id" WITH =, "tax_category_id" WITH =, "effective" WITH &&);



ALTER TABLE ONLY "public"."tax_rates"
    ADD CONSTRAINT "tax_rates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."workspaces"
    ADD CONSTRAINT "workspaces_pkey" PRIMARY KEY ("key");



CREATE INDEX "card_payment_checks_due_idx" ON "private"."card_payment_checks" USING "btree" ("next_check_at");



CREATE INDEX "customer_auth_attempts_email_idx" ON "private"."customer_auth_attempts" USING "btree" ("email_hash", "kind", "created_at");



CREATE INDEX "customer_auth_attempts_ip_idx" ON "private"."customer_auth_attempts" USING "btree" ("ip_hash", "kind", "created_at");



CREATE INDEX "device_pairing_failures_at_idx" ON "private"."device_pairing_failures" USING "btree" ("failed_at");



CREATE INDEX "login_attempts_ip_idx" ON "private"."login_attempts" USING "btree" ("ip_hash", "created_at");



CREATE INDEX "login_attempts_known_address_idx" ON "private"."login_attempts" USING "btree" ("username", "ip_hash", "created_at") WHERE "succeeded";



CREATE INDEX "login_attempts_username_idx" ON "private"."login_attempts" USING "btree" ("username", "created_at");



CREATE INDEX "order_requests_created_idx" ON "private"."order_requests" USING "btree" ("created_at");



CREATE INDEX "refund_attempts_due_idx" ON "private"."refund_attempts" USING "btree" ("next_attempt_at");



CREATE UNIQUE INDEX "staff_details_staff_number_key" ON "private"."staff_details" USING "btree" ("lower"("staff_number"));



CREATE INDEX "staff_session_families_staff_member_idx" ON "private"."staff_session_families" USING "btree" ("staff_member_id");



CREATE INDEX "staff_sessions_family_idx" ON "private"."staff_sessions" USING "btree" ("family_id");



CREATE INDEX "workspace_handoffs_family_idx" ON "private"."workspace_handoffs" USING "btree" ("family_id", "created_at");



CREATE INDEX "workspace_handoffs_workspace_idx" ON "private"."workspace_handoffs" USING "btree" ("workspace_key");



CREATE INDEX "allocation_reservations_allocation_idx" ON "public"."allocation_reservations" USING "btree" ("allocation_id");



CREATE INDEX "allocation_reservations_item_idx" ON "public"."allocation_reservations" USING "btree" ("order_item_id");



CREATE INDEX "approvals_action_idx" ON "public"."approvals" USING "btree" ("action_key");



CREATE INDEX "approvals_approver_idx" ON "public"."approvals" USING "btree" ("approver_staff_id");



CREATE INDEX "approvals_division_location_idx" ON "public"."approvals" USING "btree" ("division_location_id");



CREATE INDEX "approvals_owner_site_idx" ON "public"."approvals" USING "btree" ("owner_site_id");



CREATE INDEX "approvals_requester_idx" ON "public"."approvals" USING "btree" ("requester_staff_id");



CREATE INDEX "audit_logs_division_idx" ON "public"."audit_logs" USING "btree" ("division_id", "occurred_at" DESC);



CREATE INDEX "audit_logs_entity_idx" ON "public"."audit_logs" USING "btree" ("entity_type", "entity_id");



CREATE INDEX "audit_logs_location_idx" ON "public"."audit_logs" USING "btree" ("location_id", "occurred_at" DESC);



CREATE INDEX "audit_logs_occurred_at_idx" ON "public"."audit_logs" USING "btree" ("occurred_at" DESC);



CREATE INDEX "audit_logs_owner_site_idx" ON "public"."audit_logs" USING "btree" ("owner_site_id");



CREATE INDEX "categories_parent_idx" ON "public"."categories" USING "btree" ("parent_id");



CREATE INDEX "category_assignments_offering_idx" ON "public"."category_assignments" USING "btree" ("offering_id");



CREATE INDEX "category_assignments_sort_idx" ON "public"."category_assignments" USING "btree" ("category_id", "sort_order");



CREATE INDEX "customer_addresses_customer_idx" ON "public"."customer_addresses" USING "btree" ("customer_id");



CREATE UNIQUE INDEX "customer_addresses_one_default_idx" ON "public"."customer_addresses" USING "btree" ("customer_id") WHERE ("is_default" AND ("archived_at" IS NULL));



CREATE INDEX "customer_notes_author_idx" ON "public"."customer_notes" USING "btree" ("author_staff_id");



CREATE INDEX "customer_notes_customer_idx" ON "public"."customer_notes" USING "btree" ("customer_id", "created_at" DESC);



CREATE UNIQUE INDEX "customers_account_email_idx" ON "public"."customers" USING "btree" ("email_normalized") WHERE (("email_normalized" IS NOT NULL) AND ("auth_user_id" IS NOT NULL));



CREATE INDEX "customers_email_idx" ON "public"."customers" USING "btree" ("email_normalized");



CREATE INDEX "customers_merged_into_idx" ON "public"."customers" USING "btree" ("merged_into_id");



CREATE INDEX "customers_phone_idx" ON "public"."customers" USING "btree" ("phone_e164");



CREATE INDEX "devices_created_by_idx" ON "public"."devices" USING "btree" ("created_by");



CREATE INDEX "devices_location_idx" ON "public"."devices" USING "btree" ("location_id");



CREATE INDEX "devices_outlet_idx" ON "public"."devices" USING "btree" ("division_location_id");



CREATE INDEX "devices_owner_site_idx" ON "public"."devices" USING "btree" ("owner_site_id");



CREATE INDEX "devices_previous_hash_idx" ON "public"."devices" USING "btree" ("token_hash_previous") WHERE ("token_hash_previous" IS NOT NULL);



CREATE INDEX "devices_revoked_by_idx" ON "public"."devices" USING "btree" ("revoked_by");



CREATE INDEX "division_locations_location_idx" ON "public"."division_locations" USING "btree" ("location_id");



CREATE INDEX "division_offerings_catalogue_idx" ON "public"."division_offerings" USING "btree" ("division_id", "status") WHERE ("archived_at" IS NULL);



CREATE INDEX "division_offerings_fulfillment_division_idx" ON "public"."division_offerings" USING "btree" ("fulfillment_division_id");



CREATE INDEX "division_offerings_image_idx" ON "public"."division_offerings" USING "btree" ("image_id");



CREATE INDEX "division_offerings_product_idx" ON "public"."division_offerings" USING "btree" ("product_id");



CREATE INDEX "division_offerings_tax_category_idx" ON "public"."division_offerings" USING "btree" ("tax_category_id");



CREATE INDEX "fulfillment_groups_cancelled_report_idx" ON "public"."fulfillment_groups" USING "btree" ("division_location_id", "cancelled_at") WHERE ("status" = 'cancelled'::"public"."fulfillment_status");



CREATE INDEX "fulfillment_groups_completed_report_idx" ON "public"."fulfillment_groups" USING "btree" ("division_location_id", "completed_at") WHERE ("status" = 'completed'::"public"."fulfillment_status");



CREATE INDEX "fulfillment_groups_division_idx" ON "public"."fulfillment_groups" USING "btree" ("division_id");



CREATE INDEX "fulfillment_groups_owner_site_idx" ON "public"."fulfillment_groups" USING "btree" ("owner_site_id");



CREATE INDEX "fulfillment_groups_queue_idx" ON "public"."fulfillment_groups" USING "btree" ("division_location_id", "status", "release_at");



CREATE INDEX "fulfillment_groups_release_idx" ON "public"."fulfillment_groups" USING "btree" ("release_at") WHERE ("status" = 'held'::"public"."fulfillment_status");



CREATE INDEX "inventory_levels_variant_idx" ON "public"."inventory_levels" USING "btree" ("variant_id");



CREATE INDEX "inventory_locations_location_idx" ON "public"."inventory_locations" USING "btree" ("location_id");



CREATE UNIQUE INDEX "inventory_locations_one_default_idx" ON "public"."inventory_locations" USING "btree" ("division_location_id") WHERE "is_default";



CREATE INDEX "inventory_movements_history_idx" ON "public"."inventory_movements" USING "btree" ("inventory_location_id", "variant_id", "created_at");



CREATE INDEX "inventory_movements_order_item_idx" ON "public"."inventory_movements" USING "btree" ("order_item_id");



CREATE INDEX "inventory_movements_owner_site_idx" ON "public"."inventory_movements" USING "btree" ("owner_site_id");



CREATE INDEX "inventory_movements_variant_idx" ON "public"."inventory_movements" USING "btree" ("variant_id");



CREATE INDEX "kds_hidden_groups_hidden_by_idx" ON "public"."kds_hidden_groups" USING "btree" ("hidden_by");



CREATE INDEX "kds_hidden_groups_owner_site_idx" ON "public"."kds_hidden_groups" USING "btree" ("owner_site_id");



CREATE INDEX "kds_item_picks_device_idx" ON "public"."kds_item_picks" USING "btree" ("device_id");



CREATE INDEX "kds_item_picks_group_idx" ON "public"."kds_item_picks" USING "btree" ("fulfillment_group_id");



CREATE INDEX "kds_item_picks_owner_site_idx" ON "public"."kds_item_picks" USING "btree" ("owner_site_id");



CREATE INDEX "kds_screens_outlet_idx" ON "public"."kds_screens" USING "btree" ("division_location_id");



CREATE INDEX "kds_screens_owner_site_idx" ON "public"."kds_screens" USING "btree" ("owner_site_id");



CREATE INDEX "kitchen_alert_recipients_staff_idx" ON "public"."kitchen_alert_recipients" USING "btree" ("staff_member_id");



CREATE INDEX "modifier_groups_division_idx" ON "public"."modifier_groups" USING "btree" ("division_id");



CREATE INDEX "modifier_options_group_idx" ON "public"."modifier_options" USING "btree" ("group_id", "sort_order");



CREATE INDEX "notification_outbox_due_idx" ON "public"."notification_outbox" USING "btree" ("send_after") WHERE ("status" = 'queued'::"public"."notification_status");



CREATE INDEX "notification_outbox_group_idx" ON "public"."notification_outbox" USING "btree" ("fulfillment_group_id");



CREATE INDEX "notification_outbox_order_idx" ON "public"."notification_outbox" USING "btree" ("order_id");



CREATE INDEX "notification_outbox_pending_idx" ON "public"."notification_outbox" USING "btree" ("send_after") WHERE ("status" = ANY (ARRAY['queued'::"public"."notification_status", 'sending'::"public"."notification_status"]));



CREATE INDEX "offer_targets_category_idx" ON "public"."offer_targets" USING "btree" ("category_id");



CREATE UNIQUE INDEX "offer_targets_category_key" ON "public"."offer_targets" USING "btree" ("offer_id", "category_id");



CREATE INDEX "offer_targets_offering_idx" ON "public"."offer_targets" USING "btree" ("offering_id");



CREATE UNIQUE INDEX "offer_targets_offering_key" ON "public"."offer_targets" USING "btree" ("offer_id", "offering_id");



CREATE INDEX "offering_locations_inventory_location_idx" ON "public"."offering_locations" USING "btree" ("inventory_location_id");



CREATE INDEX "offering_locations_outlet_idx" ON "public"."offering_locations" USING "btree" ("division_location_id", "is_listed");



CREATE INDEX "offering_modifier_groups_group_idx" ON "public"."offering_modifier_groups" USING "btree" ("group_id");



CREATE INDEX "offering_prices_created_by_idx" ON "public"."offering_prices" USING "btree" ("created_by");



CREATE INDEX "offering_prices_location_idx" ON "public"."offering_prices" USING "btree" ("location_id");



CREATE INDEX "offering_prices_variant_idx" ON "public"."offering_prices" USING "btree" ("variant_id");



CREATE INDEX "offers_created_by_idx" ON "public"."offers" USING "btree" ("created_by");



CREATE INDEX "offers_division_idx" ON "public"."offers" USING "btree" ("division_id");



CREATE INDEX "order_events_group_idx" ON "public"."order_events" USING "btree" ("fulfillment_group_id", "created_at");



CREATE INDEX "order_events_order_idx" ON "public"."order_events" USING "btree" ("order_id", "created_at");



CREATE INDEX "order_events_owner_site_idx" ON "public"."order_events" USING "btree" ("owner_site_id");



CREATE INDEX "order_item_modifiers_group_idx" ON "public"."order_item_modifiers" USING "btree" ("modifier_group_id");



CREATE INDEX "order_item_modifiers_option_idx" ON "public"."order_item_modifiers" USING "btree" ("modifier_option_id");



CREATE INDEX "order_item_modifiers_owner_site_idx" ON "public"."order_item_modifiers" USING "btree" ("owner_site_id");



CREATE INDEX "order_item_removals_group_idx" ON "public"."order_item_removals" USING "btree" ("fulfillment_group_id");



CREATE INDEX "order_item_removals_item_idx" ON "public"."order_item_removals" USING "btree" ("order_item_id");



CREATE INDEX "order_item_removals_order_idx" ON "public"."order_item_removals" USING "btree" ("order_id");



CREATE INDEX "order_item_removals_owner_site_idx" ON "public"."order_item_removals" USING "btree" ("owner_site_id");



CREATE INDEX "order_item_removals_staff_idx" ON "public"."order_item_removals" USING "btree" ("staff_id");



CREATE INDEX "order_items_division_idx" ON "public"."order_items" USING "btree" ("division_id");



CREATE INDEX "order_items_offering_idx" ON "public"."order_items" USING "btree" ("offering_id");



CREATE INDEX "order_items_offering_price_idx" ON "public"."order_items" USING "btree" ("offering_price_id");



CREATE INDEX "order_items_owner_site_idx" ON "public"."order_items" USING "btree" ("owner_site_id");



CREATE INDEX "order_items_prep_station_idx" ON "public"."order_items" USING "btree" ("prep_station_id");



CREATE INDEX "order_items_product_idx" ON "public"."order_items" USING "btree" ("product_id");



CREATE INDEX "order_items_variant_idx" ON "public"."order_items" USING "btree" ("variant_id");



CREATE INDEX "order_savings_code_idx" ON "public"."order_savings" USING "btree" ("promo_code_id");



CREATE INDEX "order_savings_division_idx" ON "public"."order_savings" USING "btree" ("division_id");



CREATE INDEX "order_savings_owner_site_idx" ON "public"."order_savings" USING "btree" ("owner_site_id");



CREATE INDEX "orders_assisted_by_idx" ON "public"."orders" USING "btree" ("assisted_by_staff_id");



CREATE INDEX "orders_customer_idx" ON "public"."orders" USING "btree" ("customer_id", "placed_at" DESC);



CREATE INDEX "orders_location_placed_idx" ON "public"."orders" USING "btree" ("location_id", "placed_at" DESC);



CREATE INDEX "orders_online_customer_recent_idx" ON "public"."orders" USING "btree" ("customer_id", "placed_at") WHERE (("channel" = 'online'::"public"."order_channel") AND ("customer_id" IS NOT NULL));



CREATE INDEX "orders_online_email_recent_idx" ON "public"."orders" USING "btree" ("lower"("contact_email"), "placed_at") WHERE (("channel" = 'online'::"public"."order_channel") AND ("contact_email" IS NOT NULL));



CREATE INDEX "orders_online_phone_recent_idx" ON "public"."orders" USING "btree" ("contact_phone_e164", "placed_at") WHERE (("channel" = 'online'::"public"."order_channel") AND ("contact_phone_e164" IS NOT NULL));



CREATE INDEX "orders_owner_site_idx" ON "public"."orders" USING "btree" ("owner_site_id");



CREATE INDEX "orders_pos_cashier_recent_idx" ON "public"."orders" USING "btree" ("assisted_by_staff_id", "placed_at") WHERE (("channel" = 'pos'::"public"."order_channel") AND ("assisted_by_staff_id" IS NOT NULL));



CREATE INDEX "orders_pos_device_idx" ON "public"."orders" USING "btree" ("pos_device_id");



CREATE INDEX "orders_related_idx" ON "public"."orders" USING "btree" ("related_order_id");



CREATE INDEX "orders_unpaid_idx" ON "public"."orders" USING "btree" ("location_id", "payment_status") WHERE ("payment_status" = ANY (ARRAY['unpaid'::"public"."order_payment_status", 'pending'::"public"."order_payment_status"]));



CREATE INDEX "outlet_availability_offering_idx" ON "public"."outlet_availability" USING "btree" ("offering_id");



CREATE INDEX "outlet_availability_owner_site_idx" ON "public"."outlet_availability" USING "btree" ("owner_site_id");



CREATE INDEX "outlet_availability_variant_idx" ON "public"."outlet_availability" USING "btree" ("variant_id");



CREATE INDEX "payment_disputes_order_idx" ON "public"."payment_disputes" USING "btree" ("order_id");



CREATE INDEX "payment_disputes_payment_idx" ON "public"."payment_disputes" USING "btree" ("payment_id");



CREATE INDEX "payment_events_order_idx" ON "public"."payment_events" USING "btree" ("order_id");



CREATE INDEX "payment_events_payment_idx" ON "public"."payment_events" USING "btree" ("payment_id");



CREATE INDEX "payments_collected_by_idx" ON "public"."payments" USING "btree" ("collected_by_staff_id");



CREATE INDEX "payments_device_idx" ON "public"."payments" USING "btree" ("collected_on_device_id");



CREATE UNIQUE INDEX "payments_one_pending_online_idx" ON "public"."payments" USING "btree" ("order_id") WHERE (("status" = 'pending'::"public"."payment_status") AND ("method" = 'card_online'::"public"."payment_method"));



CREATE INDEX "payments_order_idx" ON "public"."payments" USING "btree" ("order_id");



CREATE INDEX "payments_owner_site_idx" ON "public"."payments" USING "btree" ("owner_site_id");



CREATE UNIQUE INDEX "prep_stations_one_default_idx" ON "public"."prep_stations" USING "btree" ("division_location_id") WHERE "is_default";



CREATE INDEX "product_images_product_idx" ON "public"."product_images" USING "btree" ("product_id", "sort_order");



CREATE INDEX "product_images_variant_idx" ON "public"."product_images" USING "btree" ("variant_id");



CREATE UNIQUE INDEX "product_variants_barcode_idx" ON "public"."product_variants" USING "btree" ("barcode") WHERE ("barcode" IS NOT NULL);



CREATE UNIQUE INDEX "product_variants_name_idx" ON "public"."product_variants" USING "btree" ("product_id", "lower"("name")) WHERE ("archived_at" IS NULL);



CREATE INDEX "product_variants_product_idx" ON "public"."product_variants" USING "btree" ("product_id");



CREATE INDEX "products_created_by_division_idx" ON "public"."products" USING "btree" ("created_by_division_id");



CREATE INDEX "products_search_idx" ON "public"."products" USING "gin" ("to_tsvector"('"simple"'::"regconfig", (("name" || ' '::"text") || COALESCE("brand", ''::"text"))));



CREATE INDEX "promo_banners_category_idx" ON "public"."promo_banners" USING "btree" ("link_category_id");



CREATE INDEX "promo_banners_created_by_idx" ON "public"."promo_banners" USING "btree" ("created_by");



CREATE INDEX "promo_banners_division_idx" ON "public"."promo_banners" USING "btree" ("division_id", "sort_order");



CREATE INDEX "promo_banners_offering_idx" ON "public"."promo_banners" USING "btree" ("link_offering_id");



CREATE INDEX "promo_codes_created_by_idx" ON "public"."promo_codes" USING "btree" ("created_by");



CREATE INDEX "promo_codes_division_idx" ON "public"."promo_codes" USING "btree" ("division_id");



CREATE INDEX "refunds_group_idx" ON "public"."refunds" USING "btree" ("fulfillment_group_id");



CREATE INDEX "refunds_open_idx" ON "public"."refunds" USING "btree" ("status") WHERE ("status" = ANY (ARRAY['requested'::"public"."refund_status", 'sent'::"public"."refund_status", 'failed'::"public"."refund_status"]));



CREATE INDEX "refunds_order_idx" ON "public"."refunds" USING "btree" ("order_id");



CREATE INDEX "refunds_owner_site_idx" ON "public"."refunds" USING "btree" ("owner_site_id");



CREATE INDEX "refunds_payment_idx" ON "public"."refunds" USING "btree" ("payment_id");



CREATE INDEX "refunds_requested_by_idx" ON "public"."refunds" USING "btree" ("requested_by_staff_id");



CREATE INDEX "refunds_settled_report_idx" ON "public"."refunds" USING "btree" ("settled_at") WHERE ("status" = 'succeeded'::"public"."refund_status");



CREATE INDEX "review_flags_entity_idx" ON "public"."review_flags" USING "btree" ("entity", "entity_id");



CREATE INDEX "review_flags_open_idx" ON "public"."review_flags" USING "btree" ("created_at") WHERE ("resolved_at" IS NULL);



CREATE INDEX "review_flags_resolved_by_idx" ON "public"."review_flags" USING "btree" ("resolved_by_staff_id");



CREATE INDEX "review_flags_site_idx" ON "public"."review_flags" USING "btree" ("site_id");



CREATE INDEX "reward_ledger_customer_idx" ON "public"."reward_ledger" USING "btree" ("customer_id", "division_id", "created_at");



CREATE INDEX "reward_ledger_division_idx" ON "public"."reward_ledger" USING "btree" ("division_id");



CREATE INDEX "reward_ledger_group_idx" ON "public"."reward_ledger" USING "btree" ("fulfillment_group_id");



CREATE UNIQUE INDEX "reward_ledger_one_earn" ON "public"."reward_ledger" USING "btree" ("fulfillment_group_id") WHERE ("kind" = 'earn'::"text");



CREATE UNIQUE INDEX "reward_ledger_one_redeem" ON "public"."reward_ledger" USING "btree" ("order_id") WHERE ("kind" = 'redeem'::"text");



CREATE UNIQUE INDEX "reward_ledger_one_return" ON "public"."reward_ledger" USING "btree" ("order_id") WHERE ("kind" = 'return'::"text");



CREATE UNIQUE INDEX "reward_ledger_one_reverse" ON "public"."reward_ledger" USING "btree" ("refund_id", "division_id") WHERE ("kind" = 'reverse'::"text");



CREATE INDEX "reward_ledger_order_idx" ON "public"."reward_ledger" USING "btree" ("order_id");



CREATE INDEX "reward_ledger_owner_site_idx" ON "public"."reward_ledger" USING "btree" ("owner_site_id");



CREATE INDEX "reward_ledger_refund_idx" ON "public"."reward_ledger" USING "btree" ("refund_id");



CREATE INDEX "reward_ledger_staff_idx" ON "public"."reward_ledger" USING "btree" ("staff_id");



CREATE INDEX "reward_programs_updated_by_idx" ON "public"."reward_programs" USING "btree" ("updated_by");



CREATE INDEX "role_permissions_permission_idx" ON "public"."role_permissions" USING "btree" ("permission_key");



CREATE UNIQUE INDEX "roles_live_name_idx" ON "public"."roles" USING "btree" ("lower"("name")) WHERE ("archived_at" IS NULL);



CREATE INDEX "staff_members_default_division_idx" ON "public"."staff_members" USING "btree" ("default_division_id");



CREATE INDEX "staff_members_default_location_idx" ON "public"."staff_members" USING "btree" ("default_location_id");



CREATE INDEX "staff_members_default_workspace_idx" ON "public"."staff_members" USING "btree" ("default_workspace_key");



CREATE INDEX "staff_permission_grants_added_with_idx" ON "public"."staff_permission_grants" USING "btree" ("added_with");



CREATE INDEX "staff_permission_grants_division_idx" ON "public"."staff_permission_grants" USING "btree" ("division_id");



CREATE INDEX "staff_permission_grants_granted_by_idx" ON "public"."staff_permission_grants" USING "btree" ("granted_by");



CREATE INDEX "staff_permission_grants_location_idx" ON "public"."staff_permission_grants" USING "btree" ("location_id");



CREATE INDEX "staff_permission_grants_permission_idx" ON "public"."staff_permission_grants" USING "btree" ("permission_key");



CREATE INDEX "staff_permission_grants_revoked_by_idx" ON "public"."staff_permission_grants" USING "btree" ("revoked_by");



CREATE INDEX "staff_permission_grants_staff_member_idx" ON "public"."staff_permission_grants" USING "btree" ("staff_member_id");



CREATE UNIQUE INDEX "staff_role_assignments_active_idx" ON "public"."staff_role_assignments" USING "btree" ("staff_member_id", "role_id", "division_id", "location_id") NULLS NOT DISTINCT WHERE ("revoked_at" IS NULL);



CREATE INDEX "staff_role_assignments_division_idx" ON "public"."staff_role_assignments" USING "btree" ("division_id");



CREATE INDEX "staff_role_assignments_granted_by_idx" ON "public"."staff_role_assignments" USING "btree" ("granted_by");



CREATE INDEX "staff_role_assignments_location_idx" ON "public"."staff_role_assignments" USING "btree" ("location_id");



CREATE INDEX "staff_role_assignments_revoked_by_idx" ON "public"."staff_role_assignments" USING "btree" ("revoked_by");



CREATE INDEX "staff_role_assignments_role_idx" ON "public"."staff_role_assignments" USING "btree" ("role_id");



CREATE INDEX "staff_role_assignments_staff_member_idx" ON "public"."staff_role_assignments" USING "btree" ("staff_member_id");



CREATE INDEX "stock_allocations_offering_idx" ON "public"."stock_allocations" USING "btree" ("offering_id");



CREATE INDEX "stock_allocations_owner_site_idx" ON "public"."stock_allocations" USING "btree" ("owner_site_id");



CREATE INDEX "stock_allocations_site_idx" ON "public"."stock_allocations" USING "btree" ("site_id");



CREATE INDEX "stock_allocations_variant_idx" ON "public"."stock_allocations" USING "btree" ("variant_id");



CREATE INDEX "tax_rates_category_idx" ON "public"."tax_rates" USING "btree" ("tax_category_id");



CREATE OR REPLACE TRIGGER "staff_details_touch" BEFORE UPDATE ON "private"."staff_details" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "allocation_reservations_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."allocation_reservations" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "approvals_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."approvals" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "approvals_protect" BEFORE UPDATE ON "public"."approvals" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('action_key', 'target_type', 'target_id', 'division_location_id', 'requested_by_session', 'requester_staff_id', 'approver_staff_id', 'method', 'reason', 'created_at', 'expires_at');



CREATE OR REPLACE TRIGGER "audit_logs_append_only" BEFORE DELETE OR UPDATE ON "public"."audit_logs" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "audit_logs_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."audit_logs" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "categories_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."categories" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "categories_protect" BEFORE UPDATE ON "public"."categories" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('division_id');



CREATE OR REPLACE TRIGGER "categories_same_division" BEFORE INSERT OR UPDATE OF "parent_id" ON "public"."categories" FOR EACH ROW EXECUTE FUNCTION "private"."check_same_division"();



CREATE OR REPLACE TRIGGER "categories_touch" BEFORE UPDATE ON "public"."categories" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "category_assignments_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."category_assignments" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "category_assignments_same_division" BEFORE INSERT OR UPDATE ON "public"."category_assignments" FOR EACH ROW EXECUTE FUNCTION "private"."check_same_division"();



CREATE OR REPLACE TRIGGER "customer_addresses_clear_point" BEFORE UPDATE ON "public"."customer_addresses" FOR EACH ROW EXECUTE FUNCTION "private"."clear_address_point"();



CREATE OR REPLACE TRIGGER "customer_addresses_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."customer_addresses" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "customer_addresses_protect" BEFORE UPDATE ON "public"."customer_addresses" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('customer_id');



CREATE OR REPLACE TRIGGER "customer_addresses_touch" BEFORE UPDATE ON "public"."customer_addresses" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "customer_notes_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."customer_notes" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "customers_check_auth_user" BEFORE INSERT OR UPDATE OF "auth_user_id" ON "public"."customers" FOR EACH ROW EXECUTE FUNCTION "private"."check_customer_auth_user"();



CREATE OR REPLACE TRIGGER "customers_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."customers" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "customers_link_guest" BEFORE INSERT ON "public"."customers" FOR EACH ROW EXECUTE FUNCTION "private"."link_new_guest_row"();



CREATE OR REPLACE TRIGGER "customers_touch" BEFORE UPDATE ON "public"."customers" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "delivery_fee_tiers_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."delivery_fee_tiers" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "devices_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."devices" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "devices_touch" BEFORE UPDATE ON "public"."devices" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "division_location_hours_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."division_location_hours" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "division_location_hours_touch" BEFORE UPDATE ON "public"."division_location_hours" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "division_location_special_hours_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."division_location_special_hours" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "division_location_special_hours_touch" BEFORE UPDATE ON "public"."division_location_special_hours" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "division_locations_add_offerings" AFTER INSERT ON "public"."division_locations" FOR EACH ROW EXECUTE FUNCTION "private"."add_outlet_offerings"();



CREATE OR REPLACE TRIGGER "division_locations_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."division_locations" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "division_locations_protect" BEFORE UPDATE ON "public"."division_locations" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('division_id', 'location_id');



CREATE OR REPLACE TRIGGER "division_locations_touch" BEFORE UPDATE ON "public"."division_locations" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "division_offerings_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."division_offerings" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "division_offerings_list" AFTER INSERT ON "public"."division_offerings" FOR EACH ROW EXECUTE FUNCTION "private"."list_new_offering"();



CREATE OR REPLACE TRIGGER "division_offerings_prepare" BEFORE INSERT OR UPDATE OF "image_id", "fulfillment_division_id" ON "public"."division_offerings" FOR EACH ROW EXECUTE FUNCTION "private"."prepare_offering"();



CREATE OR REPLACE TRIGGER "division_offerings_protect" BEFORE UPDATE ON "public"."division_offerings" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('division_id', 'product_id');



CREATE CONSTRAINT TRIGGER "division_offerings_sellable" AFTER INSERT OR UPDATE ON "public"."division_offerings" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "private"."check_offering_sellable"();



CREATE CONSTRAINT TRIGGER "division_offerings_stock" AFTER INSERT OR UPDATE ON "public"."division_offerings" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "private"."check_offering_stock"();



CREATE OR REPLACE TRIGGER "division_offerings_touch" BEFORE UPDATE ON "public"."division_offerings" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "division_offerings_track_stock" AFTER INSERT OR UPDATE OF "inventory_mode" ON "public"."division_offerings" FOR EACH ROW EXECUTE FUNCTION "private"."track_offering_stock"();



CREATE OR REPLACE TRIGGER "divisions_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."divisions" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "divisions_reward_program" AFTER INSERT ON "public"."divisions" FOR EACH ROW EXECUTE FUNCTION "private"."create_reward_program"();



CREATE OR REPLACE TRIGGER "divisions_touch" BEFORE UPDATE ON "public"."divisions" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "fulfillment_groups_check_outlet" BEFORE INSERT ON "public"."fulfillment_groups" FOR EACH ROW EXECUTE FUNCTION "private"."check_group_outlet"();



CREATE OR REPLACE TRIGGER "fulfillment_groups_earn_points" AFTER UPDATE OF "status" ON "public"."fulfillment_groups" FOR EACH ROW WHEN ((("new"."status" = 'completed'::"public"."fulfillment_status") AND ("old"."status" <> 'completed'::"public"."fulfillment_status"))) EXECUTE FUNCTION "private"."earn_reward_points"();



CREATE OR REPLACE TRIGGER "fulfillment_groups_mutable" BEFORE UPDATE ON "public"."fulfillment_groups" FOR EACH ROW EXECUTE FUNCTION "private"."enforce_mutable_columns"();



CREATE OR REPLACE TRIGGER "fulfillment_groups_no_delete" BEFORE DELETE ON "public"."fulfillment_groups" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "fulfillment_groups_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."fulfillment_groups" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "fulfillment_groups_return_points" AFTER UPDATE OF "status" ON "public"."fulfillment_groups" FOR EACH ROW WHEN ((("new"."status" = 'cancelled'::"public"."fulfillment_status") AND ("old"."status" <> 'cancelled'::"public"."fulfillment_status"))) EXECUTE FUNCTION "private"."return_reward_points"();



CREATE CONSTRAINT TRIGGER "fulfillment_groups_totals" AFTER INSERT ON "public"."fulfillment_groups" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "private"."check_order_totals"();



CREATE OR REPLACE TRIGGER "fulfillment_groups_touch" BEFORE UPDATE ON "public"."fulfillment_groups" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "inventory_locations_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."inventory_locations" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "inventory_locations_protect" BEFORE UPDATE ON "public"."inventory_locations" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('division_location_id', 'location_id');



CREATE OR REPLACE TRIGGER "inventory_locations_site" BEFORE INSERT ON "public"."inventory_locations" FOR EACH ROW EXECUTE FUNCTION "private"."set_inventory_location_site"();



CREATE OR REPLACE TRIGGER "inventory_locations_touch" BEFORE UPDATE ON "public"."inventory_locations" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "inventory_movements_append_only" BEFORE DELETE OR UPDATE ON "public"."inventory_movements" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "inventory_movements_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."inventory_movements" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "kds_hidden_groups_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."kds_hidden_groups" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "kds_item_picks_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."kds_item_picks" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "kds_screens_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."kds_screens" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "kds_screens_touch" BEFORE UPDATE ON "public"."kds_screens" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "kitchen_alert_recipients_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."kitchen_alert_recipients" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "kitchen_offering_settings_check" BEFORE INSERT ON "public"."kitchen_offering_settings" FOR EACH ROW EXECUTE FUNCTION "private"."check_kitchen_offering"();



CREATE OR REPLACE TRIGGER "kitchen_offering_settings_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."kitchen_offering_settings" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "kitchen_offering_settings_touch" BEFORE UPDATE ON "public"."kitchen_offering_settings" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "locations_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."locations" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "locations_touch" BEFORE UPDATE ON "public"."locations" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "locations_validate_timezone" BEFORE INSERT OR UPDATE OF "timezone" ON "public"."locations" FOR EACH ROW EXECUTE FUNCTION "private"."validate_timezone"();



CREATE OR REPLACE TRIGGER "modifier_groups_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."modifier_groups" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "modifier_groups_protect" BEFORE UPDATE ON "public"."modifier_groups" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('division_id');



CREATE OR REPLACE TRIGGER "modifier_groups_touch" BEFORE UPDATE ON "public"."modifier_groups" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "modifier_options_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."modifier_options" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "modifier_options_protect" BEFORE UPDATE ON "public"."modifier_options" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('group_id');



CREATE OR REPLACE TRIGGER "modifier_options_touch" BEFORE UPDATE ON "public"."modifier_options" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "notification_outbox_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."notification_outbox" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "notification_outbox_mutable" BEFORE UPDATE ON "public"."notification_outbox" FOR EACH ROW EXECUTE FUNCTION "private"."enforce_mutable_columns"();



CREATE OR REPLACE TRIGGER "offer_targets_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."offer_targets" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "offering_locations_check_outlet" BEFORE INSERT ON "public"."offering_locations" FOR EACH ROW EXECUTE FUNCTION "private"."check_offering_outlet"();



CREATE OR REPLACE TRIGGER "offering_locations_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."offering_locations" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "offering_locations_protect" BEFORE UPDATE ON "public"."offering_locations" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('offering_id', 'division_location_id');



CREATE CONSTRAINT TRIGGER "offering_locations_sellable" AFTER INSERT OR UPDATE ON "public"."offering_locations" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "private"."check_offering_sellable"();



CREATE OR REPLACE TRIGGER "offering_locations_stock" BEFORE INSERT OR UPDATE OF "inventory_location_id" ON "public"."offering_locations" FOR EACH ROW EXECUTE FUNCTION "private"."prepare_offering_stock"();



CREATE CONSTRAINT TRIGGER "offering_locations_stock_check" AFTER INSERT OR UPDATE ON "public"."offering_locations" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "private"."check_offering_stock"();



CREATE OR REPLACE TRIGGER "offering_locations_touch" BEFORE UPDATE ON "public"."offering_locations" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "offering_modifier_groups_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."offering_modifier_groups" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "offering_modifier_groups_same_division" BEFORE INSERT OR UPDATE ON "public"."offering_modifier_groups" FOR EACH ROW EXECUTE FUNCTION "private"."check_same_division"();



CREATE OR REPLACE TRIGGER "offering_prices_check" BEFORE INSERT OR UPDATE ON "public"."offering_prices" FOR EACH ROW EXECUTE FUNCTION "private"."check_offering_price"();



CREATE OR REPLACE TRIGGER "offering_prices_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."offering_prices" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "offering_prices_no_delete" BEFORE DELETE ON "public"."offering_prices" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "offering_prices_protect" BEFORE UPDATE ON "public"."offering_prices" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('id', 'offering_id', 'variant_id', 'location_id', 'price_cents', 'compare_at_cents', 'currency', 'created_by', 'created_at');



CREATE CONSTRAINT TRIGGER "offering_prices_sellable" AFTER INSERT OR UPDATE ON "public"."offering_prices" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "private"."check_offering_sellable"();



CREATE OR REPLACE TRIGGER "offers_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."offers" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "order_events_immutable" BEFORE DELETE OR UPDATE ON "public"."order_events" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "order_events_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."order_events" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "order_item_modifiers_immutable" BEFORE DELETE OR UPDATE ON "public"."order_item_modifiers" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "order_item_modifiers_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."order_item_modifiers" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "order_item_removals_append_only" BEFORE DELETE OR UPDATE ON "public"."order_item_removals" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "order_item_removals_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."order_item_removals" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "order_items_check_division" BEFORE INSERT ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "private"."check_item_division"();



CREATE OR REPLACE TRIGGER "order_items_immutable" BEFORE DELETE OR UPDATE ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "order_items_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."order_items" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "order_savings_append_only" BEFORE DELETE OR UPDATE ON "public"."order_savings" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "order_savings_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."order_savings" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "orders_mutable" BEFORE UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."enforce_mutable_columns"();



CREATE OR REPLACE TRIGGER "orders_no_delete" BEFORE DELETE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "orders_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "orders_pos_terminal" BEFORE INSERT ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."stamp_pos_terminal"();



CREATE OR REPLACE TRIGGER "orders_rate_limit" BEFORE INSERT ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."limit_order_rate"();



CREATE OR REPLACE TRIGGER "orders_reject_blocked" BEFORE INSERT ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."reject_blocked_online_order"();



CREATE CONSTRAINT TRIGGER "orders_totals" AFTER INSERT ON "public"."orders" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "private"."check_order_totals"();



CREATE OR REPLACE TRIGGER "orders_touch" BEFORE UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "outlet_availability_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."outlet_availability" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "outlet_availability_touch" BEFORE UPDATE ON "public"."outlet_availability" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "payment_disputes_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."payment_disputes" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "payment_disputes_mutable" BEFORE UPDATE ON "public"."payment_disputes" FOR EACH ROW EXECUTE FUNCTION "private"."enforce_mutable_columns"();



CREATE OR REPLACE TRIGGER "payment_disputes_no_delete" BEFORE DELETE ON "public"."payment_disputes" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "payment_disputes_touch" BEFORE UPDATE ON "public"."payment_disputes" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "payment_events_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."payment_events" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "payment_events_immutable" BEFORE DELETE OR UPDATE ON "public"."payment_events" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "payments_card_closed" AFTER UPDATE OF "status" ON "public"."payments" FOR EACH ROW EXECUTE FUNCTION "private"."card_payment_closed"();



CREATE OR REPLACE TRIGGER "payments_mutable" BEFORE UPDATE ON "public"."payments" FOR EACH ROW EXECUTE FUNCTION "private"."enforce_mutable_columns"();



CREATE OR REPLACE TRIGGER "payments_no_delete" BEFORE DELETE ON "public"."payments" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "payments_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."payments" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "payments_pos_terminal" BEFORE INSERT ON "public"."payments" FOR EACH ROW EXECUTE FUNCTION "private"."stamp_pos_terminal"();



CREATE OR REPLACE TRIGGER "payments_touch" BEFORE UPDATE ON "public"."payments" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "permissions_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."permissions" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "platform_settings_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."platform_settings" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "platform_settings_touch" BEFORE UPDATE ON "public"."platform_settings" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "prep_stations_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."prep_stations" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "prep_stations_touch" BEFORE UPDATE ON "public"."prep_stations" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "product_images_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."product_images" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "product_images_variant_check" BEFORE INSERT OR UPDATE OF "variant_id", "product_id" ON "public"."product_images" FOR EACH ROW EXECUTE FUNCTION "private"."product_image_variant_check"();



CREATE CONSTRAINT TRIGGER "product_variants_check_variants" AFTER INSERT OR DELETE OR UPDATE ON "public"."product_variants" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "private"."check_product_variants"();



CREATE OR REPLACE TRIGGER "product_variants_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."product_variants" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "product_variants_protect" BEFORE UPDATE ON "public"."product_variants" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('product_id');



CREATE CONSTRAINT TRIGGER "product_variants_sellable" AFTER INSERT OR UPDATE ON "public"."product_variants" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "private"."check_offering_sellable"();



CREATE OR REPLACE TRIGGER "product_variants_touch" BEFORE UPDATE ON "public"."product_variants" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE CONSTRAINT TRIGGER "products_check_variants" AFTER INSERT ON "public"."products" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "private"."check_product_variants"();



CREATE OR REPLACE TRIGGER "products_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."products" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "products_touch" BEFORE UPDATE ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "profiles_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."profiles" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "profiles_touch" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "promo_banners_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."promo_banners" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "promo_codes_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."promo_codes" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "refunds_mutable" BEFORE UPDATE ON "public"."refunds" FOR EACH ROW EXECUTE FUNCTION "private"."enforce_mutable_columns"();



CREATE OR REPLACE TRIGGER "refunds_no_delete" BEFORE DELETE ON "public"."refunds" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "refunds_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."refunds" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "refunds_reverse_points" AFTER INSERT OR UPDATE OF "status" ON "public"."refunds" FOR EACH ROW WHEN (("new"."status" = 'succeeded'::"public"."refund_status")) EXECUTE FUNCTION "private"."reverse_reward_points"();



CREATE CONSTRAINT TRIGGER "refunds_total" AFTER INSERT OR UPDATE ON "public"."refunds" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "private"."check_refund_total"();



CREATE OR REPLACE TRIGGER "refunds_touch" BEFORE UPDATE ON "public"."refunds" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "review_flags_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."review_flags" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "reward_ledger_append_only" BEFORE DELETE OR UPDATE ON "public"."reward_ledger" FOR EACH ROW EXECUTE FUNCTION "private"."reject_change"();



CREATE OR REPLACE TRIGGER "reward_ledger_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."reward_ledger" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "reward_programs_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."reward_programs" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "role_permissions_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."role_permissions" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "roles_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."roles" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "roles_touch" BEFORE UPDATE ON "public"."roles" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "sites_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."sites" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "sites_touch" BEFORE UPDATE ON "public"."sites" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "staff_members_check_auth_user" BEFORE INSERT ON "public"."staff_members" FOR EACH ROW EXECUTE FUNCTION "private"."check_staff_auth_user"();



CREATE OR REPLACE TRIGGER "staff_members_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."staff_members" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "staff_members_end_families" AFTER UPDATE OF "status" ON "public"."staff_members" FOR EACH ROW WHEN ((("new"."status" = ANY (ARRAY['suspended'::"public"."staff_status", 'deactivated'::"public"."staff_status"])) AND ("old"."status" IS DISTINCT FROM "new"."status"))) EXECUTE FUNCTION "private"."end_families_on_status_change"();



CREATE OR REPLACE TRIGGER "staff_members_protect" BEFORE UPDATE ON "public"."staff_members" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('auth_user_id');



CREATE OR REPLACE TRIGGER "staff_members_touch" BEFORE UPDATE ON "public"."staff_members" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "staff_permission_grants_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."staff_permission_grants" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "staff_permission_grants_protect" BEFORE UPDATE ON "public"."staff_permission_grants" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('staff_member_id', 'permission_key', 'division_id', 'location_id', 'granted_by', 'reason', 'expires_at', 'created_at');



CREATE OR REPLACE TRIGGER "staff_role_assignments_check_scope" BEFORE INSERT ON "public"."staff_role_assignments" FOR EACH ROW EXECUTE FUNCTION "private"."check_assignment_scope"();



CREATE OR REPLACE TRIGGER "staff_role_assignments_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."staff_role_assignments" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "staff_role_assignments_protect" BEFORE UPDATE ON "public"."staff_role_assignments" FOR EACH ROW EXECUTE FUNCTION "private"."protect_columns"('staff_member_id', 'role_id', 'division_id', 'location_id', 'granted_by', 'created_at');



CREATE OR REPLACE TRIGGER "stock_allocations_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."stock_allocations" FOR EACH ROW EXECUTE FUNCTION "private"."assert_owner"();



CREATE OR REPLACE TRIGGER "tax_categories_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."tax_categories" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "tax_categories_touch" BEFORE UPDATE ON "public"."tax_categories" FOR EACH ROW EXECUTE FUNCTION "private"."touch_updated_at"();



CREATE OR REPLACE TRIGGER "tax_rates_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."tax_rates" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



CREATE OR REPLACE TRIGGER "workspaces_check_permissions" BEFORE INSERT OR UPDATE ON "public"."workspaces" FOR EACH ROW EXECUTE FUNCTION "private"."check_workspace_permissions"();



CREATE OR REPLACE TRIGGER "workspaces_cloud_owner" BEFORE INSERT OR DELETE OR UPDATE ON "public"."workspaces" FOR EACH STATEMENT EXECUTE FUNCTION "private"."assert_cloud_owner"();



ALTER TABLE ONLY "private"."card_payment_checks"
    ADD CONSTRAINT "card_payment_checks_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id");



ALTER TABLE ONLY "private"."deployment"
    ADD CONSTRAINT "deployment_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "private"."device_pairing_codes"
    ADD CONSTRAINT "device_pairing_codes_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "private"."fulfillment_transitions"
    ADD CONSTRAINT "fulfillment_transitions_permission_fkey" FOREIGN KEY ("permission") REFERENCES "public"."permissions"("key");



ALTER TABLE ONLY "private"."order_counters"
    ADD CONSTRAINT "order_counters_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id");



ALTER TABLE ONLY "private"."refund_attempts"
    ADD CONSTRAINT "refund_attempts_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "public"."refunds"("id");



ALTER TABLE ONLY "private"."staff_details"
    ADD CONSTRAINT "staff_details_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "public"."staff_members"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "private"."staff_session_families"
    ADD CONSTRAINT "staff_session_families_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "private"."staff_sessions"
    ADD CONSTRAINT "staff_sessions_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "private"."staff_session_families"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "private"."staff_sessions"
    ADD CONSTRAINT "staff_sessions_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "auth"."sessions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "private"."workspace_handoffs"
    ADD CONSTRAINT "workspace_handoffs_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "private"."staff_session_families"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "private"."workspace_handoffs"
    ADD CONSTRAINT "workspace_handoffs_workspace_key_fkey" FOREIGN KEY ("workspace_key") REFERENCES "public"."workspaces"("key");



ALTER TABLE ONLY "public"."allocation_reservations"
    ADD CONSTRAINT "allocation_reservations_allocation_id_fkey" FOREIGN KEY ("allocation_id") REFERENCES "public"."stock_allocations"("id");



ALTER TABLE ONLY "public"."allocation_reservations"
    ADD CONSTRAINT "allocation_reservations_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id");



ALTER TABLE ONLY "public"."approvals"
    ADD CONSTRAINT "approvals_action_key_fkey" FOREIGN KEY ("action_key") REFERENCES "public"."permissions"("key");



ALTER TABLE ONLY "public"."approvals"
    ADD CONSTRAINT "approvals_approver_staff_id_fkey" FOREIGN KEY ("approver_staff_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."approvals"
    ADD CONSTRAINT "approvals_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id");



ALTER TABLE ONLY "public"."approvals"
    ADD CONSTRAINT "approvals_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."approvals"
    ADD CONSTRAINT "approvals_requester_staff_id_fkey" FOREIGN KEY ("requester_staff_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."categories"
    ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id");



ALTER TABLE ONLY "public"."category_assignments"
    ADD CONSTRAINT "category_assignments_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."category_assignments"
    ADD CONSTRAINT "category_assignments_offering_id_fkey" FOREIGN KEY ("offering_id") REFERENCES "public"."division_offerings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."customer_addresses"
    ADD CONSTRAINT "customer_addresses_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."customer_notes"
    ADD CONSTRAINT "customer_notes_author_staff_id_fkey" FOREIGN KEY ("author_staff_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."customer_notes"
    ADD CONSTRAINT "customer_notes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id");



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_auth_user_id_fkey" FOREIGN KEY ("auth_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."customers"
    ADD CONSTRAINT "customers_merged_into_id_fkey" FOREIGN KEY ("merged_into_id") REFERENCES "public"."customers"("id");



ALTER TABLE ONLY "public"."delivery_fee_tiers"
    ADD CONSTRAINT "delivery_fee_tiers_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."devices"
    ADD CONSTRAINT "devices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."devices"
    ADD CONSTRAINT "devices_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id");



ALTER TABLE ONLY "public"."devices"
    ADD CONSTRAINT "devices_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id");



ALTER TABLE ONLY "public"."devices"
    ADD CONSTRAINT "devices_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."devices"
    ADD CONSTRAINT "devices_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."division_location_hours"
    ADD CONSTRAINT "division_location_hours_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."division_location_special_hours"
    ADD CONSTRAINT "division_location_special_hours_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."division_locations"
    ADD CONSTRAINT "division_locations_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."division_locations"
    ADD CONSTRAINT "division_locations_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id");



ALTER TABLE ONLY "public"."division_offerings"
    ADD CONSTRAINT "division_offerings_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."division_offerings"
    ADD CONSTRAINT "division_offerings_fulfillment_division_id_fkey" FOREIGN KEY ("fulfillment_division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."division_offerings"
    ADD CONSTRAINT "division_offerings_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "public"."product_images"("id");



ALTER TABLE ONLY "public"."division_offerings"
    ADD CONSTRAINT "division_offerings_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id");



ALTER TABLE ONLY "public"."division_offerings"
    ADD CONSTRAINT "division_offerings_tax_category_id_fkey" FOREIGN KEY ("tax_category_id") REFERENCES "public"."tax_categories"("id");



ALTER TABLE ONLY "public"."fulfillment_groups"
    ADD CONSTRAINT "fulfillment_groups_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."fulfillment_groups"
    ADD CONSTRAINT "fulfillment_groups_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id");



ALTER TABLE ONLY "public"."fulfillment_groups"
    ADD CONSTRAINT "fulfillment_groups_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "public"."fulfillment_groups"
    ADD CONSTRAINT "fulfillment_groups_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."inventory_levels"
    ADD CONSTRAINT "inventory_levels_inventory_location_id_fkey" FOREIGN KEY ("inventory_location_id") REFERENCES "public"."inventory_locations"("id");



ALTER TABLE ONLY "public"."inventory_levels"
    ADD CONSTRAINT "inventory_levels_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id");



ALTER TABLE ONLY "public"."inventory_locations"
    ADD CONSTRAINT "inventory_locations_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id");



ALTER TABLE ONLY "public"."inventory_locations"
    ADD CONSTRAINT "inventory_locations_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id");



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_inventory_location_id_fkey" FOREIGN KEY ("inventory_location_id") REFERENCES "public"."inventory_locations"("id");



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_order_item_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id");



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."inventory_movements"
    ADD CONSTRAINT "inventory_movements_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id");



ALTER TABLE ONLY "public"."kds_hidden_groups"
    ADD CONSTRAINT "kds_hidden_groups_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."fulfillment_groups"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."kds_hidden_groups"
    ADD CONSTRAINT "kds_hidden_groups_hidden_by_fkey" FOREIGN KEY ("hidden_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."kds_hidden_groups"
    ADD CONSTRAINT "kds_hidden_groups_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."kds_item_picks"
    ADD CONSTRAINT "kds_item_picks_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id");



ALTER TABLE ONLY "public"."kds_item_picks"
    ADD CONSTRAINT "kds_item_picks_fulfillment_group_id_fkey" FOREIGN KEY ("fulfillment_group_id") REFERENCES "public"."fulfillment_groups"("id");



ALTER TABLE ONLY "public"."kds_item_picks"
    ADD CONSTRAINT "kds_item_picks_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id");



ALTER TABLE ONLY "public"."kds_item_picks"
    ADD CONSTRAINT "kds_item_picks_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."kds_screens"
    ADD CONSTRAINT "kds_screens_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "public"."devices"("id");



ALTER TABLE ONLY "public"."kds_screens"
    ADD CONSTRAINT "kds_screens_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id");



ALTER TABLE ONLY "public"."kds_screens"
    ADD CONSTRAINT "kds_screens_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."kitchen_alert_recipients"
    ADD CONSTRAINT "kitchen_alert_recipients_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."kitchen_alert_recipients"
    ADD CONSTRAINT "kitchen_alert_recipients_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "public"."staff_members"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."kitchen_offering_settings"
    ADD CONSTRAINT "kitchen_offering_settings_offering_id_fkey" FOREIGN KEY ("offering_id") REFERENCES "public"."division_offerings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."modifier_groups"
    ADD CONSTRAINT "modifier_groups_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."modifier_options"
    ADD CONSTRAINT "modifier_options_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."modifier_groups"("id");



ALTER TABLE ONLY "public"."notification_outbox"
    ADD CONSTRAINT "notification_outbox_fulfillment_group_id_fkey" FOREIGN KEY ("fulfillment_group_id") REFERENCES "public"."fulfillment_groups"("id");



ALTER TABLE ONLY "public"."notification_outbox"
    ADD CONSTRAINT "notification_outbox_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "public"."offer_targets"
    ADD CONSTRAINT "offer_targets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id");



ALTER TABLE ONLY "public"."offer_targets"
    ADD CONSTRAINT "offer_targets_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."offer_targets"
    ADD CONSTRAINT "offer_targets_offering_id_fkey" FOREIGN KEY ("offering_id") REFERENCES "public"."division_offerings"("id");



ALTER TABLE ONLY "public"."offering_locations"
    ADD CONSTRAINT "offering_locations_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id");



ALTER TABLE ONLY "public"."offering_locations"
    ADD CONSTRAINT "offering_locations_inventory_location_id_fkey" FOREIGN KEY ("inventory_location_id") REFERENCES "public"."inventory_locations"("id");



ALTER TABLE ONLY "public"."offering_locations"
    ADD CONSTRAINT "offering_locations_offering_id_fkey" FOREIGN KEY ("offering_id") REFERENCES "public"."division_offerings"("id");



ALTER TABLE ONLY "public"."offering_modifier_groups"
    ADD CONSTRAINT "offering_modifier_groups_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."modifier_groups"("id");



ALTER TABLE ONLY "public"."offering_modifier_groups"
    ADD CONSTRAINT "offering_modifier_groups_offering_id_fkey" FOREIGN KEY ("offering_id") REFERENCES "public"."division_offerings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."offering_prices"
    ADD CONSTRAINT "offering_prices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."offering_prices"
    ADD CONSTRAINT "offering_prices_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id");



ALTER TABLE ONLY "public"."offering_prices"
    ADD CONSTRAINT "offering_prices_offering_id_fkey" FOREIGN KEY ("offering_id") REFERENCES "public"."division_offerings"("id");



ALTER TABLE ONLY "public"."offering_prices"
    ADD CONSTRAINT "offering_prices_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id");



ALTER TABLE ONLY "public"."offers"
    ADD CONSTRAINT "offers_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."offers"
    ADD CONSTRAINT "offers_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."order_events"
    ADD CONSTRAINT "order_events_fulfillment_group_id_fkey" FOREIGN KEY ("fulfillment_group_id") REFERENCES "public"."fulfillment_groups"("id");



ALTER TABLE ONLY "public"."order_events"
    ADD CONSTRAINT "order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "public"."order_events"
    ADD CONSTRAINT "order_events_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_modifier_group_id_fkey" FOREIGN KEY ("modifier_group_id") REFERENCES "public"."modifier_groups"("id");



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_modifier_option_id_fkey" FOREIGN KEY ("modifier_option_id") REFERENCES "public"."modifier_options"("id");



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id");



ALTER TABLE ONLY "public"."order_item_modifiers"
    ADD CONSTRAINT "order_item_modifiers_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."order_item_removals"
    ADD CONSTRAINT "order_item_removals_fulfillment_group_id_fkey" FOREIGN KEY ("fulfillment_group_id") REFERENCES "public"."fulfillment_groups"("id");



ALTER TABLE ONLY "public"."order_item_removals"
    ADD CONSTRAINT "order_item_removals_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "public"."order_item_removals"
    ADD CONSTRAINT "order_item_removals_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id");



ALTER TABLE ONLY "public"."order_item_removals"
    ADD CONSTRAINT "order_item_removals_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."order_item_removals"
    ADD CONSTRAINT "order_item_removals_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_fulfillment_group_id_fkey" FOREIGN KEY ("fulfillment_group_id") REFERENCES "public"."fulfillment_groups"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_offering_id_fkey" FOREIGN KEY ("offering_id") REFERENCES "public"."division_offerings"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_offering_price_id_fkey" FOREIGN KEY ("offering_price_id") REFERENCES "public"."offering_prices"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_prep_station_id_fkey" FOREIGN KEY ("prep_station_id") REFERENCES "public"."prep_stations"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id");



ALTER TABLE ONLY "public"."order_savings"
    ADD CONSTRAINT "order_savings_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."order_savings"
    ADD CONSTRAINT "order_savings_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "public"."order_savings"
    ADD CONSTRAINT "order_savings_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."order_savings"
    ADD CONSTRAINT "order_savings_promo_code_id_fkey" FOREIGN KEY ("promo_code_id") REFERENCES "public"."promo_codes"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_assisted_by_staff_id_fkey" FOREIGN KEY ("assisted_by_staff_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_pos_device_fk" FOREIGN KEY ("pos_device_id") REFERENCES "public"."devices"("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_related_order_id_fkey" FOREIGN KEY ("related_order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "public"."outlet_availability"
    ADD CONSTRAINT "outlet_availability_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."outlet_availability"
    ADD CONSTRAINT "outlet_availability_offering_id_fkey" FOREIGN KEY ("offering_id") REFERENCES "public"."division_offerings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."outlet_availability"
    ADD CONSTRAINT "outlet_availability_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."outlet_availability"
    ADD CONSTRAINT "outlet_availability_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."payment_disputes"
    ADD CONSTRAINT "payment_disputes_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "public"."payment_disputes"
    ADD CONSTRAINT "payment_disputes_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id");



ALTER TABLE ONLY "public"."payment_events"
    ADD CONSTRAINT "payment_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "public"."payment_events"
    ADD CONSTRAINT "payment_events_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_collected_by_staff_id_fkey" FOREIGN KEY ("collected_by_staff_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_collected_on_device_fk" FOREIGN KEY ("collected_on_device_id") REFERENCES "public"."devices"("id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "public"."payments"
    ADD CONSTRAINT "payments_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."prep_stations"
    ADD CONSTRAINT "prep_stations_division_location_id_fkey" FOREIGN KEY ("division_location_id") REFERENCES "public"."division_locations"("id");



ALTER TABLE ONLY "public"."product_images"
    ADD CONSTRAINT "product_images_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_images"
    ADD CONSTRAINT "product_images_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_variants"
    ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_created_by_division_id_fkey" FOREIGN KEY ("created_by_division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."promo_banners"
    ADD CONSTRAINT "promo_banners_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."promo_banners"
    ADD CONSTRAINT "promo_banners_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."promo_banners"
    ADD CONSTRAINT "promo_banners_link_category_id_fkey" FOREIGN KEY ("link_category_id") REFERENCES "public"."categories"("id");



ALTER TABLE ONLY "public"."promo_banners"
    ADD CONSTRAINT "promo_banners_link_offering_id_fkey" FOREIGN KEY ("link_offering_id") REFERENCES "public"."division_offerings"("id");



ALTER TABLE ONLY "public"."promo_codes"
    ADD CONSTRAINT "promo_codes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."promo_codes"
    ADD CONSTRAINT "promo_codes_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."refunds"
    ADD CONSTRAINT "refunds_fulfillment_group_id_fkey" FOREIGN KEY ("fulfillment_group_id") REFERENCES "public"."fulfillment_groups"("id");



ALTER TABLE ONLY "public"."refunds"
    ADD CONSTRAINT "refunds_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "public"."refunds"
    ADD CONSTRAINT "refunds_order_item_removal_id_fkey" FOREIGN KEY ("order_item_removal_id") REFERENCES "public"."order_item_removals"("id");



ALTER TABLE ONLY "public"."refunds"
    ADD CONSTRAINT "refunds_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."refunds"
    ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id");



ALTER TABLE ONLY "public"."refunds"
    ADD CONSTRAINT "refunds_requested_by_staff_id_fkey" FOREIGN KEY ("requested_by_staff_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."review_flags"
    ADD CONSTRAINT "review_flags_resolved_by_staff_id_fkey" FOREIGN KEY ("resolved_by_staff_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."review_flags"
    ADD CONSTRAINT "review_flags_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."reward_ledger"
    ADD CONSTRAINT "reward_ledger_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id");



ALTER TABLE ONLY "public"."reward_ledger"
    ADD CONSTRAINT "reward_ledger_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."reward_ledger"
    ADD CONSTRAINT "reward_ledger_fulfillment_group_id_fkey" FOREIGN KEY ("fulfillment_group_id") REFERENCES "public"."fulfillment_groups"("id");



ALTER TABLE ONLY "public"."reward_ledger"
    ADD CONSTRAINT "reward_ledger_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id");



ALTER TABLE ONLY "public"."reward_ledger"
    ADD CONSTRAINT "reward_ledger_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."reward_ledger"
    ADD CONSTRAINT "reward_ledger_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "public"."refunds"("id");



ALTER TABLE ONLY "public"."reward_ledger"
    ADD CONSTRAINT "reward_ledger_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."reward_programs"
    ADD CONSTRAINT "reward_programs_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."reward_programs"
    ADD CONSTRAINT "reward_programs_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."role_permissions"
    ADD CONSTRAINT "role_permissions_permission_key_fkey" FOREIGN KEY ("permission_key") REFERENCES "public"."permissions"("key");



ALTER TABLE ONLY "public"."role_permissions"
    ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sites"
    ADD CONSTRAINT "sites_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id");



ALTER TABLE ONLY "public"."staff_members"
    ADD CONSTRAINT "staff_members_auth_user_id_fkey" FOREIGN KEY ("auth_user_id") REFERENCES "auth"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."staff_members"
    ADD CONSTRAINT "staff_members_default_division_id_fkey" FOREIGN KEY ("default_division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."staff_members"
    ADD CONSTRAINT "staff_members_default_location_id_fkey" FOREIGN KEY ("default_location_id") REFERENCES "public"."locations"("id");



ALTER TABLE ONLY "public"."staff_members"
    ADD CONSTRAINT "staff_members_default_workspace_key_fkey" FOREIGN KEY ("default_workspace_key") REFERENCES "public"."workspaces"("key");



ALTER TABLE ONLY "public"."staff_permission_grants"
    ADD CONSTRAINT "staff_permission_grants_added_with_fkey" FOREIGN KEY ("added_with") REFERENCES "public"."staff_permission_grants"("id");



ALTER TABLE ONLY "public"."staff_permission_grants"
    ADD CONSTRAINT "staff_permission_grants_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."staff_permission_grants"
    ADD CONSTRAINT "staff_permission_grants_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."staff_permission_grants"
    ADD CONSTRAINT "staff_permission_grants_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id");



ALTER TABLE ONLY "public"."staff_permission_grants"
    ADD CONSTRAINT "staff_permission_grants_permission_key_fkey" FOREIGN KEY ("permission_key") REFERENCES "public"."permissions"("key");



ALTER TABLE ONLY "public"."staff_permission_grants"
    ADD CONSTRAINT "staff_permission_grants_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."staff_permission_grants"
    ADD CONSTRAINT "staff_permission_grants_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."staff_role_assignments"
    ADD CONSTRAINT "staff_role_assignments_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id");



ALTER TABLE ONLY "public"."staff_role_assignments"
    ADD CONSTRAINT "staff_role_assignments_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."staff_role_assignments"
    ADD CONSTRAINT "staff_role_assignments_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id");



ALTER TABLE ONLY "public"."staff_role_assignments"
    ADD CONSTRAINT "staff_role_assignments_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."staff_role_assignments"
    ADD CONSTRAINT "staff_role_assignments_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id");



ALTER TABLE ONLY "public"."staff_role_assignments"
    ADD CONSTRAINT "staff_role_assignments_staff_member_id_fkey" FOREIGN KEY ("staff_member_id") REFERENCES "public"."staff_members"("id");



ALTER TABLE ONLY "public"."stock_allocations"
    ADD CONSTRAINT "stock_allocations_offering_id_fkey" FOREIGN KEY ("offering_id") REFERENCES "public"."division_offerings"("id");



ALTER TABLE ONLY "public"."stock_allocations"
    ADD CONSTRAINT "stock_allocations_owner_site_id_fkey" FOREIGN KEY ("owner_site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."stock_allocations"
    ADD CONSTRAINT "stock_allocations_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id");



ALTER TABLE ONLY "public"."stock_allocations"
    ADD CONSTRAINT "stock_allocations_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id");



ALTER TABLE ONLY "public"."tax_rates"
    ADD CONSTRAINT "tax_rates_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id");



ALTER TABLE ONLY "public"."tax_rates"
    ADD CONSTRAINT "tax_rates_tax_category_id_fkey" FOREIGN KEY ("tax_category_id") REFERENCES "public"."tax_categories"("id");



ALTER TABLE "private"."device_pairing_codes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "private"."device_pairing_failures" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "private"."order_limits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "private"."staff_details" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."allocation_reservations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."approvals" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "approvals_read" ON "public"."approvals" FOR SELECT TO "authenticated" USING ((("requester_staff_id" IN ( SELECT "sm"."id"
   FROM "public"."staff_members" "sm"
  WHERE ("sm"."auth_user_id" = ( SELECT "auth"."uid"() AS "uid")))) OR ("approver_staff_id" IN ( SELECT "sm"."id"
   FROM "public"."staff_members" "sm"
  WHERE ("sm"."auth_user_id" = ( SELECT "auth"."uid"() AS "uid")))) OR ("division_location_id" = ANY (( SELECT "private"."my_outlets"('audit.view'::"text") AS "my_outlets")::"uuid"[]))));



ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "audit_logs_read" ON "public"."audit_logs" FOR SELECT TO "authenticated" USING (((("division_id" IS NULL) AND ("location_id" IS NULL) AND ( SELECT "private"."has_platform_permission"('audit.view'::"text") AS "has_platform_permission")) OR (("division_id" IS NULL) AND ("location_id" = ANY (( SELECT "private"."my_locations"('audit.view'::"text") AS "my_locations")::"uuid"[]))) OR (("division_id" IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM "public"."division_locations" "dl"
  WHERE (("dl"."division_id" = "audit_logs"."division_id") AND (("audit_logs"."location_id" IS NULL) OR ("dl"."location_id" = "audit_logs"."location_id")) AND ("dl"."id" = ANY (( SELECT "private"."my_outlets"('audit.view'::"text") AS "my_outlets")::"uuid"[]))))))));



ALTER TABLE "public"."categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "categories_read" ON "public"."categories" FOR SELECT TO "authenticated", "anon" USING ((("is_visible" AND ("archived_at" IS NULL) AND (("division_id" = ANY (( SELECT "private"."online_divisions"() AS "online_divisions")::"uuid"[])) OR ("division_id" = ANY (( SELECT "private"."my_divisions"('pos.order.create'::"text") AS "my_divisions")::"uuid"[])))) OR ("division_id" = ANY (( SELECT "private"."my_divisions"('catalogue.view'::"text") AS "my_divisions")::"uuid"[]))));



ALTER TABLE "public"."category_assignments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "category_assignments_read" ON "public"."category_assignments" FOR SELECT TO "authenticated", "anon" USING (((EXISTS ( SELECT 1
   FROM "public"."categories" "c"
  WHERE ("c"."id" = "category_assignments"."category_id"))) AND (EXISTS ( SELECT 1
   FROM "public"."division_offerings" "o"
  WHERE ("o"."id" = "category_assignments"."offering_id")))));



ALTER TABLE "public"."customer_addresses" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "customer_addresses_insert_own" ON "public"."customer_addresses" FOR INSERT TO "authenticated" WITH CHECK (("customer_id" = ( SELECT "private"."my_customer_id"() AS "my_customer_id")));



CREATE POLICY "customer_addresses_read" ON "public"."customer_addresses" FOR SELECT TO "authenticated" USING ((("customer_id" = ( SELECT "private"."my_customer_id"() AS "my_customer_id")) OR ("cardinality"(( SELECT "private"."my_outlets"('customers.view'::"text") AS "my_outlets")) > 0)));



CREATE POLICY "customer_addresses_update_own" ON "public"."customer_addresses" FOR UPDATE TO "authenticated" USING (("customer_id" = ( SELECT "private"."my_customer_id"() AS "my_customer_id"))) WITH CHECK (("customer_id" = ( SELECT "private"."my_customer_id"() AS "my_customer_id")));



ALTER TABLE "public"."customer_notes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."customers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "customers_read" ON "public"."customers" FOR SELECT TO "authenticated" USING ((("id" = ( SELECT "private"."my_customer_id"() AS "my_customer_id")) OR ("cardinality"(( SELECT "private"."my_outlets"('customers.view'::"text") AS "my_outlets")) > 0)));



ALTER TABLE "public"."delivery_fee_tiers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "delivery_fee_tiers_read" ON "public"."delivery_fee_tiers" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."devices" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."division_location_hours" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."division_location_special_hours" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."division_locations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "division_locations_read" ON "public"."division_locations" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."division_offerings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "division_offerings_read" ON "public"."division_offerings" FOR SELECT TO "authenticated", "anon" USING ((("id" = ANY (( SELECT "private"."public_offerings"() AS "public_offerings")::"uuid"[])) OR ("id" = ANY (( SELECT "private"."my_pos_offerings"() AS "my_pos_offerings")::"uuid"[])) OR ("division_id" = ANY (( SELECT "private"."my_divisions"('catalogue.view'::"text") AS "my_divisions")::"uuid"[]))));



ALTER TABLE "public"."divisions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "divisions_read" ON "public"."divisions" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."fulfillment_groups" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "fulfillment_groups_read" ON "public"."fulfillment_groups" FOR SELECT TO "authenticated" USING ((("division_location_id" = ANY (( SELECT "private"."my_outlets"('orders.view'::"text") AS "my_outlets")::"uuid"[])) OR (EXISTS ( SELECT 1
   FROM "public"."orders" "o"
  WHERE ("o"."id" = "fulfillment_groups"."order_id")))));



CREATE POLICY "hours_read" ON "public"."division_location_hours" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."inventory_levels" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "inventory_levels_read" ON "public"."inventory_levels" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."inventory_locations" "il"
  WHERE ("il"."id" = "inventory_levels"."inventory_location_id"))));



ALTER TABLE "public"."inventory_locations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "inventory_locations_read" ON "public"."inventory_locations" FOR SELECT TO "authenticated" USING (("division_location_id" = ANY (( SELECT "private"."my_outlets"('inventory.view'::"text") AS "my_outlets")::"uuid"[])));



ALTER TABLE "public"."inventory_movements" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "inventory_movements_read" ON "public"."inventory_movements" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."inventory_locations" "il"
  WHERE ("il"."id" = "inventory_movements"."inventory_location_id"))));



ALTER TABLE "public"."kds_hidden_groups" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."kds_item_picks" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."kds_screens" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."kitchen_alert_recipients" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."kitchen_offering_settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "kitchen_offering_settings_read" ON "public"."kitchen_offering_settings" FOR SELECT TO "authenticated", "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."division_offerings" "o"
  WHERE ("o"."id" = "kitchen_offering_settings"."offering_id"))));



ALTER TABLE "public"."locations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "locations_read" ON "public"."locations" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."modifier_groups" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "modifier_groups_read" ON "public"."modifier_groups" FOR SELECT TO "authenticated", "anon" USING (((("archived_at" IS NULL) AND (("division_id" = ANY (( SELECT "private"."online_divisions"() AS "online_divisions")::"uuid"[])) OR ("division_id" = ANY (( SELECT "private"."my_divisions"('pos.order.create'::"text") AS "my_divisions")::"uuid"[])))) OR ("division_id" = ANY (( SELECT "private"."my_divisions"('catalogue.view'::"text") AS "my_divisions")::"uuid"[]))));



ALTER TABLE "public"."modifier_options" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "modifier_options_read" ON "public"."modifier_options" FOR SELECT TO "authenticated", "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."modifier_groups" "g"
  WHERE ("g"."id" = "modifier_options"."group_id"))));



ALTER TABLE "public"."notification_outbox" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."offer_targets" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."offering_locations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "offering_locations_read" ON "public"."offering_locations" FOR SELECT TO "authenticated", "anon" USING (((("offering_id" = ANY (( SELECT "private"."public_offerings"() AS "public_offerings")::"uuid"[])) AND ("division_location_id" = ANY (( SELECT "private"."online_outlets"() AS "online_outlets")::"uuid"[]))) OR (("offering_id" = ANY (( SELECT "private"."my_pos_offerings"() AS "my_pos_offerings")::"uuid"[])) AND ("division_location_id" = ANY (( SELECT "private"."my_pos_outlets"() AS "my_pos_outlets")::"uuid"[]))) OR ("division_location_id" = ANY (( SELECT "private"."my_outlets"('catalogue.view'::"text") AS "my_outlets")::"uuid"[]))));



ALTER TABLE "public"."offering_modifier_groups" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "offering_modifier_groups_read" ON "public"."offering_modifier_groups" FOR SELECT TO "authenticated", "anon" USING (((EXISTS ( SELECT 1
   FROM "public"."division_offerings" "o"
  WHERE ("o"."id" = "offering_modifier_groups"."offering_id"))) AND (EXISTS ( SELECT 1
   FROM "public"."modifier_groups" "g"
  WHERE ("g"."id" = "offering_modifier_groups"."group_id")))));



ALTER TABLE "public"."offering_prices" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "offering_prices_read" ON "public"."offering_prices" FOR SELECT TO "authenticated", "anon" USING ((((("offering_id" = ANY (( SELECT "private"."public_offerings"() AS "public_offerings")::"uuid"[])) OR ("offering_id" = ANY (( SELECT "private"."my_pos_offerings"() AS "my_pos_offerings")::"uuid"[]))) AND ("effective" @> "now"())) OR (EXISTS ( SELECT 1
   FROM "public"."division_offerings" "o"
  WHERE (("o"."id" = "offering_prices"."offering_id") AND ("o"."division_id" = ANY (( SELECT "private"."my_divisions"('catalogue.view'::"text") AS "my_divisions")::"uuid"[])))))));



ALTER TABLE "public"."offers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "order_events_read" ON "public"."order_events" FOR SELECT TO "authenticated" USING (
CASE
    WHEN ("fulfillment_group_id" IS NOT NULL) THEN (EXISTS ( SELECT 1
       FROM "public"."fulfillment_groups" "g"
      WHERE ("g"."id" = "order_events"."fulfillment_group_id")))
    ELSE (EXISTS ( SELECT 1
       FROM "public"."orders" "o"
      WHERE ("o"."id" = "order_events"."order_id")))
END);



ALTER TABLE "public"."order_item_modifiers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "order_item_modifiers_read" ON "public"."order_item_modifiers" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."order_items" "i"
  WHERE ("i"."id" = "order_item_modifiers"."order_item_id"))));



ALTER TABLE "public"."order_item_removals" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "order_items_read" ON "public"."order_items" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."fulfillment_groups" "g"
  WHERE ("g"."id" = "order_items"."fulfillment_group_id"))));



ALTER TABLE "public"."order_savings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "orders_read" ON "public"."orders" FOR SELECT TO "authenticated" USING (((("customer_id" IS NOT NULL) AND ("customer_id" = ANY (( SELECT "private"."my_customer_ids"() AS "my_customer_ids")::"uuid"[]))) OR ("location_id" = ANY (( SELECT "private"."my_locations"('orders.view.all'::"text") AS "my_locations")::"uuid"[]))));



ALTER TABLE "public"."outlet_availability" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "outlet_availability_read" ON "public"."outlet_availability" FOR SELECT TO "authenticated", "anon" USING (((("offering_id" = ANY (( SELECT "private"."public_offerings"() AS "public_offerings")::"uuid"[])) AND ("division_location_id" = ANY (( SELECT "private"."online_outlets"() AS "online_outlets")::"uuid"[]))) OR (("offering_id" = ANY (( SELECT "private"."my_pos_offerings"() AS "my_pos_offerings")::"uuid"[])) AND ("division_location_id" = ANY (( SELECT "private"."my_pos_outlets"() AS "my_pos_outlets")::"uuid"[]))) OR ("division_location_id" = ANY (( SELECT "private"."my_outlets"('catalogue.view'::"text") AS "my_outlets")::"uuid"[]))));



ALTER TABLE "public"."payment_disputes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."payment_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."payments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "payments_read" ON "public"."payments" FOR SELECT TO "authenticated" USING (((EXISTS ( SELECT 1
   FROM "public"."orders" "o"
  WHERE ("o"."id" = "payments"."order_id"))) OR (EXISTS ( SELECT 1
   FROM "public"."fulfillment_groups" "g"
  WHERE (("g"."order_id" = "payments"."order_id") AND ("g"."division_location_id" = ANY (( SELECT "private"."my_outlets"('payments.view'::"text") AS "my_outlets")::"uuid"[])))))));



ALTER TABLE "public"."permissions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "permissions_read" ON "public"."permissions" FOR SELECT TO "authenticated" USING (( SELECT "private"."is_staff_jwt"() AS "is_staff_jwt"));



ALTER TABLE "public"."platform_settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "platform_settings_read" ON "public"."platform_settings" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."prep_stations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "prep_stations_read" ON "public"."prep_stations" FOR SELECT TO "authenticated" USING ((("division_location_id" = ANY (( SELECT "private"."my_outlets"('settings.view'::"text") AS "my_outlets")::"uuid"[])) OR ("division_location_id" = ANY (( SELECT "private"."my_outlets"('orders.view'::"text") AS "my_outlets")::"uuid"[]))));



ALTER TABLE "public"."product_images" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "product_images_read" ON "public"."product_images" FOR SELECT TO "authenticated", "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE ("p"."id" = "product_images"."product_id"))));



ALTER TABLE "public"."product_variants" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "product_variants_read" ON "public"."product_variants" FOR SELECT TO "authenticated", "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE ("p"."id" = "product_variants"."product_id"))));



ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "products_read" ON "public"."products" FOR SELECT TO "authenticated", "anon" USING (((EXISTS ( SELECT 1
   FROM "public"."division_offerings" "o"
  WHERE ("o"."product_id" = "products"."id"))) OR ("cardinality"(( SELECT "private"."my_divisions"('catalogue.edit'::"text") AS "my_divisions")) > 0)));



ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles_own" ON "public"."profiles" FOR SELECT TO "authenticated" USING (("id" = ( SELECT "auth"."uid"() AS "uid")));



ALTER TABLE "public"."promo_banners" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."promo_codes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."refunds" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."review_flags" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."reward_ledger" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."reward_programs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."role_permissions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "role_permissions_read" ON "public"."role_permissions" FOR SELECT TO "authenticated" USING (( SELECT "private"."is_staff_jwt"() AS "is_staff_jwt"));



ALTER TABLE "public"."roles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "roles_read" ON "public"."roles" FOR SELECT TO "authenticated" USING (( SELECT "private"."is_staff_jwt"() AS "is_staff_jwt"));



ALTER TABLE "public"."sites" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "special_hours_read" ON "public"."division_location_special_hours" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."staff_members" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "staff_members_read" ON "public"."staff_members" FOR SELECT TO "authenticated" USING ((("auth_user_id" = ( SELECT "auth"."uid"() AS "uid")) OR ("private"."staff_member_outlets"("id") && ( SELECT "private"."my_outlets"('staff.view'::"text") AS "my_outlets")) OR (("cardinality"("private"."staff_member_outlets"("id")) = 0) AND ( SELECT "private"."has_platform_permission"('staff.view'::"text") AS "has_platform_permission"))));



ALTER TABLE "public"."staff_permission_grants" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "staff_permission_grants_read" ON "public"."staff_permission_grants" FOR SELECT TO "authenticated" USING ((("staff_member_id" IN ( SELECT "sm"."id"
   FROM "public"."staff_members" "sm"
  WHERE ("sm"."auth_user_id" = ( SELECT "auth"."uid"() AS "uid")))) OR (EXISTS ( SELECT 1
   FROM "public"."division_locations" "dl"
  WHERE ((("staff_permission_grants"."division_id" IS NULL) OR ("dl"."division_id" = "staff_permission_grants"."division_id")) AND (("staff_permission_grants"."location_id" IS NULL) OR ("dl"."location_id" = "staff_permission_grants"."location_id")) AND ("dl"."id" = ANY (( SELECT "private"."my_outlets"('staff.view'::"text") AS "my_outlets")::"uuid"[])))))));



ALTER TABLE "public"."staff_role_assignments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "staff_role_assignments_read" ON "public"."staff_role_assignments" FOR SELECT TO "authenticated" USING ((("staff_member_id" IN ( SELECT "sm"."id"
   FROM "public"."staff_members" "sm"
  WHERE ("sm"."auth_user_id" = ( SELECT "auth"."uid"() AS "uid")))) OR (EXISTS ( SELECT 1
   FROM "public"."division_locations" "dl"
  WHERE ((("staff_role_assignments"."division_id" IS NULL) OR ("dl"."division_id" = "staff_role_assignments"."division_id")) AND (("staff_role_assignments"."location_id" IS NULL) OR ("dl"."location_id" = "staff_role_assignments"."location_id")) AND ("dl"."id" = ANY (( SELECT "private"."my_outlets"('staff.view'::"text") AS "my_outlets")::"uuid"[])))))));



ALTER TABLE "public"."stock_allocations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."tax_categories" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tax_categories_read" ON "public"."tax_categories" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."tax_rates" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "tax_rates_read" ON "public"."tax_rates" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."workspaces" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "workspaces_read" ON "public"."workspaces" FOR SELECT TO "authenticated" USING (( SELECT "private"."is_staff_jwt"() AS "is_staff_jwt"));



GRANT USAGE ON SCHEMA "api" TO "anon";
GRANT USAGE ON SCHEMA "api" TO "authenticated";
GRANT USAGE ON SCHEMA "api" TO "service_role";



GRANT USAGE ON SCHEMA "private" TO "service_role";
GRANT USAGE ON SCHEMA "private" TO "anon";
GRANT USAGE ON SCHEMA "private" TO "authenticated";



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



REVOKE ALL ON FUNCTION "api"."add_customer_note"("p_customer_id" "uuid", "p_body" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."add_customer_note"("p_customer_id" "uuid", "p_body" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."add_product_image"("p_product_id" "uuid", "p_storage_path" "text", "p_width" integer, "p_height" integer, "p_alt_text" "text", "p_variant_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."add_product_image"("p_product_id" "uuid", "p_storage_path" "text", "p_width" integer, "p_height" integer, "p_alt_text" "text", "p_variant_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."adjust_reward_points"("p_customer_id" "uuid", "p_division_id" "uuid", "p_points" integer, "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."adjust_reward_points"("p_customer_id" "uuid", "p_division_id" "uuid", "p_points" integer, "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."adjust_stock"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."adjust_stock"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."apply_payment_event"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."apply_payment_event"("p" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "api"."archive_category"("p_category_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."archive_category"("p_category_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."archive_modifier_group"("p_group_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."archive_modifier_group"("p_group_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."archive_promotion"("p_kind" "text", "p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."archive_promotion"("p_kind" "text", "p_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."archive_role"("p_role_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."archive_role"("p_role_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."assign_staff_role"("p_staff_member_id" "uuid", "p_role_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."assign_staff_role"("p_staff_member_id" "uuid", "p_role_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."attach_payment_intent"("p_payment_id" "uuid", "p_intent_id" "text", "p_livemode" boolean, "p_amount_cents" bigint, "p_currency" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."attach_payment_intent"("p_payment_id" "uuid", "p_intent_id" "text", "p_livemode" boolean, "p_amount_cents" bigint, "p_currency" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."audit_log"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."audit_log"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."begin_staff_mfa_reset"("p_staff_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."begin_staff_mfa_reset"("p_staff_member_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."begin_staff_password_reset"("p_staff_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."begin_staff_password_reset"("p_staff_member_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."block_customer"("p_customer_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."block_customer"("p_customer_id" "uuid", "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."cancel_my_order"("p_order_ref" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."cancel_my_order"("p_order_ref" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."cancel_order_by_token"("p_token" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."cancel_order_by_token"("p_token" "text") TO "anon";
GRANT ALL ON FUNCTION "api"."cancel_order_by_token"("p_token" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."card_payment"("p_payment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."card_payment"("p_payment_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "api"."card_payments_offered"("p_division_code" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."card_payments_offered"("p_division_code" "text") TO "anon";
GRANT ALL ON FUNCTION "api"."card_payments_offered"("p_division_code" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."check_new_staff"("p_username" "text", "p_display_name" "text", "p_roles" "jsonb", "p_details" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."check_new_staff"("p_username" "text", "p_display_name" "text", "p_roles" "jsonb", "p_details" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."claim_notifications"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."claim_notifications"("p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "api"."claim_payment_work"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."claim_payment_work"("p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "api"."complete_notification"("p_id" "uuid", "p_error" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."complete_notification"("p_id" "uuid", "p_error" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."count_stock"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."count_stock"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."create_approval"("p_action_key" "text", "p_target_type" "text", "p_target_id" "uuid", "p_division_location_id" "uuid", "p_approver_username" "text", "p_approver_password" "text", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."create_approval"("p_action_key" "text", "p_target_type" "text", "p_target_id" "uuid", "p_division_location_id" "uuid", "p_approver_username" "text", "p_approver_password" "text", "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."create_device"("p_kind" "public"."device_kind", "p_location_id" "uuid", "p_division_location_id" "uuid", "p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."create_device"("p_kind" "public"."device_kind", "p_location_id" "uuid", "p_division_location_id" "uuid", "p_name" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."create_first_admin"("p_staff_member_id" "uuid", "p_auth_user_id" "uuid", "p_username" "text", "p_display_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."create_first_admin"("p_staff_member_id" "uuid", "p_auth_user_id" "uuid", "p_username" "text", "p_display_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."create_staff_member"("p_staff_member_id" "uuid", "p_auth_user_id" "uuid", "p_username" "text", "p_display_name" "text", "p_roles" "jsonb", "p_details" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."create_staff_member"("p_staff_member_id" "uuid", "p_auth_user_id" "uuid", "p_username" "text", "p_display_name" "text", "p_roles" "jsonb", "p_details" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."create_workspace_handoff"("p_workspace_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."create_workspace_handoff"("p_workspace_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."customer_auth_begin"("p_kind" "text", "p_email_hash" "text", "p_ip_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."customer_auth_begin"("p_kind" "text", "p_email_hash" "text", "p_ip_hash" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."customer_auth_finish"("p_attempt_id" bigint, "p_succeeded" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."customer_auth_finish"("p_attempt_id" bigint, "p_succeeded" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "api"."customer_rewards"("p_customer_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."customer_rewards"("p_customer_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."delete_customer_note"("p_note_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."delete_customer_note"("p_note_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."delete_device"("p_device_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."delete_device"("p_device_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."delete_special_day"("p_division_location_id" "uuid", "p_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."delete_special_day"("p_division_location_id" "uuid", "p_date" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."device_pair"("p_code" "text", "p_platform_info" "jsonb", "p_expected_kind" "public"."device_kind") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."device_pair"("p_code" "text", "p_platform_info" "jsonb", "p_expected_kind" "public"."device_kind") TO "anon";
GRANT ALL ON FUNCTION "api"."device_pair"("p_code" "text", "p_platform_info" "jsonb", "p_expected_kind" "public"."device_kind") TO "authenticated";
GRANT ALL ON FUNCTION "api"."device_pair"("p_code" "text", "p_platform_info" "jsonb", "p_expected_kind" "public"."device_kind") TO "service_role";



REVOKE ALL ON FUNCTION "api"."device_rotate_token"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."device_rotate_token"() TO "anon";



REVOKE ALL ON FUNCTION "api"."division_orders"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."division_orders"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."end_my_session_family"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."end_my_session_family"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."expire_card_payment"("p_payment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."expire_card_payment"("p_payment_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "api"."extra_permission_needs"("p_staff_member_id" "uuid", "p_permission_key" "text", "p_division_id" "uuid", "p_location_id" "uuid", "p_expires_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."extra_permission_needs"("p_staff_member_id" "uuid", "p_permission_key" "text", "p_division_id" "uuid", "p_location_id" "uuid", "p_expires_at" timestamp with time zone) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."first_admin_needed"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."first_admin_needed"() TO "service_role";



REVOKE ALL ON FUNCTION "api"."get_order_by_token"("p_token" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."get_order_by_token"("p_token" "text") TO "anon";
GRANT ALL ON FUNCTION "api"."get_order_by_token"("p_token" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."grant_staff_permission"("p_staff_member_id" "uuid", "p_permission_key" "text", "p_division_id" "uuid", "p_location_id" "uuid", "p_reason" "text", "p_expires_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."grant_staff_permission"("p_staff_member_id" "uuid", "p_permission_key" "text", "p_division_id" "uuid", "p_location_id" "uuid", "p_reason" "text", "p_expires_at" timestamp with time zone) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."health"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."health"() TO "anon";
GRANT ALL ON FUNCTION "api"."health"() TO "authenticated";
GRANT ALL ON FUNCTION "api"."health"() TO "service_role";



REVOKE ALL ON FUNCTION "api"."hide_kds_group"("p_group_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."hide_kds_group"("p_group_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."kds_board"("p_known" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."kds_board"("p_known" "text") TO "anon";



REVOKE ALL ON FUNCTION "api"."kds_board_staff"("p_division_location_id" "uuid", "p_known" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."kds_board_staff"("p_division_location_id" "uuid", "p_known" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."kds_pick"("p_item_id" "uuid", "p_picked" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."kds_pick"("p_item_id" "uuid", "p_picked" boolean) TO "anon";



REVOKE ALL ON FUNCTION "api"."kds_start"("p_group_id" "uuid", "p_expected_version" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."kds_start"("p_group_id" "uuid", "p_expected_version" integer) TO "anon";



REVOKE ALL ON FUNCTION "api"."kds_transition"("p_group_id" "uuid", "p_to" "public"."fulfillment_status", "p_expected_version" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."kds_transition"("p_group_id" "uuid", "p_to" "public"."fulfillment_status", "p_expected_version" integer) TO "anon";



REVOKE ALL ON FUNCTION "api"."kitchen_queue"("p_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."kitchen_queue"("p_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."kitchen_settings"("p_division_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."kitchen_settings"("p_division_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."list_devices"("p_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."list_devices"("p_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."live_banners"("p_division_code" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."live_banners"("p_division_code" "text") TO "anon";
GRANT ALL ON FUNCTION "api"."live_banners"("p_division_code" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."location_details"("p_division_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."location_details"("p_division_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."move_banner"("p_id" "uuid", "p_direction" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."move_banner"("p_id" "uuid", "p_direction" integer) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."my_access"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."my_access"() TO "anon";
GRANT ALL ON FUNCTION "api"."my_access"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."my_order"("p_order_ref" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."my_order"("p_order_ref" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."my_orders"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."my_orders"("p_limit" integer) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."my_rewards"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."my_rewards"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."my_staff_session"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."my_staff_session"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."my_workspaces"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."my_workspaces"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."order_detail"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."order_detail"("p_order_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."order_payments"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."order_payments"("p_order_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."outlet_order"("p_group_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."outlet_order"("p_group_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."outlet_settings"("p_division_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."outlet_settings"("p_division_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."pause_online_ordering"("p_division_location_id" "uuid", "p_minutes" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."pause_online_ordering"("p_division_location_id" "uuid", "p_minutes" integer) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."payments_attention"("p_division_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."payments_attention"("p_division_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."pickup_times"("p_division" "text", "p_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."pickup_times"("p_division" "text", "p_days" integer) TO "anon";
GRANT ALL ON FUNCTION "api"."pickup_times"("p_division" "text", "p_days" integer) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."place_order"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."place_order"("p" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "api"."place_order"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."pos_catalogue"("p_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."pos_catalogue"("p_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."pos_find_customers"("p_location_id" "uuid", "p_query" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."pos_find_customers"("p_location_id" "uuid", "p_query" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."pos_lock"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."pos_lock"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."pos_order"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."pos_order"("p_order_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."pos_orders"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."pos_orders"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."pos_register"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."pos_register"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."pos_touch"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."pos_touch"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."pos_unlock"("p_session_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."pos_unlock"("p_session_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "api"."pos_void_unpaid"("p_order_id" "uuid", "p_reason" "text", "p_approval_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."pos_void_unpaid"("p_order_id" "uuid", "p_reason" "text", "p_approval_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."promotions"("p_division_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."promotions"("p_division_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."quote_cart"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."quote_cart"("p" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "api"."quote_cart"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."receive_stock"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."receive_stock"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."record_counter_payment"("p_order_id" "uuid", "p_method" "public"."payment_method", "p_amount_cents" bigint, "p_received_cents" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."record_counter_payment"("p_order_id" "uuid", "p_method" "public"."payment_method", "p_amount_cents" bigint, "p_received_cents" bigint) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."record_refund_attempt"("p_refund_id" "uuid", "p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."record_refund_attempt"("p_refund_id" "uuid", "p" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "api"."record_session_mfa"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."record_session_mfa"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."redeem_workspace_handoff"("p_secret" "text", "p_target_app" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."redeem_workspace_handoff"("p_secret" "text", "p_target_app" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."reissue_pairing_code"("p_device_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."reissue_pairing_code"("p_device_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."release_group_now"("p_group_id" "uuid", "p_expected_version" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."release_group_now"("p_group_id" "uuid", "p_expected_version" integer) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."remove_order_item"("p_item_id" "uuid", "p_quantity" numeric, "p_reason" "text", "p_expected_version" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."remove_order_item"("p_item_id" "uuid", "p_quantity" numeric, "p_reason" "text", "p_expected_version" integer) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."rename_device"("p_device_id" "uuid", "p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."rename_device"("p_device_id" "uuid", "p_name" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."reorder_categories"("p_division_id" "uuid", "p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."reorder_categories"("p_division_id" "uuid", "p_ids" "uuid"[]) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."request_device_rotation"("p_device_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."request_device_rotation"("p_device_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."request_refund"("p_order_id" "uuid", "p_reason" "text", "p_group_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."request_refund"("p_order_id" "uuid", "p_reason" "text", "p_group_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."restore_kds_group"("p_group_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."restore_kds_group"("p_group_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."resume_online_ordering"("p_division_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."resume_online_ordering"("p_division_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."revoke_device"("p_device_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."revoke_device"("p_device_id" "uuid", "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."revoke_staff_permission"("p_grant_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."revoke_staff_permission"("p_grant_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."revoke_staff_role"("p_assignment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."revoke_staff_role"("p_assignment_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."sales_report"("p_division_location_id" "uuid", "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."sales_report"("p_division_location_id" "uuid", "p_from" "date", "p_to" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."sales_report_together"("p_outlet_ids" "uuid"[], "p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."sales_report_together"("p_outlet_ids" "uuid"[], "p_from" "date", "p_to" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_auto_accept"("p_division_location_id" "uuid", "p_online" boolean, "p_pos" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_auto_accept"("p_division_location_id" "uuid", "p_online" boolean, "p_pos" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_banner"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_banner"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_card_payments"("p_division_location_id" "uuid", "p_enabled" boolean, "p_minutes" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_card_payments"("p_division_location_id" "uuid", "p_enabled" boolean, "p_minutes" integer) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_category"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_category"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_delivery_settings"("p_division_location_id" "uuid", "p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_delivery_settings"("p_division_location_id" "uuid", "p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_kds_screen"("p_device_id" "uuid", "p_allow_complete" boolean, "p_show_held_scheduled" boolean, "p_sound_on_new" boolean, "p_ready_visible_minutes" integer, "p_show_channels" "public"."order_channel"[], "p_mode" "text", "p_layout" "text", "p_orientation" "text", "p_start_fullscreen" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_kds_screen"("p_device_id" "uuid", "p_allow_complete" boolean, "p_show_held_scheduled" boolean, "p_sound_on_new" boolean, "p_ready_visible_minutes" integer, "p_show_channels" "public"."order_channel"[], "p_mode" "text", "p_layout" "text", "p_orientation" "text", "p_start_fullscreen" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_kitchen_settings"("p_division_location_id" "uuid", "p_auto_accept_online" boolean, "p_auto_accept_pos" boolean, "p_warning_minutes" integer, "p_late_minutes" integer, "p_scheduled_lead_minutes" integer, "p_alert_minutes" integer, "p_alert_recipients" "uuid"[], "p_sound_on_new" boolean, "p_show_upcoming" boolean, "p_ready_visible_minutes" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_kitchen_settings"("p_division_location_id" "uuid", "p_auto_accept_online" boolean, "p_auto_accept_pos" boolean, "p_warning_minutes" integer, "p_late_minutes" integer, "p_scheduled_lead_minutes" integer, "p_alert_minutes" integer, "p_alert_recipients" "uuid"[], "p_sound_on_new" boolean, "p_show_upcoming" boolean, "p_ready_visible_minutes" integer) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_location_details"("p_division_location_id" "uuid", "p_details" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_location_details"("p_division_location_id" "uuid", "p_details" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_modifier_group"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_modifier_group"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_offer"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_offer"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_offering"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_offering"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_outlet_hours"("p_division_location_id" "uuid", "p_hours" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_outlet_hours"("p_division_location_id" "uuid", "p_hours" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_outlet_ordering"("p_division_location_id" "uuid", "p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_outlet_ordering"("p_division_location_id" "uuid", "p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_product"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_product"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_promo_code"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_promo_code"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_reward_program"("p_division_id" "uuid", "p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_reward_program"("p_division_id" "uuid", "p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_permission_keys" "text"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_role"("p_role_id" "uuid", "p_name" "text", "p_description" "text", "p_permission_keys" "text"[]) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_special_day"("p_division_location_id" "uuid", "p_date" "date", "p_closed" boolean, "p_hours" "jsonb", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_special_day"("p_division_location_id" "uuid", "p_date" "date", "p_closed" boolean, "p_hours" "jsonb", "p_note" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_staff_details"("p_staff_member_id" "uuid", "p_details" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_staff_details"("p_staff_member_id" "uuid", "p_details" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."save_till_registration"("p_location_id" "uuid", "p_required" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."save_till_registration"("p_location_id" "uuid", "p_required" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."sell_at_counter"("p_order" "jsonb", "p_method" "public"."payment_method", "p_received_cents" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."sell_at_counter"("p_order" "jsonb", "p_method" "public"."payment_method", "p_received_cents" bigint) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."set_default_workspace"("p_staff_member_id" "uuid", "p_workspace_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."set_default_workspace"("p_staff_member_id" "uuid", "p_workspace_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."set_kds_kiosk"("p_device_id" "uuid", "p_kiosk" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."set_kds_kiosk"("p_device_id" "uuid", "p_kiosk" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."set_low_stock"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."set_low_stock"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."set_modifier_option_available"("p_option_id" "uuid", "p_available" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."set_modifier_option_available"("p_option_id" "uuid", "p_available" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."set_offering_availability"("p_offering_id" "uuid", "p_division_location_id" "uuid", "p_available" boolean, "p_until" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."set_offering_availability"("p_offering_id" "uuid", "p_division_location_id" "uuid", "p_available" boolean, "p_until" timestamp with time zone) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."set_offering_price"("p_offering_id" "uuid", "p_variant_id" "uuid", "p_price_cents" bigint, "p_location_id" "uuid", "p_effective_from" timestamp with time zone, "p_compare_at_cents" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."set_offering_price"("p_offering_id" "uuid", "p_variant_id" "uuid", "p_price_cents" bigint, "p_location_id" "uuid", "p_effective_from" timestamp with time zone, "p_compare_at_cents" bigint) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."set_promotion_active"("p_kind" "text", "p_id" "uuid", "p_active" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."set_promotion_active"("p_kind" "text", "p_id" "uuid", "p_active" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "api"."set_staff_status"("p_staff_member_id" "uuid", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."set_staff_status"("p_staff_member_id" "uuid", "p_status" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."set_tax_rate"("p_tax_category_id" "uuid", "p_rate_bps" integer, "p_confirmed" boolean, "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."set_tax_rate"("p_tax_category_id" "uuid", "p_rate_bps" integer, "p_confirmed" boolean, "p_note" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."staff_customer"("p_customer_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."staff_customer"("p_customer_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."staff_customers"("p_query" "text", "p_blocked_only" boolean, "p_offset" integer, "p_kind" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."staff_customers"("p_query" "text", "p_blocked_only" boolean, "p_offset" integer, "p_kind" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."staff_list"("p_query" "text", "p_status" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."staff_list"("p_query" "text", "p_status" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."staff_member"("p_staff_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."staff_member"("p_staff_member_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."staff_options"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."staff_options"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."staff_password_changed"("p_auth_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."staff_password_changed"("p_auth_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "api"."staff_roles"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."staff_roles"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."staff_session_join"("p_session_id" "uuid", "p_family_id" "uuid", "p_app" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."staff_session_join"("p_session_id" "uuid", "p_family_id" "uuid", "p_app" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."staff_session_start"("p_session_id" "uuid", "p_app" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."staff_session_start"("p_session_id" "uuid", "p_app" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."staff_sign_in_begin"("p_username" "text", "p_ip_hash" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."staff_sign_in_begin"("p_username" "text", "p_ip_hash" "text") TO "service_role";



REVOKE ALL ON FUNCTION "api"."staff_sign_in_finish"("p_attempt_id" bigint, "p_succeeded" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."staff_sign_in_finish"("p_attempt_id" bigint, "p_succeeded" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "api"."stock_activity"("p" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."stock_activity"("p" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."stock_levels"("p_outlet_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."stock_levels"("p_outlet_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."tax_rates_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."tax_rates_admin"() TO "authenticated";



REVOKE ALL ON FUNCTION "api"."transition_fulfillment"("p_group_id" "uuid", "p_to" "public"."fulfillment_status", "p_expected_version" integer, "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."transition_fulfillment"("p_group_id" "uuid", "p_to" "public"."fulfillment_status", "p_expected_version" integer, "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."unblock_customer"("p_customer_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."unblock_customer"("p_customer_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."update_customer_contact"("p_customer_id" "uuid", "p_full_name" "text", "p_phone" "text", "p_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."update_customer_contact"("p_customer_id" "uuid", "p_full_name" "text", "p_phone" "text", "p_email" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "api"."update_group_pickup"("p_group_id" "uuid", "p_expected_version" integer, "p_scheduled_for" timestamp with time zone, "p_phone" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "api"."update_group_pickup"("p_group_id" "uuid", "p_expected_version" integer, "p_scheduled_for" timestamp with time zone, "p_phone" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."add_companion_grants"("p_grant_id" "uuid", "p_only" "text"[]) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."add_outlet_offerings"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."add_staff_role"("p_staff_member_id" "uuid", "p_role_key" "text", "p_division_id" "uuid", "p_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."alert_missed_orders"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."allocate"("p_total" bigint, "p_weights" bigint[]) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."apply_movement"("p_inventory_location_id" "uuid", "p_variant_id" "uuid", "p_quantity" numeric, "p_reason" "public"."movement_reason", "p_allow_negative" boolean, "p_order_item_id" "uuid", "p_note" "text", "p_unit_cost_cents" bigint) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."apply_savings"("p_cart" "jsonb", "p_ctx" "jsonb", "p" "jsonb", "p_place" boolean) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."assert_banner_room"("p_division_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."assert_cloud_owner"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."assert_keys"("p" "jsonb", "p_allowed" "text"[], "p_what" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."assert_offering_sellable"("p_offering_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."assert_owner"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."audit"("p_action" "text", "p_entity_type" "text", "p_entity_id" "uuid", "p_before" "jsonb", "p_after" "jsonb", "p_division_id" "uuid", "p_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."best_offer"("p_division_id" "uuid", "p_offering_id" "uuid", "p_price_cents" bigint, "p_compare_at_cents" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."best_offer"("p_division_id" "uuid", "p_offering_id" "uuid", "p_price_cents" bigint, "p_compare_at_cents" bigint) TO "anon";
GRANT ALL ON FUNCTION "private"."best_offer"("p_division_id" "uuid", "p_offering_id" "uuid", "p_price_cents" bigint, "p_compare_at_cents" bigint) TO "authenticated";



REVOKE ALL ON FUNCTION "private"."can_edit_location"("p_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."deployment_origin"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."deployment_site_id"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "public"."uuid_v7"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."uuid_v7"() TO "service_role";
GRANT ALL ON FUNCTION "public"."uuid_v7"() TO "anon";
GRANT ALL ON FUNCTION "public"."uuid_v7"() TO "authenticated";



GRANT ALL ON TABLE "public"."orders" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("order_ref") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("location_id") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("business_date") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("daily_number") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("display_number") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("public_token_hash") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("customer_id") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("channel") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("origin_app") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("external_source") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("external_reference") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("pos_device_id") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("related_order_id") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("status") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("payment_status") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("contact_name") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("contact_email") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("contact_phone_e164") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("subtotal_cents") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("discount_cents") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("tax_cents") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("fee_cents") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("tip_cents") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("total_cents") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("currency") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("customer_note") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("placed_at") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("cancelled_at") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("cancelled_by") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("cancel_reason") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("updated_at") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("pay_online") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("paid_online_at") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("catalogue_version") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("owner_site_id") ON TABLE "public"."orders" TO "authenticated";



GRANT SELECT("origin") ON TABLE "public"."orders" TO "authenticated";



REVOKE ALL ON FUNCTION "private"."can_see_pos_order"("p_order" "public"."orders") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."can_see_staff"("p_staff_member_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."can_write_banner_image"("p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."can_write_banner_image"("p_name" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."can_write_product_image"("p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."can_write_product_image"("p_name" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."cancel_unpaid_card_order"("p_order_id" "uuid", "p_reason" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."card_payment_closed"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."card_state_rank"("p_state" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_assignment_scope"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_customer_auth_user"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_group_outlet"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_item_division"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_kitchen_offering"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_new_staff_fields"("p_username" "text", "p_display_name" "text", "p_roles" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_offering_outlet"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_offering_price"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_offering_sellable"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_offering_stock"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_order_totals"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_product_variants"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_quantity"("p_variant_id" "uuid", "p_quantity" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_refund_total"() FROM PUBLIC;



GRANT ALL ON TABLE "public"."roles" TO "service_role";
GRANT SELECT ON TABLE "public"."roles" TO "authenticated";



REVOKE ALL ON FUNCTION "private"."check_role_scope"("p_role" "public"."roles", "p_division_id" "uuid", "p_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_same_division"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_staff_auth_user"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."check_workspace_permissions"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."clean_staff_details"("p_details" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."clear_address_point"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."clock_time"("p" "text", "p_closing" boolean) FROM PUBLIC;



GRANT ALL ON TABLE "public"."fulfillment_groups" TO "service_role";
GRANT SELECT ON TABLE "public"."fulfillment_groups" TO "authenticated";



REVOKE ALL ON FUNCTION "private"."collect_by"("p_group" "public"."fulfillment_groups") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."consume_approval"("p_approval_id" "uuid", "p_action_key" "text", "p_target_type" "text", "p_target_id" "uuid", "p_division_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."create_product"("p" "jsonb", "p_division_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."create_reward_program"() FROM PUBLIC;



GRANT ALL ON TABLE "public"."offering_prices" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."offering_prices" TO "anon";
GRANT SELECT("id") ON TABLE "public"."offering_prices" TO "authenticated";



GRANT SELECT("offering_id") ON TABLE "public"."offering_prices" TO "anon";
GRANT SELECT("offering_id") ON TABLE "public"."offering_prices" TO "authenticated";



GRANT SELECT("variant_id") ON TABLE "public"."offering_prices" TO "anon";
GRANT SELECT("variant_id") ON TABLE "public"."offering_prices" TO "authenticated";



GRANT SELECT("location_id") ON TABLE "public"."offering_prices" TO "anon";
GRANT SELECT("location_id") ON TABLE "public"."offering_prices" TO "authenticated";



GRANT SELECT("price_cents") ON TABLE "public"."offering_prices" TO "anon";
GRANT SELECT("price_cents") ON TABLE "public"."offering_prices" TO "authenticated";



GRANT SELECT("compare_at_cents") ON TABLE "public"."offering_prices" TO "anon";
GRANT SELECT("compare_at_cents") ON TABLE "public"."offering_prices" TO "authenticated";



GRANT SELECT("currency") ON TABLE "public"."offering_prices" TO "anon";
GRANT SELECT("currency") ON TABLE "public"."offering_prices" TO "authenticated";



GRANT SELECT("effective") ON TABLE "public"."offering_prices" TO "anon";
GRANT SELECT("effective") ON TABLE "public"."offering_prices" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."offering_prices" TO "anon";
GRANT SELECT("created_at") ON TABLE "public"."offering_prices" TO "authenticated";



REVOKE ALL ON FUNCTION "private"."current_price"("p_offering_id" "uuid", "p_variant_id" "uuid", "p_location_id" "uuid", "p_at" timestamp with time zone) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."custom_role"("p_role_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."customer_auth_throttled"("p_kind" "text", "p_email_hash" "text", "p_ip_hash" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."customer_can_cancel"("p_order_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."customer_cancel"("p_order_id" "uuid") FROM PUBLIC;



GRANT ALL ON TABLE "public"."customers" TO "service_role";
GRANT SELECT ON TABLE "public"."customers" TO "authenticated";



REVOKE ALL ON FUNCTION "private"."customer_for_update"("p_customer_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."customer_order_view"("p_order_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."cutoff_approvals"("p" "jsonb", "p_key" "uuid", "p_consume" boolean) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."daily_number"("p_origin" "public"."record_origin", "p_k" integer) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."delivery_quote"("p_division_location_id" "uuid", "p_latitude" numeric, "p_longitude" numeric) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."derive_order_status"("p_statuses" "public"."fulfillment_status"[], "p_holds" "public"."hold_reason"[]) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."device_allows"("p_permission" "text", "p_division_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."random_topic"() FROM PUBLIC;



GRANT ALL ON TABLE "public"."devices" TO "service_role";



REVOKE ALL ON FUNCTION "private"."device_row"("p_device_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."earn_reward_points"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."end_families_on_status_change"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."end_session_family"("p_family_id" "uuid", "p_reason" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."end_staff_sessions"("p_staff_member_id" "uuid", "p_reason" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."enforce_mutable_columns"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."event_actor"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."expire_reward_points"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."expire_uncollected"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."group_json"("p_group_id" "uuid", "p_staff" boolean) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."group_owed_cents"("p_group" "public"."fulfillment_groups") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."group_removed"("p_group_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."handle_new_auth_user"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."has_division_permission"("p_permission" "text", "p_division_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."has_permission"("p_permission" "text", "p_division_location_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."has_permission"("p_permission" "text", "p_division_location_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "private"."has_permission"("p_permission" "text", "p_division_location_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."has_platform_permission"("p_permission" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."has_platform_permission"("p_permission" "text") TO "anon";
GRANT ALL ON FUNCTION "private"."has_platform_permission"("p_permission" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."hhmm"("p" time without time zone) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."hour_ranges"("p" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."in_stock"("p_mode" "public"."inventory_mode", "p_inventory_location_id" "uuid", "p_variant_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."in_stock"("p_mode" "public"."inventory_mode", "p_inventory_location_id" "uuid", "p_variant_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "private"."in_stock"("p_mode" "public"."inventory_mode", "p_inventory_location_id" "uuid", "p_variant_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."is_last_platform_admin"("p_staff_member_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."is_staff_auth_user"("p_email" "text", "p_app_meta" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."is_staff_jwt"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."is_staff_jwt"() TO "anon";
GRANT ALL ON FUNCTION "private"."is_staff_jwt"() TO "authenticated";



REVOKE ALL ON FUNCTION "private"."issue_pairing_code"("p_device_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."item_removed"("p_item_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."jarray"("p" "jsonb", "k" "text", "max_items" integer) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."jbool"("p" "jsonb", "k" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."jint"("p" "jsonb", "k" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."jnum"("p" "jsonb", "k" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."jquantity"("p" "jsonb", "k" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."jtext"("p" "jsonb", "k" "text", "max_len" integer) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."jtimestamp"("p" "jsonb", "k" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."juuid"("p" "jsonb", "k" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."jwt_session_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."jwt_session_id"() TO "anon";
GRANT ALL ON FUNCTION "private"."jwt_session_id"() TO "authenticated";



GRANT ALL ON TABLE "public"."kds_screens" TO "service_role";



REVOKE ALL ON FUNCTION "private"."kds_board"("p_division_location_id" "uuid", "p_screen" "public"."kds_screens", "p_known" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."kds_hidden"("p_group" "public"."fulfillment_groups") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."kds_hideable"("p_group" "public"."fulfillment_groups") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."kds_ticket"("p_group" "public"."fulfillment_groups", "p_station_ids" "uuid"[]) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."kick_notifications"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."kick_payments_sweep"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."kitchen_alert_candidates"("p_division_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."limit_order_rate"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."link_guest_history"("p_account_id" "uuid", "p_email" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."link_new_guest_row"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."list_new_offering"() FROM PUBLIC;



GRANT ALL ON TABLE "public"."inventory_levels" TO "service_role";
GRANT SELECT ON TABLE "public"."inventory_levels" TO "authenticated";



REVOKE ALL ON FUNCTION "private"."lock_level"("p_inventory_location_id" "uuid", "p_variant_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."login_throttled"("p_username" "extensions"."citext", "p_ip_hash" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."low_stock_left"("p_mode" "public"."inventory_mode", "p_inventory_location_id" "uuid", "p_variant_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."low_stock_left"("p_mode" "public"."inventory_mode", "p_inventory_location_id" "uuid", "p_variant_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "private"."low_stock_left"("p_mode" "public"."inventory_mode", "p_inventory_location_id" "uuid", "p_variant_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."my_customer_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."my_customer_id"() TO "authenticated";



REVOKE ALL ON FUNCTION "private"."my_customer_ids"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."my_customer_ids"() TO "authenticated";



REVOKE ALL ON FUNCTION "private"."my_divisions"("p_permission" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."my_divisions"("p_permission" "text") TO "anon";
GRANT ALL ON FUNCTION "private"."my_divisions"("p_permission" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."my_grants"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."my_grants"() TO "anon";
GRANT ALL ON FUNCTION "private"."my_grants"() TO "authenticated";



REVOKE ALL ON FUNCTION "private"."my_live_staff_member"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."my_locations"("p_permission" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."my_locations"("p_permission" "text") TO "anon";
GRANT ALL ON FUNCTION "private"."my_locations"("p_permission" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."my_order_id"("p_order_ref" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."my_outlets"("p_permission" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."my_outlets"("p_permission" "text") TO "anon";
GRANT ALL ON FUNCTION "private"."my_outlets"("p_permission" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."my_pos_offerings"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."my_pos_offerings"() TO "anon";
GRANT ALL ON FUNCTION "private"."my_pos_offerings"() TO "authenticated";



REVOKE ALL ON FUNCTION "private"."my_pos_outlets"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."my_pos_outlets"() TO "anon";
GRANT ALL ON FUNCTION "private"."my_pos_outlets"() TO "authenticated";



REVOKE ALL ON FUNCTION "private"."my_pos_session"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."my_session_family"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."my_session_family"() TO "anon";
GRANT ALL ON FUNCTION "private"."my_session_family"() TO "authenticated";



REVOKE ALL ON FUNCTION "private"."my_staff_id"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."new_device_token"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."next_daily_number"("p_location_id" "uuid", "p_business_date" "date") FROM PUBLIC;



GRANT ALL ON TABLE "public"."notification_outbox" TO "service_role";



REVOKE ALL ON FUNCTION "private"."notification_view"("p_row" "public"."notification_outbox") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."offering_available"("p_offering_id" "uuid", "p_division_location_id" "uuid", "p_variant_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."on_auth_user_became_staff"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."on_customer_email_confirmed"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."online_divisions"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."online_divisions"() TO "anon";
GRANT ALL ON FUNCTION "private"."online_divisions"() TO "authenticated";



REVOKE ALL ON FUNCTION "private"."online_outlets"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."online_outlets"() TO "anon";
GRANT ALL ON FUNCTION "private"."online_outlets"() TO "authenticated";



REVOKE ALL ON FUNCTION "private"."order_collection"("p_order_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."order_context"("p" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."order_due_cents"("p_order_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."order_options"("p" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."order_owed_cents"("p_order_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."order_result"("p_order_id" "uuid", "p_token" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."order_token"("p_order_id" "uuid", "p_idempotency_key" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."outlet_is_open"("p_division_location_id" "uuid", "p_at" timestamp with time zone) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."payment_work_due"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."pos_idle_minutes"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."pos_order_json"("p_order_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."pos_terminal"("p_location_id" "uuid", "p_needed" boolean) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."prepare_offering"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."prepare_offering_stock"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."price_cart"("p_cart" "jsonb", "p_order_discount_cents" bigint, "p_tip_bps" integer) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."product_image_variant_check"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."promotion_amount"("p" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."promotion_dates"("p" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."promotion_row"("p_kind" "text", "p_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."promotion_state"("p_active" boolean, "p_starts" timestamp with time zone, "p_ends" timestamp with time zone) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."promotions_allowed"("p_division_id" "uuid", "p_permission" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."protect_columns"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."public_offerings"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."public_offerings"() TO "anon";
GRANT ALL ON FUNCTION "private"."public_offerings"() TO "authenticated";



REVOKE ALL ON FUNCTION "private"."purge_old_records"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."put_staff_details"("p_staff_member_id" "uuid", "p_clean" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."queue_order_adjusted"("p_order_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."queue_order_ready"("p_order_id" "uuid", "p_trigger" "text") FROM PUBLIC;



GRANT ALL ON TABLE "public"."payments" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("order_id") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("method") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("status") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("amount_cents") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("currency") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("provider") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("provider_reference") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("collected_on_device_id") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("received_cents") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("change_cents") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("card_brand") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("card_last4") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("succeeded_at") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("updated_at") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("livemode") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("expires_at") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("provider_state") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("provider_state_at") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("failure_message") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("wallet") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("owner_site_id") ON TABLE "public"."payments" TO "authenticated";



GRANT SELECT("origin") ON TABLE "public"."payments" TO "authenticated";



REVOKE ALL ON FUNCTION "private"."queue_part_refund"("p_payment" "public"."payments", "p_kind" "public"."refund_kind", "p_amount" bigint, "p_reason" "text", "p_staff" "uuid", "p_group_id" "uuid", "p_removal_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."queue_refund"("p_payment" "public"."payments", "p_kind" "public"."refund_kind", "p_amount" bigint, "p_reason" "text", "p_staff" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."random_code"("p_length" integer) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."recent_totp"("p_seconds" integer) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."refresh_order_status"("p_order_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."refresh_payment_status"("p_order_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."refund_committed"("p_payment_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."refund_excess"("p_order_id" "uuid", "p_group_id" "uuid", "p_removal_id" "uuid", "p_reason" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."refund_status_from_provider"("p_status" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."reject_blocked_online_order"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."reject_change"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."release_due_groups"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."release_paid_order"("p_order_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."request_device_token"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."request_header"("p_name" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_customer_manager"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_customer_viewer"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_device"("p_capability" "public"."device_capability") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_device_manager"("p_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_display_manager"("p_location_id" "uuid", "p_division_location_id" "uuid", "p_kind" "public"."device_kind") FROM PUBLIC;



GRANT ALL ON TABLE "public"."division_locations" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("id") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("division_id") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("division_id") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("location_id") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("location_id") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("is_active") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("is_active") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("online_ordering_enabled") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("online_ordering_enabled") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("pos_enabled") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("pos_enabled") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("allow_guest_checkout") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("allow_guest_checkout") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("ordering_paused_until") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("ordering_paused_until") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("last_order_cutoff_minutes") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("last_order_cutoff_minutes") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("pickup_enabled") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("pickup_enabled") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("delivery_enabled") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("delivery_enabled") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("delivery_fee_cents") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("delivery_fee_cents") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("delivery_minimum_cents") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("delivery_minimum_cents") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("free_delivery_threshold_cents") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("free_delivery_threshold_cents") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("currency") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("currency") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("prep_minutes_min") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("prep_minutes_min") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("prep_minutes_max") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("prep_minutes_max") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("customer_cancel_window_minutes") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("customer_cancel_window_minutes") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("allowed_pos_methods") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("allowed_pos_methods") ON TABLE "public"."division_locations" TO "authenticated";



GRANT SELECT("collection_deadline_minutes") ON TABLE "public"."division_locations" TO "anon";
GRANT SELECT("collection_deadline_minutes") ON TABLE "public"."division_locations" TO "authenticated";



REVOKE ALL ON FUNCTION "private"."require_online_pauser"("p_division_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_outlet_settings_editor"("p_division_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_pos_unlocked"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_price_permission"("p_division_id" "uuid", "p_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_promotions"("p_division_id" "uuid", "p_permission" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_staff_admin"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."require_tax_admin"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."resolve_cart"("p" "jsonb", "p_ctx" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."restore_availability"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."return_reward_points"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."reverse_reward_points"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."reward_account"("p_customer_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."reward_balance"("p_customer_id" "uuid", "p_division_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."reward_expires_at"("p_customer_id" "uuid", "p_division_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."route_print_jobs"("p_trigger" "text", "p_order_id" "uuid", "p_group_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."sales_report_for"("p_outlet_ids" "uuid"[], "p_from" "date", "p_to" "date") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."save_variants"("p_product_id" "uuid", "p_variants" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."savings_summary"("p_cart" "jsonb", "p_priced" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."set_inventory_location_site"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."set_price"("p_offering_id" "uuid", "p_variant_id" "uuid", "p_location_id" "uuid", "p_price_cents" bigint, "p_compare_at_cents" bigint, "p_from" timestamp with time zone) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."short_name"("p_name" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."signal_group"("p_group_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."signal_order"("p_order_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."signal_outlet_screens"("p_division_location_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."slugify"("p_text" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."split_cents"("p_total" bigint, "p_weights" bigint[]) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."staff_access_json"("p_staff_member_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."staff_holds_at"("p_staff_member_id" "uuid", "p_division_id" "uuid", "p_location_id" "uuid", "p_until" timestamp with time zone) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."staff_member_grants"("p_staff_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."staff_member_grants"("p_staff_member_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "private"."staff_member_grants"("p_staff_member_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."staff_member_outlets"("p_staff_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."staff_member_outlets"("p_staff_member_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "private"."staff_member_outlets"("p_staff_member_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "private"."staff_mfa_ok"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."staff_mfa_ok"() TO "anon";
GRANT ALL ON FUNCTION "private"."staff_mfa_ok"() TO "authenticated";



REVOKE ALL ON FUNCTION "private"."staff_roles_json"("p_staff_member_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."staff_session_is_fresh"() FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."staff_session_is_fresh"() TO "anon";
GRANT ALL ON FUNCTION "private"."staff_session_is_fresh"() TO "authenticated";



GRANT ALL ON TABLE "public"."staff_members" TO "service_role";
GRANT SELECT ON TABLE "public"."staff_members" TO "authenticated";



REVOKE ALL ON FUNCTION "private"."staff_target"("p_staff_member_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."staff_workspace_instances"("p_staff_member_id" "uuid", "p_mfa_ok" boolean) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."stamp_pos_terminal"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."stock_item"("p_outlet_id" "uuid", "p_variant_id" "uuid", "p_permission" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."stock_quantity"("p" "jsonb", "p_key" "text", "p_label" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."sync_applying"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."tax_location_id"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."touch_updated_at"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."track_offering_stock"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."transition_fulfillment"("p_group_id" "uuid", "p_to" "public"."fulfillment_status", "p_expected_version" integer, "p_reason" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."us_time_zones"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."validate_timezone"() FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."with_needed_permissions"("p_keys" "text"[], "p_held" "text"[]) FROM PUBLIC;



REVOKE ALL ON FUNCTION "private"."workspace_instances_from"("p_staff_member_id" "uuid", "p_mfa_ok" boolean, "p_roles_only" boolean) FROM PUBLIC;



GRANT ALL ON TABLE "public"."order_item_removals" TO "service_role";



GRANT ALL ON TABLE "public"."order_items" TO "service_role";
GRANT SELECT ON TABLE "public"."order_items" TO "authenticated";



GRANT ALL ON TABLE "public"."allocation_reservations" TO "service_role";



GRANT ALL ON TABLE "public"."approvals" TO "service_role";
GRANT SELECT ON TABLE "public"."approvals" TO "authenticated";



GRANT ALL ON TABLE "public"."audit_logs" TO "service_role";
GRANT SELECT ON TABLE "public"."audit_logs" TO "authenticated";



GRANT ALL ON TABLE "public"."categories" TO "service_role";
GRANT SELECT ON TABLE "public"."categories" TO "anon";
GRANT SELECT ON TABLE "public"."categories" TO "authenticated";



GRANT ALL ON TABLE "public"."category_assignments" TO "service_role";
GRANT SELECT ON TABLE "public"."category_assignments" TO "anon";
GRANT SELECT ON TABLE "public"."category_assignments" TO "authenticated";



GRANT ALL ON TABLE "public"."customer_addresses" TO "service_role";
GRANT SELECT ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT INSERT("customer_id") ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT INSERT("label"),UPDATE("label") ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT INSERT("line1"),UPDATE("line1") ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT INSERT("line2"),UPDATE("line2") ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT INSERT("city"),UPDATE("city") ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT INSERT("region"),UPDATE("region") ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT INSERT("postal_code"),UPDATE("postal_code") ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT INSERT("country"),UPDATE("country") ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT INSERT("delivery_instructions"),UPDATE("delivery_instructions") ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT INSERT("is_default"),UPDATE("is_default") ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT UPDATE("archived_at") ON TABLE "public"."customer_addresses" TO "authenticated";



GRANT ALL ON TABLE "public"."customer_notes" TO "service_role";



GRANT ALL ON TABLE "public"."delivery_fee_tiers" TO "service_role";
GRANT SELECT ON TABLE "public"."delivery_fee_tiers" TO "anon";
GRANT SELECT ON TABLE "public"."delivery_fee_tiers" TO "authenticated";



GRANT ALL ON TABLE "public"."division_location_hours" TO "service_role";
GRANT SELECT ON TABLE "public"."division_location_hours" TO "anon";
GRANT SELECT ON TABLE "public"."division_location_hours" TO "authenticated";



GRANT ALL ON TABLE "public"."division_location_special_hours" TO "service_role";
GRANT SELECT ON TABLE "public"."division_location_special_hours" TO "anon";
GRANT SELECT ON TABLE "public"."division_location_special_hours" TO "authenticated";



GRANT ALL ON TABLE "public"."division_offerings" TO "service_role";
GRANT SELECT ON TABLE "public"."division_offerings" TO "anon";
GRANT SELECT ON TABLE "public"."division_offerings" TO "authenticated";



GRANT ALL ON TABLE "public"."divisions" TO "service_role";
GRANT SELECT ON TABLE "public"."divisions" TO "anon";
GRANT SELECT ON TABLE "public"."divisions" TO "authenticated";



GRANT ALL ON TABLE "public"."inventory_locations" TO "service_role";
GRANT SELECT ON TABLE "public"."inventory_locations" TO "authenticated";



GRANT ALL ON TABLE "public"."inventory_movements" TO "service_role";
GRANT SELECT ON TABLE "public"."inventory_movements" TO "authenticated";



GRANT ALL ON TABLE "public"."kds_hidden_groups" TO "service_role";



GRANT ALL ON TABLE "public"."kds_item_picks" TO "service_role";



GRANT ALL ON TABLE "public"."kitchen_alert_recipients" TO "service_role";



GRANT ALL ON TABLE "public"."kitchen_offering_settings" TO "service_role";
GRANT SELECT ON TABLE "public"."kitchen_offering_settings" TO "anon";
GRANT SELECT ON TABLE "public"."kitchen_offering_settings" TO "authenticated";



GRANT ALL ON TABLE "public"."locations" TO "service_role";
GRANT SELECT ON TABLE "public"."locations" TO "anon";
GRANT SELECT ON TABLE "public"."locations" TO "authenticated";



GRANT ALL ON TABLE "public"."modifier_groups" TO "service_role";
GRANT SELECT ON TABLE "public"."modifier_groups" TO "anon";
GRANT SELECT ON TABLE "public"."modifier_groups" TO "authenticated";



GRANT ALL ON TABLE "public"."modifier_options" TO "service_role";
GRANT SELECT ON TABLE "public"."modifier_options" TO "anon";
GRANT SELECT ON TABLE "public"."modifier_options" TO "authenticated";



GRANT ALL ON TABLE "public"."offer_targets" TO "service_role";



GRANT ALL ON TABLE "public"."offering_locations" TO "service_role";
GRANT SELECT ON TABLE "public"."offering_locations" TO "anon";
GRANT SELECT ON TABLE "public"."offering_locations" TO "authenticated";



GRANT ALL ON TABLE "public"."offering_modifier_groups" TO "service_role";
GRANT SELECT ON TABLE "public"."offering_modifier_groups" TO "anon";
GRANT SELECT ON TABLE "public"."offering_modifier_groups" TO "authenticated";



GRANT ALL ON TABLE "public"."offers" TO "service_role";



GRANT ALL ON TABLE "public"."order_events" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."order_events" TO "authenticated";



GRANT SELECT("order_id") ON TABLE "public"."order_events" TO "authenticated";



GRANT SELECT("fulfillment_group_id") ON TABLE "public"."order_events" TO "authenticated";



GRANT SELECT("event_type") ON TABLE "public"."order_events" TO "authenticated";



GRANT SELECT("from_status") ON TABLE "public"."order_events" TO "authenticated";



GRANT SELECT("to_status") ON TABLE "public"."order_events" TO "authenticated";



GRANT SELECT("actor_kind") ON TABLE "public"."order_events" TO "authenticated";



GRANT SELECT("device_id") ON TABLE "public"."order_events" TO "authenticated";



GRANT SELECT("note") ON TABLE "public"."order_events" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."order_events" TO "authenticated";



GRANT SELECT("owner_site_id") ON TABLE "public"."order_events" TO "authenticated";



GRANT SELECT("origin") ON TABLE "public"."order_events" TO "authenticated";



GRANT ALL ON TABLE "public"."order_item_modifiers" TO "service_role";
GRANT SELECT ON TABLE "public"."order_item_modifiers" TO "authenticated";



GRANT ALL ON TABLE "public"."order_savings" TO "service_role";



GRANT ALL ON TABLE "public"."outlet_availability" TO "service_role";
GRANT SELECT ON TABLE "public"."outlet_availability" TO "anon";
GRANT SELECT ON TABLE "public"."outlet_availability" TO "authenticated";



GRANT ALL ON TABLE "public"."payment_disputes" TO "service_role";



GRANT ALL ON TABLE "public"."payment_events" TO "service_role";



GRANT ALL ON TABLE "public"."permissions" TO "service_role";
GRANT SELECT ON TABLE "public"."permissions" TO "authenticated";



GRANT ALL ON TABLE "public"."platform_settings" TO "service_role";
GRANT SELECT ON TABLE "public"."platform_settings" TO "anon";
GRANT SELECT ON TABLE "public"."platform_settings" TO "authenticated";



GRANT ALL ON TABLE "public"."prep_stations" TO "service_role";
GRANT SELECT ON TABLE "public"."prep_stations" TO "authenticated";



GRANT ALL ON TABLE "public"."product_images" TO "service_role";
GRANT SELECT ON TABLE "public"."product_images" TO "anon";
GRANT SELECT ON TABLE "public"."product_images" TO "authenticated";



GRANT ALL ON TABLE "public"."product_variants" TO "service_role";
GRANT SELECT ON TABLE "public"."product_variants" TO "anon";
GRANT SELECT ON TABLE "public"."product_variants" TO "authenticated";



GRANT ALL ON TABLE "public"."products" TO "service_role";
GRANT SELECT ON TABLE "public"."products" TO "anon";
GRANT SELECT ON TABLE "public"."products" TO "authenticated";



GRANT ALL ON TABLE "public"."profiles" TO "service_role";
GRANT SELECT ON TABLE "public"."profiles" TO "authenticated";



GRANT ALL ON TABLE "public"."promo_banners" TO "service_role";



GRANT ALL ON TABLE "public"."promo_codes" TO "service_role";



GRANT ALL ON TABLE "public"."refunds" TO "service_role";



GRANT ALL ON TABLE "public"."review_flags" TO "service_role";



GRANT ALL ON TABLE "public"."reward_ledger" TO "service_role";



GRANT ALL ON TABLE "public"."reward_programs" TO "service_role";



GRANT ALL ON TABLE "public"."role_permissions" TO "service_role";
GRANT SELECT ON TABLE "public"."role_permissions" TO "authenticated";



GRANT ALL ON TABLE "public"."sellable_items" TO "service_role";
GRANT SELECT ON TABLE "public"."sellable_items" TO "anon";
GRANT SELECT ON TABLE "public"."sellable_items" TO "authenticated";



GRANT ALL ON TABLE "public"."sites" TO "service_role";



GRANT ALL ON TABLE "public"."staff_permission_grants" TO "service_role";
GRANT SELECT ON TABLE "public"."staff_permission_grants" TO "authenticated";



GRANT ALL ON TABLE "public"."staff_role_assignments" TO "service_role";
GRANT SELECT ON TABLE "public"."staff_role_assignments" TO "authenticated";



GRANT ALL ON TABLE "public"."stock_allocations" TO "service_role";



GRANT ALL ON TABLE "public"."tax_categories" TO "service_role";
GRANT SELECT ON TABLE "public"."tax_categories" TO "anon";
GRANT SELECT ON TABLE "public"."tax_categories" TO "authenticated";



GRANT ALL ON TABLE "public"."tax_rates" TO "service_role";
GRANT SELECT ON TABLE "public"."tax_rates" TO "anon";
GRANT SELECT ON TABLE "public"."tax_rates" TO "authenticated";



GRANT ALL ON TABLE "public"."workspaces" TO "service_role";
GRANT SELECT ON TABLE "public"."workspaces" TO "authenticated";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";







