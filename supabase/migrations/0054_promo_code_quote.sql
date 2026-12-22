-- M3.5 follow-up (ADR-079): a promo code limited per customer is checked against the customer
-- only when the order knows who they are. A guest applying a code at checkout before typing an
-- email or phone gets the code's price in the quote; api.place_order still refuses the order when
-- it has no customer, email or phone, and counts the uses under the code's lock (unchanged).

create or replace function private.apply_savings(p_cart jsonb, p_ctx jsonb, p jsonb, p_place boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;
revoke all on function private.apply_savings(jsonb, jsonb, jsonb, boolean) from public, anon, authenticated;
