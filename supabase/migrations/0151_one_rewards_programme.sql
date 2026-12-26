-- 0151: one rewards programme for the whole business (ADR-135).
--
-- Rewards were one programme per division (ADR-079): points earned at the Kitchen could not be
-- spent at the Store. The owner wants one: customers earn on Kitchen and Store orders alike,
-- hold one balance, and a reward comes off the whole order, both parts.
--
-- 1. public.reward_programs holds one row, the business's; its division column goes. It keeps
--    the settings of the programme that was on (the Kitchen's when both or neither were).
-- 2. reward_ledger still says where points were earned (division_id), but a balance and its
--    reset date are the customer's across every division. A reward spent, an adjustment and a
--    reset belong to no division.
-- 3. order_savings: a reward belongs to no division; a code still does.
-- 4. Points spent come back when the whole order is cancelled.
-- 5. Changing the programme needs promotions.manage in every active division (the admin, or a
--    manager of all of them); adjusting a customer's points needs customers.manage anywhere.

-- At a shop server the programme is reference data that only syncing changes.
select set_config('makola.sync_apply', case when private.deployment_site_id() is null then '' else 'on' end, true);
delete from public.reward_programs
where id <> (select r.id from public.reward_programs r join public.divisions d on d.id = r.division_id
             order by r.is_active desc, (d.code = 'kitchen') desc, r.updated_at desc limit 1);

drop trigger divisions_reward_program on public.divisions;
drop function private.create_reward_program();
alter table public.reward_programs drop column division_id;
create unique index reward_programs_one on public.reward_programs ((true));
insert into public.reward_programs default values on conflict do nothing;
select set_config('makola.sync_apply', '', true);
comment on table public.reward_programs is 'The rewards programme: one row, for the whole business (ADR-135)';

alter table public.reward_ledger alter column division_id drop not null;
comment on column public.reward_ledger.division_id is
  'Where the points were earned (or given back); null for a reward spent, an adjustment or a reset (ADR-135)';
alter table public.order_savings alter column division_id drop not null;
alter table public.order_savings add constraint order_savings_division_check check (kind = 'reward' or division_id is not null);
comment on column public.order_savings.division_id is 'The code''s division; null for a reward, which is the whole order''s (ADR-135)';

-- A customer's points and the day they would reset: across every division.
create function private.reward_balance(p_customer_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(points), 0)::bigint from public.reward_ledger where customer_id = p_customer_id;
$$;
revoke all on function private.reward_balance(uuid) from public, anon, authenticated;

create function private.reward_expires_at(p_customer_id uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(max(created_at) filter (where kind in ('earn', 'redeem')), max(created_at)) + interval '12 months'
  from public.reward_ledger where customer_id = p_customer_id;
$$;
revoke all on function private.reward_expires_at(uuid) from public, anon, authenticated;

-- Whether the person may change the programme: promotions.manage in every active division.
create function private.manages_rewards()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.divisions d where d.is_active)
     and not exists (select 1 from public.divisions d
                     where d.is_active and not private.promotions_allowed(d.id, 'promotions.manage'));
$$;
revoke all on function private.manages_rewards() from public, anon, authenticated;

-- Earned when a part is handed over, at the one programme's rate (0049, restated).
create or replace function private.earn_reward_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rp public.reward_programs;
  v_account uuid;
  v_points bigint;
  v_removed record;
begin
  if private.sync_applying() then
    return null;
  end if;
  select * into v_rp from public.reward_programs where is_active;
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

-- Reset after 12 months without earning or spending: one balance per customer.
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
  select b.customer_id, null, 'expire', -b.balance, '12 months without an order'
  from (select l.customer_id, sum(l.points) as balance from public.reward_ledger l group by l.customer_id) b
  where b.balance > 0 and private.reward_expires_at(b.customer_id) <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- The points a reward spent come back when every part of its order is cancelled.
create or replace function private.return_reward_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_redeem public.reward_ledger;
begin
  if private.sync_applying() then
    return null;
  end if;
  select l.* into v_redeem from public.reward_ledger l where l.order_id = new.order_id and l.kind = 'redeem';
  if v_redeem.id is null or exists (
    select 1 from public.fulfillment_groups g where g.order_id = new.order_id and g.status <> 'cancelled') then
    return null;
  end if;
  insert into public.reward_ledger (customer_id, division_id, kind, points, order_id)
  values (v_redeem.customer_id, v_redeem.division_id, 'return', -v_redeem.points, new.order_id)
  on conflict (order_id) where kind = 'return' do nothing;
  return null;
end;
$$;

-- A refund takes back its share of what each part earned, never below the one balance.
create or replace function private.reverse_reward_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
                    private.reward_balance(v_row.customer_id));
    if v_take > 0 then
      insert into public.reward_ledger (customer_id, division_id, kind, points, order_id, refund_id)
      values (v_row.customer_id, v_row.division_id, 'reverse', -v_take, new.order_id, new.id)
      on conflict (refund_id, division_id) where kind = 'reverse' do nothing;
    end if;
  end loop;
  return null;
end;
$$;

-- Spending a reward (0054, restated): it comes off every line of the order.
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
    -- One programme for the whole business (ADR-135): a reward comes off every line.
    select rp.* into v_rp from public.reward_programs rp where rp.is_active;
    if v_rp.id is null then
      raise exception 'MAKOLA_CODE_REJECTED: rewards are not available for these items' using errcode = 'P0001';
    end if;
    if p_place then
      perform pg_advisory_xact_lock(hashtextextended('makola.rewards:' || v_account, 0));
    end if;
    v_balance := private.reward_balance(v_account);
    if v_balance < v_rp.reward_points then
      raise exception 'MAKOLA_CODE_REJECTED: a reward needs % points', v_rp.reward_points
        using errcode = 'P0001', detail = jsonb_build_object('reward_points', v_rp.reward_points,
                                                             'balance', v_balance)::text;
    end if;
    select sum(round(((l ->> 'unit_price_cents')::numeric + (l ->> 'modifiers_unit_cents')::numeric)
                     * (l ->> 'quantity')::numeric) - (l ->> 'line_discount_cents')::bigint)::bigint
    into v_eligible
    from jsonb_array_elements(v_lines) l;
    select jsonb_agg(l || jsonb_build_object('discount_eligible', true) order by (l ->> 'index')::integer)
    into v_lines from jsonb_array_elements(v_lines) l;
    if coalesce(v_eligible, 0) <= 0 then
      raise exception 'MAKOLA_CODE_REJECTED: there is nothing left to take points off' using errcode = 'P0001';
    end if;
    v_saving := jsonb_build_object('kind', 'reward', 'status', 'applied', 'division_id', null,
                                   'customer_id', v_account, 'points', v_rp.reward_points,
                                   'amount_cents', least(v_rp.reward_value_cents, greatest(v_eligible, 0)));
  end if;

  return p_cart || jsonb_build_object('lines', v_lines, 'saving', v_saving);
end;
$$;

-- Promotions (restated): without the programme, which has its own page.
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

-- The programme, for its page (promotions.view anywhere).
create function api.reward_program()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.divisions d where private.promotions_allowed(d.id, 'promotions.view')) then
    raise exception 'MAKOLA_FORBIDDEN: you cannot see promotions here' using errcode = 'P0001';
  end if;
  return (
    select jsonb_build_object(
      'is_active', rp.is_active, 'points_per_dollar', rp.points_per_dollar, 'reward_points', rp.reward_points,
      'reward_value_cents', rp.reward_value_cents, 'updated_at', rp.updated_at,
      'can_manage', private.manages_rewards(),
      'members', (select count(distinct l.customer_id) from public.reward_ledger l),
      'points_out', (select coalesce(sum(l.points), 0) from public.reward_ledger l))
    from public.reward_programs rp);
end;
$$;
revoke all on function api.reward_program() from public, anon;
grant execute on function api.reward_program() to authenticated;

drop function api.save_reward_program(uuid, jsonb);
create function api.save_reward_program(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.reward_programs;
  v_rate bigint := private.jint(p, 'points_per_dollar');
  v_points bigint := private.jint(p, 'reward_points');
  v_value bigint := private.jint(p, 'reward_value_cents');
  v_active boolean := private.jbool(p, 'is_active');
begin
  if not private.manages_rewards() then
    raise exception 'MAKOLA_FORBIDDEN: rewards are the whole business''s: changing them needs promotions.manage in every division, with the authenticator code'
      using errcode = 'P0001';
  end if;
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
  select * into v_before from public.reward_programs for update;
  update public.reward_programs
  set is_active = v_active, points_per_dollar = v_rate, reward_points = v_points, reward_value_cents = v_value,
      updated_by = private.my_staff_id(), updated_at = now()
  where id = v_before.id;
  perform private.audit('promotion.rewards.update', 'reward_program', v_before.id, to_jsonb(v_before),
                        (select to_jsonb(r) from public.reward_programs r where r.id = v_before.id));
end;
$$;
revoke all on function api.save_reward_program(jsonb) from public, anon;
grant execute on function api.save_reward_program(jsonb) to authenticated;

drop function api.adjust_reward_points(uuid, uuid, integer, text);
create function api.adjust_reward_points(p_customer_id uuid, p_points integer, p_reason text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid := private.reward_account(p_customer_id);
  v_reason text := nullif(btrim(p_reason), '');
  v_balance bigint;
begin
  if cardinality(private.my_outlets('customers.manage')) = 0 then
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
  v_balance := private.reward_balance(v_account);
  if v_balance + p_points < 0 then
    raise exception 'MAKOLA_INVALID_INPUT: the customer has only % points', v_balance using errcode = 'P0001';
  end if;
  insert into public.reward_ledger (customer_id, division_id, kind, points, staff_id, reason)
  values (v_account, null, 'adjust', p_points, private.my_staff_id(), v_reason);
  perform private.audit('rewards.adjust', 'customer', v_account, jsonb_build_object('balance', v_balance),
                        jsonb_build_object('balance', v_balance + p_points, 'points', p_points, 'reason', v_reason));
  return v_balance + p_points;
end;
$$;
revoke all on function api.adjust_reward_points(uuid, integer, text) from public, anon;
grant execute on function api.adjust_reward_points(uuid, integer, text) to authenticated;

-- A signed-in customer's points: one programme, one balance; null while it is off and they
-- have none.
create or replace function api.my_rewards()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_customer uuid := private.my_customer_id();
  v_balance bigint;
begin
  if v_customer is null then
    raise exception 'MAKOLA_FORBIDDEN: sign in to see your points' using errcode = 'P0001';
  end if;
  v_balance := private.reward_balance(v_customer);
  return jsonb_build_object('program', (
    select jsonb_build_object(
      'is_active', rp.is_active, 'points_per_dollar', rp.points_per_dollar, 'reward_points', rp.reward_points,
      'reward_value_cents', rp.reward_value_cents, 'balance', v_balance,
      'expires_at', case when v_balance > 0 then private.reward_expires_at(v_customer) end,
      'activity', coalesce((
        select jsonb_agg(jsonb_build_object('kind', a.kind, 'points', a.points, 'created_at', a.created_at,
                                            'order_ref', a.order_ref) order by a.created_at desc)
        from (select l.kind, l.points, l.created_at, o.order_ref
              from public.reward_ledger l left join public.orders o on o.id = l.order_id
              where l.customer_id = v_customer
              order by l.created_at desc limit 20) a), '[]'::jsonb))
    from public.reward_programs rp
    where rp.is_active or exists (select 1 from public.reward_ledger l where l.customer_id = v_customer)));
end;
$$;

-- A customer's points for staff (the customer page and the till): one balance.
create or replace function api.customer_rewards(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_account uuid;
  v_balance bigint;
begin
  if cardinality(private.my_outlets('customers.view')) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: you cannot see customers' using errcode = 'P0001';
  end if;
  v_account := private.reward_account(p_customer_id);
  v_balance := case when v_account is not null then private.reward_balance(v_account) end;
  return jsonb_build_object(
    'has_account', v_account is not null,
    'can_adjust', v_account is not null and cardinality(private.my_outlets('customers.manage')) > 0,
    'program', case when v_account is null then null else (
      select jsonb_build_object(
        'is_active', rp.is_active, 'reward_points', rp.reward_points, 'reward_value_cents', rp.reward_value_cents,
        'balance', v_balance,
        'expires_at', case when v_balance > 0 then private.reward_expires_at(v_account) end,
        'activity', coalesce((
          select jsonb_agg(jsonb_build_object('kind', a.kind, 'points', a.points, 'created_at', a.created_at,
                                              'order_ref', a.order_ref, 'reason', a.reason, 'staff', a.staff)
                           order by a.created_at desc)
          from (select l.kind, l.points, l.created_at, o.order_ref, l.reason, s.display_name as staff
                from public.reward_ledger l
                left join public.orders o on o.id = l.order_id
                left join public.staff_members s on s.id = l.staff_id
                where l.customer_id = v_account
                order by l.created_at desc limit 50) a), '[]'::jsonb))
      from public.reward_programs rp
      where rp.is_active or exists (select 1 from public.reward_ledger l where l.customer_id = v_account)) end);
end;
$$;

drop function private.reward_balance(uuid, uuid);
drop function private.reward_expires_at(uuid, uuid);
