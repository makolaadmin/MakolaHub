-- 0137: guest orders only through the server (ADR-130; closes R-66).
--
-- Guests placed orders with the publishable key: api.place_order was granted to anon, so
-- a script could skip the app's Turnstile check and place as many pay-at-pickup orders as
-- it liked, changing the email and phone each time to pass 0051's per-contact limit. Each
-- one printed tickets, held stock and used one of the day's order numbers (about 44,000 a
-- location, private.daily_number), so a script could also stop all ordering for the day.
--
-- Now:
--   * anon can no longer call api.place_order. Signed-in customers and staff still do,
--     with their own limits (0051).
--   * Guests go through api.place_guest_order, granted to service_role only: the app calls
--     it with the secret key after Turnstile passes, and passes a SHA-256 of the visitor's
--     network address (or null when the host gives none).
--   * Two limits that no change of contact details gets around (one row in
--     private.order_limits, as 0051's):
--       guest_per_address_per_hour         10 guest orders an hour from one address;
--       guest_per_location_per_10_minutes  40 guest orders in 10 minutes at one location,
--                                          a ceiling even for many addresses. It keeps a
--                                          day's guest orders far under the numbering
--                                          limit (5,760 a day at most), and leaves signed-in
--                                          customers and the till untouched.
--   * Each guest order is noted in private.guest_orders (order, location, address hash).
--     The limits are counted after the order is placed, inside the same transaction, so a
--     refused order rolls back with everything it made (number, tickets, stock). A retried
--     request that returns the same order is not counted twice. Notes older than two days
--     are removed as new ones arrive.

alter table private.order_limits
  add column guest_per_address_per_hour integer not null default 10
    check (guest_per_address_per_hour > 0),
  add column guest_per_location_per_10_minutes integer not null default 40
    check (guest_per_location_per_10_minutes > 0);

create table private.guest_orders (
  order_id uuid primary key references public.orders (id) on delete cascade,
  location_id uuid not null references public.locations (id),
  client_hash text check (client_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index guest_orders_location_recent_idx on private.guest_orders (location_id, created_at);
create index guest_orders_client_recent_idx on private.guest_orders (client_hash, created_at)
  where client_hash is not null;
create index guest_orders_created_idx on private.guest_orders (created_at);
alter table private.guest_orders enable row level security;
revoke all on private.guest_orders from public, anon, authenticated;

comment on table private.guest_orders is
  'Guest orders placed through api.place_guest_order, for its per-address and per-location limits (ADR-130). Kept two days.';

create function api.place_guest_order(p jsonb, p_client_hash text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limits private.order_limits;
  v_hash text := nullif(btrim(coalesce(p_client_hash, '')), '');
  v_result jsonb;
  v_order_id uuid;
  v_location uuid;
begin
  -- The server's key only, never on behalf of a signed-in person: their orders go through
  -- api.place_order with their own session.
  if (select auth.uid()) is not null then
    raise exception 'MAKOLA_FORBIDDEN: signed-in people place orders with their own session' using errcode = 'P0001';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or p ->> 'channel' is distinct from 'online' then
    raise exception 'MAKOLA_INVALID_INPUT: a guest order is an online order' using errcode = 'P0001';
  end if;
  if v_hash is not null and v_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'MAKOLA_INVALID_INPUT: the client address is a SHA-256 in hex' using errcode = 'P0001';
  end if;

  v_result := api.place_order(p);
  v_order_id := (v_result ->> 'order_id')::uuid;

  -- The same request again (its idempotency key) returns the same order: counted once.
  if exists (select 1 from private.guest_orders g where g.order_id = v_order_id) then
    return v_result;
  end if;

  select o.location_id into v_location from public.orders o where o.id = v_order_id;
  select * into v_limits from private.order_limits;

  -- Keys in a fixed order (location, then address), as 0051 does, so parallel orders queue.
  perform pg_advisory_xact_lock(hashtextextended('makola.guest_location:' || v_location::text, 0));
  if v_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('makola.guest_address:' || v_hash, 0));
  end if;

  if (select count(*) from private.guest_orders g
      where g.location_id = v_location and g.created_at > now() - interval '10 minutes')
     >= v_limits.guest_per_location_per_10_minutes then
    raise exception 'MAKOLA_RATE_LIMITED: guest checkout is busy; try again in a few minutes, or sign in'
      using errcode = 'P0001';
  end if;
  if v_hash is not null and (select count(*) from private.guest_orders g
      where g.client_hash = v_hash and g.created_at > now() - interval '1 hour')
     >= v_limits.guest_per_address_per_hour then
    raise exception 'MAKOLA_RATE_LIMITED: too many guest orders from this connection; try again later'
      using errcode = 'P0001';
  end if;

  delete from private.guest_orders where created_at < now() - interval '2 days';
  insert into private.guest_orders (order_id, location_id, client_hash)
  values (v_order_id, v_location, v_hash);
  return v_result;
end;
$$;
revoke all on function api.place_guest_order(jsonb, text) from public, anon, authenticated;
grant execute on function api.place_guest_order(jsonb, text) to service_role;

-- Guests can no longer reach the order function directly; signed-in customers and staff can.
revoke execute on function api.place_order(jsonb) from public, anon;
grant execute on function api.place_order(jsonb) to authenticated;
