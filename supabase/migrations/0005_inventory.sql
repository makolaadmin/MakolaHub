-- 0005 inventory (DATABASE_DESIGN §9, ADR-035)
-- Stock per (inventory location, variant). Every inventory location belongs to one
-- outlet, so the Kitchen's water and the Store's water are separate stock.
-- Levels change only through private.apply_movement; movements are append-only.

create type public.movement_reason as enum
  ('receipt', 'sale', 'return', 'adjustment', 'transfer_in', 'transfer_out', 'waste', 'count');

create table public.inventory_locations (
  id uuid primary key default gen_random_uuid(),
  division_location_id uuid not null references public.division_locations (id),
  location_id uuid not null references public.locations (id),  -- denormalized from the outlet
  code text not null check (code ~ '^[a-z][a-z0-9_]*$' and char_length(code) <= 30),
  name text not null check (char_length(name) between 1 and 80),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (division_location_id, code),
  check (not is_default or is_active)
);

create unique index inventory_locations_one_default_idx
  on public.inventory_locations (division_location_id) where is_default;
create index inventory_locations_location_idx on public.inventory_locations (location_id);

create trigger inventory_locations_touch before update on public.inventory_locations
  for each row execute function private.touch_updated_at();
create trigger inventory_locations_protect before update on public.inventory_locations
  for each row execute function private.protect_columns('division_location_id', 'location_id');

create function private.set_inventory_location_site()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select dl.location_id into new.location_id
  from public.division_locations dl where dl.id = new.division_location_id;
  return new;
end;
$$;

create trigger inventory_locations_site before insert on public.inventory_locations
  for each row execute function private.set_inventory_location_site();

create table public.inventory_levels (
  inventory_location_id uuid not null references public.inventory_locations (id),
  variant_id uuid not null references public.product_variants (id),
  on_hand numeric(12, 3) not null default 0,
  reserved numeric(12, 3) not null default 0 check (reserved >= 0),
  updated_at timestamptz not null default now(),
  primary key (inventory_location_id, variant_id)
);

create index inventory_levels_variant_idx on public.inventory_levels (variant_id);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  inventory_location_id uuid not null references public.inventory_locations (id),
  variant_id uuid not null references public.product_variants (id),
  quantity numeric(12, 3) not null check (quantity <> 0),
  reason public.movement_reason not null,
  order_item_id uuid,     -- foreign key added with the orders migration
  refund_item_id uuid,    -- foreign key added with refunds (Phase 3)
  supplier_id uuid,       -- suppliers arrive in Phase 5
  unit_cost_cents bigint check (unit_cost_cents >= 0),
  note text check (char_length(note) <= 500),
  actor_kind public.audit_actor_kind not null,
  actor_id uuid,
  created_at timestamptz not null default now(),
  check (reason not in ('sale', 'waste', 'transfer_out') or quantity < 0),
  check (reason not in ('receipt', 'return', 'transfer_in') or quantity > 0)
);

create index inventory_movements_history_idx
  on public.inventory_movements (inventory_location_id, variant_id, created_at);
create index inventory_movements_variant_idx on public.inventory_movements (variant_id);
create index inventory_movements_order_item_idx on public.inventory_movements (order_item_id)
  where order_item_id is not null;

create trigger inventory_movements_append_only before update or delete on public.inventory_movements
  for each row execute function private.reject_change();

-- ---------------------------------------------------------------------------
-- Quantities (ADR-035)
-- ---------------------------------------------------------------------------

-- Raises MAKOLA_INVALID_INPUT unless the quantity is a positive multiple of the
-- variant's step (whole numbers for "each"). Used by movements and the order core.
create function private.check_quantity(p_variant_id uuid, p_quantity numeric)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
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

-- ---------------------------------------------------------------------------
-- private.apply_movement: the only writer of inventory_levels
-- ---------------------------------------------------------------------------
create function private.apply_movement(
  p_inventory_location_id uuid,
  p_variant_id uuid,
  p_quantity numeric,
  p_reason public.movement_reason,
  p_allow_negative boolean default false,
  p_order_item_id uuid default null,
  p_note text default null,
  p_unit_cost_cents bigint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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

-- ---------------------------------------------------------------------------
-- Offerings draw stock from an inventory location of the same outlet
-- ---------------------------------------------------------------------------
alter table public.offering_locations
  add column inventory_location_id uuid references public.inventory_locations (id);

create index offering_locations_inventory_location_idx on public.offering_locations (inventory_location_id);

-- Same outlet; and a tracked offering defaults to the outlet's default inventory location.
create function private.prepare_offering_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

create trigger offering_locations_stock
  before insert or update of inventory_location_id on public.offering_locations
  for each row execute function private.prepare_offering_stock();

-- Switching an offering to tracked fills in the default inventory location per outlet.
create function private.track_offering_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

create trigger division_offerings_track_stock
  after insert or update of inventory_mode on public.division_offerings
  for each row execute function private.track_offering_stock();

-- At commit: a tracked offering listed at an outlet must have somewhere to draw stock.
create function private.check_offering_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

create constraint trigger division_offerings_stock
  after insert or update on public.division_offerings
  deferrable initially deferred
  for each row execute function private.check_offering_stock();
create constraint trigger offering_locations_stock_check
  after insert or update on public.offering_locations
  deferrable initially deferred
  for each row execute function private.check_offering_stock();

-- ---------------------------------------------------------------------------
-- Grants and RLS: inventory is staff-only (inventory.view per outlet)
-- ---------------------------------------------------------------------------
revoke all on function
  private.set_inventory_location_site(), private.check_quantity(uuid, numeric),
  private.apply_movement(uuid, uuid, numeric, public.movement_reason, boolean, uuid, text, bigint),
  private.prepare_offering_stock(), private.track_offering_stock(), private.check_offering_stock()
from public;

alter table public.inventory_locations enable row level security;
alter table public.inventory_levels enable row level security;
alter table public.inventory_movements enable row level security;

grant select on public.inventory_locations, public.inventory_levels, public.inventory_movements to authenticated;

create policy inventory_locations_read on public.inventory_locations for select to authenticated
  using (division_location_id = any ((select private.my_outlets('inventory.view'))::uuid[]));
create policy inventory_levels_read on public.inventory_levels for select to authenticated
  using (exists (select 1 from public.inventory_locations il where il.id = inventory_levels.inventory_location_id));
create policy inventory_movements_read on public.inventory_movements for select to authenticated
  using (exists (select 1 from public.inventory_locations il where il.id = inventory_movements.inventory_location_id));
