-- 0042 Customers in Admin (M3.2, ADR-072; FR-M-10, FR-C-43).
--
-- Owner decisions (2026-12-21):
--   * A block stops online orders only (as an account, or as a guest with the same
--     email). The till still serves the customer, who pays there.
--   * Anyone with customers.view sees every customer; the order history they see is
--     only their own outlets' (orders.view), as everywhere else (ADR-036).
--   * Staff notes are shared by all divisions; customers never see them.
--   * Guest orders placed with an email join the account that confirms that email,
--     and the customer sees them in "My orders".
--
-- orders.customer_id is immutable (an order keeps who placed it). Linking therefore
-- marks the guest customer rows merged_into_id = the account, and every "my orders"
-- check follows that link through private.my_customer_ids().

-- ---------------------------------------------------------------------------
-- The caller's customer row and the guest rows merged into it.
-- ---------------------------------------------------------------------------
create function private.my_customer_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(c.id), '{}')
  from public.customers c
  where c.id = (select private.my_customer_id())
     or c.merged_into_id = (select private.my_customer_id());
$$;

revoke all on function private.my_customer_ids() from public, anon;
grant execute on function private.my_customer_ids() to authenticated;

drop policy orders_read on public.orders;
create policy orders_read on public.orders for select to authenticated
  using (
    (customer_id is not null and customer_id = any ((select private.my_customer_ids())::uuid[]))
    or location_id = any ((select private.my_locations('orders.view.all'))::uuid[])
  );

-- ---------------------------------------------------------------------------
-- Staff notes (shared by all divisions; read and written only through api).
-- ---------------------------------------------------------------------------
create table public.customer_notes (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  body text not null check (char_length(body) between 1 and 500),
  author_staff_id uuid not null references public.staff_members (id),
  created_at timestamptz not null default now()
);

create index customer_notes_customer_idx on public.customer_notes (customer_id, created_at desc);
create index customer_notes_author_idx on public.customer_notes (author_staff_id);
alter table public.customer_notes enable row level security;
revoke all on public.customer_notes from anon, authenticated;

comment on table public.customer_notes is
  'Staff notes on a customer (ADR-072). Shared by every division; never shown to the customer. Only api functions read or write them.';

-- ---------------------------------------------------------------------------
-- Guest history joins the account that confirms its email (FR-C-43).
-- ---------------------------------------------------------------------------

-- Marks the guest rows with this email as merged into the account. A block on any of
-- them carries over to the account, so signing up does not lift a block.
create function private.link_guest_history(p_account_id uuid, p_email text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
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

-- When a customer account's email is confirmed (at sign-up, by the confirmation link,
-- or by Google), its earlier guest orders join it. Runs after on_auth_user_created,
-- which creates the customer row (triggers fire in name order).
create function private.on_customer_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  if new.email_confirmed_at is null
     or (tg_op = 'UPDATE' and old.email_confirmed_at is not null)
     or coalesce(new.raw_app_meta_data ->> 'account_type', 'customer') = 'staff' then
    return new;
  end if;
  select c.id into v_account from public.customers c where c.auth_user_id = new.id;
  perform private.link_guest_history(v_account, new.email);
  return new;
end;
$$;

create trigger on_auth_user_email_confirmed
  after insert or update of email_confirmed_at on auth.users
  for each row execute function private.on_customer_email_confirmed();

-- A guest order placed later with a confirmed account's email joins that account too.
create function private.link_new_guest_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

create trigger customers_link_guest
  before insert on public.customers
  for each row execute function private.link_new_guest_row();

-- Existing data: link the guest rows of accounts whose email is already confirmed.
select private.link_guest_history(c.id, u.email)
from public.customers c
join auth.users u on u.id = c.auth_user_id
where u.email_confirmed_at is not null;

-- ---------------------------------------------------------------------------
-- A blocked customer cannot order online (owner decision: online only). One check on
-- every online order: the customer, the account a guest row joined, and any blocked
-- customer with the order's email (so a blocked account cannot check out as a guest).
-- ---------------------------------------------------------------------------
create function private.reject_blocked_online_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

create trigger orders_reject_blocked
  before insert on public.orders
  for each row execute function private.reject_blocked_online_order();

revoke all on function private.link_guest_history(uuid, text), private.on_customer_email_confirmed(),
  private.link_new_guest_row(), private.reject_blocked_online_order() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Restated from their live definitions: the order context checks a block only for
-- online orders; the customer's own order views follow linked guest rows.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.order_context(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    if v_origin is null or v_origin not in ('kitchen', 'store') then
      raise exception 'MAKOLA_INVALID_INPUT: origin_app must be kitchen or store' using errcode = 'P0001';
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
$function$;

CREATE OR REPLACE FUNCTION api.order_detail(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION api.my_orders(p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
        'payment_status', o.payment_status, 'placed_at', o.placed_at, 'total_cents', o.total_cents,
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
$function$;

CREATE OR REPLACE FUNCTION private.my_order_id(p_order_ref text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
$function$;

-- ---------------------------------------------------------------------------
-- Admin → Customers
-- ---------------------------------------------------------------------------

-- The caller may look at customers: staff with customers.view at any outlet.
create function private.require_customer_viewer()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.my_staff_id() is null or cardinality(private.my_outlets('customers.view')) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: customers need customers.view' using errcode = 'P0001';
  end if;
end;
$$;

-- The caller may change customers (block, notes): customers.manage (MFA) at any outlet.
create function private.require_customer_manager()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.my_staff_id() is null or cardinality(private.my_outlets('customers.manage')) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: changing customers needs customers.manage and two-step verification'
      using errcode = 'P0001';
  end if;
end;
$$;

-- An active (not merged) customer row, locked for an update.
create function private.customer_for_update(p_customer_id uuid)
returns public.customers
language plpgsql
security definer
set search_path = ''
as $$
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

-- The list: every customer (merged guest rows appear as their account), newest
-- activity first, 50 at a time. Order counts cover the caller's own outlets.
create function api.staff_customers(p_query text default null, p_blocked_only boolean default false,
                                    p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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

-- One customer: details, the block, notes, and their orders at the caller's outlets.
create function api.staff_customer(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
          'placed_at', o.placed_at, 'channel', o.channel, 'division', d.name,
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

create function api.block_customer(p_customer_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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

create function api.unblock_customer(p_customer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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

create function api.add_customer_note(p_customer_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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

create function api.delete_customer_note(p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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

revoke all on function private.require_customer_viewer(), private.require_customer_manager(),
  private.customer_for_update(uuid) from public, anon, authenticated;
revoke all on function api.staff_customers(text, boolean, integer), api.staff_customer(uuid),
  api.block_customer(uuid, text), api.unblock_customer(uuid), api.add_customer_note(uuid, text),
  api.delete_customer_note(uuid) from public, anon, authenticated;
grant execute on function api.staff_customers(text, boolean, integer), api.staff_customer(uuid),
  api.block_customer(uuid, text), api.unblock_customer(uuid), api.add_customer_note(uuid, text),
  api.delete_customer_note(uuid) to authenticated;
