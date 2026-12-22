-- 0051: order rate limits, in the database (M3.8, ADR-077; SECURITY §6).
--
-- SECURITY §6 promised limits on order creation, but none were built. Guest orders are
-- placed with the publishable key (api.place_order is granted to anon), so a limit in
-- the app, or Turnstile, can be skipped by calling the API directly. The limit therefore
-- lives on the table: a before-insert trigger on public.orders, like the block on
-- customers (0042), so every path that creates an order meets it.
--
-- Limits (one row in private.order_limits; tests raise them inside their transaction):
--   online: 8 orders an hour for one customer, one email or one phone;
--   POS:    60 orders in 10 minutes for one cashier.
-- Phone and integration orders are not limited. The sync agent's apply step
-- (makola.sync_apply, ADR-076) copies orders that were already accepted, so it is exempt.
-- Each count runs after an advisory lock on its key (0050's pattern), so parallel
-- orders cannot all pass the same count. Keys are locked in a fixed order: customer,
-- email, phone, cashier.

create table private.order_limits (
  id boolean primary key default true check (id),
  online_per_contact_per_hour integer not null default 8 check (online_per_contact_per_hour > 0),
  pos_per_cashier_per_10_minutes integer not null default 60 check (pos_per_cashier_per_10_minutes > 0)
);
insert into private.order_limits default values;
alter table private.order_limits enable row level security;
revoke all on private.order_limits from public, anon, authenticated;

create index orders_online_email_recent_idx on public.orders (lower(contact_email), placed_at)
  where channel = 'online' and contact_email is not null;
create index orders_online_phone_recent_idx on public.orders (contact_phone_e164, placed_at)
  where channel = 'online' and contact_phone_e164 is not null;
create index orders_online_customer_recent_idx on public.orders (customer_id, placed_at)
  where channel = 'online' and customer_id is not null;
create index orders_pos_cashier_recent_idx on public.orders (assisted_by_staff_id, placed_at)
  where channel = 'pos' and assisted_by_staff_id is not null;

create function private.limit_order_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

revoke all on function private.limit_order_rate() from public, anon, authenticated;

create trigger orders_rate_limit
  before insert on public.orders
  for each row execute function private.limit_order_rate();
