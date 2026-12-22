-- M3.5 Promotions (ADR-079): offers, promo codes, rewards and menu banners.
--
-- Owner decisions (2026-12-22):
--   * Two ways to save money, never three: an OFFER is automatic (% or $ off all dishes, some
--     categories or some dishes, with dates) and shows on the menu; a CODE is typed at checkout.
--     A code never combines with offers: the order gets whichever saves more.
--   * REWARDS: signed-in customers earn points on orders once handed over and spend a fixed
--     number of points for money off. A reward combines with offers but not with a code.
--     Points expire after 12 months without an order that earns or spends them.
--   * BANNERS: up to three on the menu at once (title, a line of text, an optional photo and
--     a button to a dish or a category), each with dates.
--   * Online and at the till. Managers and the admin manage them (promotions.manage, MFA);
--     staff see them (promotions.view).
--
-- Every price is still decided here: offers are applied to lines by private.apply_savings,
-- and the code or reward is the order discount private.price_cart already allocates
-- (ADR-032). A sale price (compare_at) and an offer never both apply: the line keeps the
-- better of the two.

-- ── Permissions ──────────────────────────────────────────────────────────────
insert into public.permissions (key, module, description, scope, is_sensitive, requires_mfa, cross_division) values
  ('promotions.view', 'promotions', 'See offers, promo codes, menu banners and the rewards programme',
   'outlet', false, false, false),
  ('promotions.manage', 'promotions',
   'Create and change offers, promo codes, menu banners and the rewards programme', 'outlet', true, true, false);

insert into public.role_permissions (role_id, permission_key)
select r.id, p.key
from public.roles r
cross join (values ('promotions.view'), ('promotions.manage')) p(key)
where r.key in ('platform_admin', 'division_manager')
   or (r.key in ('division_staff', 'viewer') and p.key = 'promotions.view');

-- True when the caller holds the permission at an outlet of the division.
create function private.promotions_allowed(p_division_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.division_locations dl
    where dl.division_id = p_division_id
      and dl.id = any ((select private.my_outlets(p_permission))::uuid[]));
$$;
revoke all on function private.promotions_allowed(uuid, text) from public, anon, authenticated;

-- ── Tables ───────────────────────────────────────────────────────────────────
-- Offers: automatic savings shown on the menu.
create table public.offers (
  id uuid primary key default public.uuid_v7(),
  division_id uuid not null references public.divisions (id),
  label text not null check (char_length(btrim(label)) between 1 and 40),
  kind text not null check (kind in ('percent', 'amount')),
  value integer not null,
  applies_to text not null check (applies_to in ('all', 'categories', 'dishes')),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'percent' and value between 1 and 90) or (kind = 'amount' and value between 1 and 100000)),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index offers_division_idx on public.offers (division_id);
create index offers_created_by_idx on public.offers (created_by);
comment on table public.offers is
  'Automatic savings on dishes (ADR-079): % or $ off each dish''s price, for all dishes, some categories or some dishes.';

create table public.offer_targets (
  id uuid primary key default public.uuid_v7(),
  offer_id uuid not null references public.offers (id) on delete cascade,
  category_id uuid references public.categories (id),
  offering_id uuid references public.division_offerings (id),
  check (num_nonnulls(category_id, offering_id) = 1)
);
create unique index offer_targets_category_key on public.offer_targets (offer_id, category_id);
create unique index offer_targets_offering_key on public.offer_targets (offer_id, offering_id);
create index offer_targets_category_idx on public.offer_targets (category_id);
create index offer_targets_offering_idx on public.offer_targets (offering_id);

-- Promo codes: typed at checkout or by a cashier; one per order.
create table public.promo_codes (
  id uuid primary key default public.uuid_v7(),
  division_id uuid not null references public.divisions (id),
  code extensions.citext not null unique check (code::text ~ '^[A-Z0-9]{4,20}$'),
  kind text not null check (kind in ('percent', 'amount')),
  value integer not null,
  min_order_cents bigint not null default 0 check (min_order_cents between 0 and 1000000),
  max_uses integer check (max_uses between 1 and 100000),
  uses_per_customer integer check (uses_per_customer between 1 and 100),
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'percent' and value between 1 and 90) or (kind = 'amount' and value between 1 and 100000)),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index promo_codes_division_idx on public.promo_codes (division_id);
create index promo_codes_created_by_idx on public.promo_codes (created_by);

-- Menu banners: at most three switched on per division (checked by api.save_banner).
create table public.promo_banners (
  id uuid primary key default public.uuid_v7(),
  division_id uuid not null references public.divisions (id),
  title text not null check (char_length(btrim(title)) between 1 and 60),
  body text check (char_length(body) <= 140),
  image_path text check (image_path ~ '^banners/[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'),
  button_label text check (char_length(btrim(button_label)) between 1 and 24),
  link_kind text not null default 'none' check (link_kind in ('none', 'dish', 'category')),
  link_offering_id uuid references public.division_offerings (id),
  link_category_id uuid references public.categories (id),
  sort_order integer not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((link_kind = 'none' and link_offering_id is null and link_category_id is null)
         or (link_kind = 'dish' and link_offering_id is not null and link_category_id is null)
         or (link_kind = 'category' and link_category_id is not null and link_offering_id is null)),
  check ((link_kind = 'none') = (button_label is null)),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index promo_banners_division_idx on public.promo_banners (division_id, sort_order);
create index promo_banners_offering_idx on public.promo_banners (link_offering_id);
create index promo_banners_category_idx on public.promo_banners (link_category_id);
create index promo_banners_created_by_idx on public.promo_banners (created_by);

-- The rewards programme of a division (one row; off until a manager turns it on).
create table public.reward_programs (
  id uuid primary key default public.uuid_v7(),
  division_id uuid not null unique references public.divisions (id),
  is_active boolean not null default false,
  points_per_dollar integer not null default 1 check (points_per_dollar between 1 and 100),
  reward_points integer not null default 100 check (reward_points between 10 and 100000),
  reward_value_cents bigint not null default 500 check (reward_value_cents between 50 and 100000),
  updated_by uuid references public.staff_members (id),
  updated_at timestamptz not null default now()
);
create index reward_programs_updated_by_idx on public.reward_programs (updated_by);
insert into public.reward_programs (division_id) select id from public.divisions;

-- The code or reward an order used (site-owned with the order, ADR-076).
create table public.order_savings (
  id uuid primary key default public.uuid_v7(),
  order_id uuid not null unique references public.orders (id),
  division_id uuid not null references public.divisions (id),
  kind text not null check (kind in ('code', 'reward')),
  promo_code_id uuid references public.promo_codes (id),
  code text,
  points integer,
  amount_cents bigint not null check (amount_cents >= 0),
  created_at timestamptz not null default now(),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin(),
  check ((kind = 'code' and promo_code_id is not null and code is not null and points is null)
         or (kind = 'reward' and points > 0 and promo_code_id is null and code is null))
);
create index order_savings_division_idx on public.order_savings (division_id);
create index order_savings_code_idx on public.order_savings (promo_code_id);
create index order_savings_owner_site_idx on public.order_savings (owner_site_id);

-- Points: an append-only ledger; a balance is the sum of a customer's rows in a division.
create table public.reward_ledger (
  id uuid primary key default public.uuid_v7(),
  customer_id uuid not null references public.customers (id),
  division_id uuid not null references public.divisions (id),
  kind text not null check (kind in ('earn', 'redeem', 'return', 'reverse', 'adjust', 'expire')),
  points integer not null check (points <> 0),
  order_id uuid references public.orders (id),
  fulfillment_group_id uuid references public.fulfillment_groups (id),
  refund_id uuid references public.refunds (id),
  staff_id uuid references public.staff_members (id),
  reason text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin(),
  check ((kind in ('earn', 'return') and points > 0) or (kind in ('redeem', 'reverse', 'expire') and points < 0)
         or kind = 'adjust'),
  check ((kind = 'earn') = (fulfillment_group_id is not null)),
  check ((kind = 'reverse') = (refund_id is not null)),
  check ((kind = 'adjust') = (staff_id is not null))
);
create index reward_ledger_customer_idx on public.reward_ledger (customer_id, division_id, created_at);
create index reward_ledger_division_idx on public.reward_ledger (division_id);
create index reward_ledger_order_idx on public.reward_ledger (order_id);
create index reward_ledger_group_idx on public.reward_ledger (fulfillment_group_id);
create index reward_ledger_refund_idx on public.reward_ledger (refund_id);
create index reward_ledger_staff_idx on public.reward_ledger (staff_id);
create index reward_ledger_owner_site_idx on public.reward_ledger (owner_site_id);
create unique index reward_ledger_one_earn on public.reward_ledger (fulfillment_group_id) where kind = 'earn';
create unique index reward_ledger_one_redeem on public.reward_ledger (order_id) where kind = 'redeem';
create unique index reward_ledger_one_return on public.reward_ledger (order_id) where kind = 'return';
create unique index reward_ledger_one_reverse on public.reward_ledger (refund_id, division_id) where kind = 'reverse';
create trigger reward_ledger_append_only before update or delete on public.reward_ledger
  for each row execute function private.reject_change();
create trigger order_savings_append_only before update or delete on public.order_savings
  for each row execute function private.reject_change();

-- Every table: RLS on with no policy (reached through api functions only), an owner rule
-- and its guard (ADR-076).
alter table public.offers enable row level security;
alter table public.offer_targets enable row level security;
alter table public.promo_codes enable row level security;
alter table public.promo_banners enable row level security;
alter table public.reward_programs enable row level security;
alter table public.order_savings enable row level security;
alter table public.reward_ledger enable row level security;

insert into sync.ownership_rules (table_name, rule, note) values
  ('offers', 'cloud', 'Promotions are set up in Admin (ADR-079)'),
  ('offer_targets', 'cloud', 'Promotions are set up in Admin (ADR-079)'),
  ('promo_codes', 'cloud', 'Promotions are set up in Admin (ADR-079)'),
  ('promo_banners', 'cloud', 'Promotions are set up in Admin (ADR-079)'),
  ('reward_programs', 'cloud', 'Promotions are set up in Admin (ADR-079)'),
  ('order_savings', 'site', 'Written with its order (ADR-079)'),
  ('reward_ledger', 'site', 'Earned and spent with orders; expiry and adjustments in the cloud (ADR-079)');

create trigger offers_cloud_owner before insert or update or delete on public.offers
  for each statement execute function private.assert_cloud_owner();
create trigger offer_targets_cloud_owner before insert or update or delete on public.offer_targets
  for each statement execute function private.assert_cloud_owner();
create trigger promo_codes_cloud_owner before insert or update or delete on public.promo_codes
  for each statement execute function private.assert_cloud_owner();
create trigger promo_banners_cloud_owner before insert or update or delete on public.promo_banners
  for each statement execute function private.assert_cloud_owner();
create trigger reward_programs_cloud_owner before insert or update or delete on public.reward_programs
  for each statement execute function private.assert_cloud_owner();
create trigger order_savings_owner before insert or update or delete on public.order_savings
  for each row execute function private.assert_owner();
create trigger reward_ledger_owner before insert or update or delete on public.reward_ledger
  for each row execute function private.assert_owner();

-- ── The best offer for a dish ────────────────────────────────────────────────
-- The saving per unit against the current price. With a sale price (compare_at above the
-- price) the offer is worked out on the regular price, and the line keeps the better of
-- the two (ADR-032): only the part of the offer beyond the sale is a saving. Among
-- several offers the largest saving wins; a tie goes to the oldest.
create function private.best_offer(p_division_id uuid, p_offering_id uuid, p_price_cents bigint,
                                   p_compare_at_cents bigint default null)
returns table (offer_id uuid, label text, kind text, value integer, unit_discount_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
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
revoke all on function private.best_offer(uuid, uuid, bigint, bigint) from public;
grant execute on function private.best_offer(uuid, uuid, bigint, bigint) to anon, authenticated;

-- A customer's points in a division.
create function private.reward_balance(p_customer_id uuid, p_division_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(points), 0)::bigint from public.reward_ledger
  where customer_id = p_customer_id and division_id = p_division_id;
$$;
revoke all on function private.reward_balance(uuid, uuid) from public, anon, authenticated;

-- The account a customer record belongs to (a guest record joined to an account points at
-- it, ADR-072), or null when there is none. Only accounts earn and spend points.
create function private.reward_account(p_customer_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id
  from public.customers c
  join public.customers a on a.id = coalesce(c.merged_into_id, c.id)
  where c.id = p_customer_id and a.auth_user_id is not null and a.merged_into_id is null;
$$;
revoke all on function private.reward_account(uuid) from public, anon, authenticated;

-- ── Savings on a cart ────────────────────────────────────────────────────────
-- Takes the resolved cart and returns it with, on each line, the offer and its
-- line_discount_cents and whether the order discount reaches it (discount_eligible), and
-- the order's `saving`: the code or reward used (amount_cents is the order discount), or a
-- code that lost to the offers. Placing an order (p_place) locks the code's and the
-- customer's counts first, so parallel orders cannot pass a limit together.
create function private.apply_savings(p_cart jsonb, p_ctx jsonb, p jsonb, p_place boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
    if v_pc.uses_per_customer is not null then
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
revoke all on function private.apply_savings(jsonb, jsonb, jsonb, boolean) from public, anon, authenticated;

-- What a priced cart's savings were, for the checkout and the till.
create function private.savings_summary(p_cart jsonb, p_priced jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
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
revoke all on function private.savings_summary(jsonb, jsonb) from public, anon, authenticated;

-- ── Offers on the menu ───────────────────────────────────────────────────────
-- sellable_items gains the best offer of each dish (three columns at the end; the price
-- columns are unchanged, so the menu shows the price, the offer and the price after it).
create or replace view public.sellable_items with (security_invoker = true) as
 SELECT dl.id AS division_location_id,
    dl.location_id,
    o.division_id,
    d.code AS division_code,
    o.id AS offering_id,
    p.id AS product_id,
    v.id AS variant_id,
    COALESCE(o.display_name, p.name) AS name,
    v.name AS variant_name,
    v.is_default AS is_default_variant,
    v.sold_by,
    v.unit_of_measure,
    v.quantity_step,
    pr.id AS offering_price_id,
    pr.price_cents,
    pr.compare_at_cents,
    pr.currency,
    NOT (EXISTS ( SELECT 1
           FROM public.outlet_availability a
          WHERE a.division_location_id = dl.id AND a.offering_id = o.id AND (a.variant_id IS NULL OR a.variant_id = v.id) AND NOT a.is_available AND (a.unavailable_until IS NULL OR a.unavailable_until > now()))) AS is_available,
    o.available_online,
    o.available_pos,
    o.tax_category_id,
    COALESCE(oi.storage_path, pi.storage_path) AS image_path,
    COALESCE(( SELECT array_agg(ca.category_id ORDER BY ca.sort_order) AS array_agg
           FROM public.category_assignments ca
          WHERE ca.offering_id = o.id), '{}'::uuid[]) AS category_ids,
    o.is_featured,
    o.sort_order,
    v.sort_order AS variant_sort_order,
    vi.storage_path AS variant_image_path,
    bo.offer_id,
    bo.label AS offer_label,
    bo.unit_discount_cents AS offer_unit_discount_cents
   FROM public.division_offerings o
     JOIN public.divisions d ON d.id = o.division_id AND d.is_active
     JOIN public.products p ON p.id = o.product_id AND p.archived_at IS NULL
     JOIN public.product_variants v ON v.product_id = p.id AND v.archived_at IS NULL
     JOIN public.offering_locations ol ON ol.offering_id = o.id AND ol.is_listed
     JOIN public.division_locations dl ON dl.id = ol.division_location_id AND dl.is_active
     CROSS JOIN LATERAL ( SELECT x.id,
            x.price_cents,
            x.compare_at_cents,
            x.currency
           FROM public.offering_prices x
          WHERE x.offering_id = o.id AND x.variant_id = v.id AND (x.location_id = dl.location_id OR x.location_id IS NULL) AND x.effective @> now()
          ORDER BY x.location_id
         LIMIT 1) pr
     LEFT JOIN public.product_images oi ON oi.id = o.image_id
     LEFT JOIN LATERAL ( SELECT i.storage_path
           FROM public.product_images i
          WHERE i.product_id = p.id AND i.variant_id IS NULL
          ORDER BY i.sort_order, i.created_at
         LIMIT 1) pi ON true
     LEFT JOIN LATERAL ( SELECT i.storage_path
           FROM public.product_images i
          WHERE i.variant_id = v.id
          ORDER BY i.created_at DESC, i.sort_order DESC
         LIMIT 1) vi ON true
     LEFT JOIN LATERAL private.best_offer(o.division_id, o.id, pr.price_cents, pr.compare_at_cents) bo ON true
  WHERE o.status = 'active'::public.offering_status;

-- ── Pricing (replaces 0009's price_cart) ─────────────────────────────────────
-- Lines may now carry line_discount_cents (an offer) and discount_eligible (whether the
-- order discount reaches them; true when absent). The order discount is allocated over the
-- eligible lines in proportion to what is left after their own discount (ADR-032).
create or replace function private.price_cart(p_cart jsonb, p_order_discount_cents bigint default 0,
                                              p_tip_bps integer default 0)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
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

-- ── Quote ────────────────────────────────────────────────────────────────────
-- Same answer as before plus each line's offer and discount, and `savings`: what offers
-- took off, and the code or reward used. A code the order cannot use is an error
-- (MAKOLA_CODE_REJECTED) so the checkout can say why.
create or replace function api.quote_cart(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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

-- order_options accepts coupon_code and use_reward (apply_savings reads them).
CREATE OR REPLACE FUNCTION private.order_options(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
$function$;

-- place_order: savings applied after the cart is resolved, recorded with the order.
CREATE OR REPLACE FUNCTION api.place_order(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- Add-on orders point at an earlier order of the same location and customer.
  if v_related is not null and not exists (
    select 1 from public.orders o
    where o.id = v_related and o.location_id = v_location.id
      and (not v_online or o.customer_id is not distinct from v_customer_id) and o.status <> 'cancelled'
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: related_order_id is not an open order here' using errcode = 'P0001';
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
$function$;

-- The till sees the same offers as the menu.
CREATE OR REPLACE FUNCTION api.pos_catalogue(p_location_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

-- ── Points: earn, return, reverse, expire ────────────────────────────────────
-- Earned when a group is handed over (completed), on what the dishes cost after
-- discounts (no tax, fee or tip), by the account the order belongs to. A sync apply is
-- skipped: the site that completed the group earned the points and syncs its row.
create function private.earn_reward_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rp public.reward_programs;
  v_account uuid;
  v_points bigint;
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
  v_points := floor(greatest(new.subtotal_cents - new.discount_cents, 0)::numeric * v_rp.points_per_dollar / 100);
  if v_points > 0 then
    insert into public.reward_ledger (customer_id, division_id, kind, points, order_id, fulfillment_group_id)
    values (v_account, new.division_id, 'earn', v_points, new.order_id, new.id)
    on conflict (fulfillment_group_id) where kind = 'earn' do nothing;
  end if;
  return null;
end;
$$;
revoke all on function private.earn_reward_points() from public, anon, authenticated;
create trigger fulfillment_groups_earn_points after update of status on public.fulfillment_groups
  for each row when (new.status = 'completed' and old.status <> 'completed')
  execute function private.earn_reward_points();

-- Points spent on an order come back when that division's part of the order is cancelled.
create function private.return_reward_points()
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
revoke all on function private.return_reward_points() from public, anon, authenticated;
create trigger fulfillment_groups_return_points after update of status on public.fulfillment_groups
  for each row when (new.status = 'cancelled' and old.status <> 'cancelled')
  execute function private.return_reward_points();

-- A refund takes back the same share of the points the order earned, never below a
-- zero balance.
create function private.reverse_reward_points()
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
  if private.sync_applying() then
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
revoke all on function private.reverse_reward_points() from public, anon, authenticated;
create trigger refunds_reverse_points after insert or update of status on public.refunds
  for each row when (new.status = 'succeeded')
  execute function private.reverse_reward_points();

-- The day points lapse: 12 months after the last order that earned or spent them.
create function private.reward_expires_at(p_customer_id uuid, p_division_id uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(max(created_at) filter (where kind in ('earn', 'redeem')), max(created_at)) + interval '12 months'
  from public.reward_ledger
  where customer_id = p_customer_id and division_id = p_division_id;
$$;
revoke all on function private.reward_expires_at(uuid, uuid) from public, anon, authenticated;

create function private.expire_reward_points()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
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
revoke all on function private.expire_reward_points() from public, anon, authenticated;
select cron.schedule('expire_reward_points', '41 3 * * *', $$select private.expire_reward_points()$$);

-- ── Customer and storefront ──────────────────────────────────────────────────
-- The signed-in customer's points in every division with a programme or a balance.
create function api.my_rewards()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
revoke all on function api.my_rewards() from public, anon;
grant execute on function api.my_rewards() to authenticated;

-- The banners on a division's menu now: at most three, in their order. A button points
-- only at a dish or category the menu still shows.
create function api.live_banners(p_division_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
revoke all on function api.live_banners(text) from public;
grant execute on function api.live_banners(text) to anon, authenticated;

-- ── Staff: promotions ────────────────────────────────────────────────────────
create function private.promotion_state(p_active boolean, p_starts timestamptz, p_ends timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select case when not p_active then 'off'
              when p_ends is not null and p_ends <= now() then 'ended'
              when p_starts is not null and p_starts > now() then 'scheduled'
              else 'live' end;
$$;
revoke all on function private.promotion_state(boolean, timestamptz, timestamptz) from public, anon, authenticated;

create function private.require_promotions(p_division_id uuid, p_permission text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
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
revoke all on function private.require_promotions(uuid, text) from public, anon, authenticated;

-- Everything the Promotions and Rewards pages show for one division.
create function api.promotions(p_division_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
revoke all on function api.promotions(uuid) from public, anon;
grant execute on function api.promotions(uuid) to authenticated;

-- The optional start and end of a promotion.
create function private.promotion_dates(p jsonb)
returns table (starts_at timestamptz, ends_at timestamptz)
language plpgsql
stable
set search_path = ''
as $$
begin
  starts_at := private.jtimestamp(p, 'starts_at');
  ends_at := private.jtimestamp(p, 'ends_at');
  if ends_at is not null and starts_at is not null and ends_at <= starts_at then
    raise exception 'MAKOLA_INVALID_INPUT: the end must come after the start' using errcode = 'P0001';
  end if;
  return next;
end;
$$;
revoke all on function private.promotion_dates(jsonb) from public, anon, authenticated;

-- % 1–90 or $ off in cents.
create function private.promotion_amount(p jsonb)
returns table (kind text, value integer)
language plpgsql
stable
set search_path = ''
as $$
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
$$;
revoke all on function private.promotion_amount(jsonb) from public, anon, authenticated;

create function api.save_offer(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
revoke all on function api.save_offer(jsonb) from public, anon;
grant execute on function api.save_offer(jsonb) to authenticated;

create function api.save_promo_code(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
$$;
revoke all on function api.save_promo_code(jsonb) from public, anon;
grant execute on function api.save_promo_code(jsonb) to authenticated;

-- At most three banners can be on at once (live or waiting for their start).
create function private.assert_banner_room(p_division_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.promo_banners b
      where b.division_id = p_division_id and b.is_active and b.archived_at is null
        and (b.ends_at is null or b.ends_at > now())) > 3 then
    raise exception 'MAKOLA_INVALID_INPUT: three banners are already on; switch one off first' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.assert_banner_room(uuid) from public, anon, authenticated;

create function api.save_banner(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
revoke all on function api.save_banner(jsonb) from public, anon;
grant execute on function api.save_banner(jsonb) to authenticated;

-- Switch an offer, code or banner on or off, or archive it (it leaves the lists; codes
-- and offers on past orders keep their names on those orders).
create function private.promotion_row(p_kind text, p_id uuid)
returns table (division_id uuid, entity_type text, row_data jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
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
revoke all on function private.promotion_row(text, uuid) from public, anon, authenticated;

create function api.set_promotion_active(p_kind text, p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
revoke all on function api.set_promotion_active(text, uuid, boolean) from public, anon;
grant execute on function api.set_promotion_active(text, uuid, boolean) to authenticated;

create function api.archive_promotion(p_kind text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
revoke all on function api.archive_promotion(text, uuid) from public, anon;
grant execute on function api.archive_promotion(text, uuid) to authenticated;

-- Move a banner one place up (-1) or down (+1).
create function api.move_banner(p_id uuid, p_direction integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
revoke all on function api.move_banner(uuid, integer) from public, anon;
grant execute on function api.move_banner(uuid, integer) to authenticated;

create function api.save_reward_program(p_division_id uuid, p jsonb)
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
$$;
revoke all on function api.save_reward_program(uuid, jsonb) from public, anon;
grant execute on function api.save_reward_program(uuid, jsonb) to authenticated;

-- ── Staff: a customer's points ───────────────────────────────────────────────
create function api.customer_rewards(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
revoke all on function api.customer_rewards(uuid) from public, anon;
grant execute on function api.customer_rewards(uuid) to authenticated;

-- Add or take away points by hand, with a reason (customers.manage, with the code).
create function api.adjust_reward_points(p_customer_id uuid, p_division_id uuid, p_points integer, p_reason text)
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
revoke all on function api.adjust_reward_points(uuid, uuid, integer, text) from public, anon;
grant execute on function api.adjust_reward_points(uuid, uuid, integer, text) to authenticated;

-- ── Banner photos ────────────────────────────────────────────────────────────
-- banners/{division_id}/{uuid}.webp in product-images (public read), written by staff
-- with promotions.manage in that division.
create function private.can_write_banner_image(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_name ~ '^banners/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
              then split_part(p_name, '/', 2)::uuid = any (private.my_divisions('promotions.manage'))
              else false end;
$$;
revoke all on function private.can_write_banner_image(text) from public;
grant execute on function private.can_write_banner_image(text) to authenticated;

create policy banner_images_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and private.can_write_banner_image(name));
create policy banner_images_update on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and private.can_write_banner_image(name))
  with check (bucket_id = 'product-images' and private.can_write_banner_image(name));
create policy banner_images_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and private.can_write_banner_image(name));
