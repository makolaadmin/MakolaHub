-- Assets (ADR-108; BUSINESS_OPERATIONS §4): the equipment and property of a location, where
-- each piece is and who has it, its purchase and estimated value, its documents, its service,
-- and room checks. This migration holds every table of the module and the register itself;
-- 0098 adds service and room checks, 0099 the import and the reports.
--
-- Owner decisions (2026-12-23):
--   * managers run it: the admin and the location manager do everything; Kitchen and Store
--     managers view, add and change, move, log service, check rooms and see costs, but do not
--     retire; division staff view, move and check rooms; a viewer views;
--   * an estimated value (straight line over the category's useful life) beside the price
--     paid, and the gain or loss when an asset is sold; the accountant's books still rule;
--   * service plans and a log of repairs and services (no problem reports);
--   * room checks scan with the camera on every device, iPhones and iPads included.
--
-- Made for Makola from the behaviour of the owner's IBMS asset module, re-implemented here
-- (no code taken): groups of identical pieces that split when part of them moves or retires,
-- tags A-0001 with QR labels, moves as the only way an asset changes place or keeper, costs
-- hidden from those without assets.costs everywhere, and retired assets kept (Makola never
-- deletes records, so there is no "delete for good").
--
-- Every table is read only through api.* functions (RLS on, no policies, no grants), because
-- the cost columns must never reach someone without assets.costs.

-- ---------------------------------------------------------------------------
-- 1. Permissions, roles and the workspace
-- ---------------------------------------------------------------------------
insert into public.permissions (key, module, label, description, scope, is_sensitive, requires_mfa, needs, apps) values
  ('assets.view', 'assets', 'See assets', 'See the assets of a location, their history, service and room checks',
   'location', false, false, '{}', '{admin.access}'),
  ('assets.edit', 'assets', 'Add and change assets',
   'Add and change assets, their photos and papers, categories, places and suppliers; log repairs and services',
   'location', false, false, '{assets.view}', '{admin.access}'),
  ('assets.move', 'assets', 'Move assets', 'Move assets to another place, division or person',
   'location', false, false, '{assets.view}', '{admin.access}'),
  ('assets.check', 'assets', 'Check a room', 'Check a room by scanning its labels',
   'location', false, false, '{assets.view}', '{admin.access}'),
  ('assets.costs', 'assets', 'See what assets cost',
   'See and enter purchase prices, estimated values, repair costs and amounts received',
   'location', true, false, '{assets.view}', '{admin.access}'),
  ('assets.retire', 'assets', 'Retire assets', 'Retire an asset that was sold, given away, scrapped, lost or stolen, and bring one back',
   'location', true, true, '{assets.view}', '{admin.access}');

insert into public.role_permissions (role_id, permission_key)
select r.id, k
from public.roles r
cross join lateral unnest(case r.key
  when 'platform_admin' then array['assets.view', 'assets.edit', 'assets.move', 'assets.check', 'assets.costs', 'assets.retire']
  when 'location_manager' then array['assets.view', 'assets.edit', 'assets.move', 'assets.check', 'assets.costs', 'assets.retire']
  when 'division_manager' then array['assets.view', 'assets.edit', 'assets.move', 'assets.check', 'assets.costs']
  when 'division_staff' then array['assets.view', 'assets.move', 'assets.check']
  when 'viewer' then array['assets.view']
  else array[]::text[] end) k
where r.is_system;

create temp table workspace_registry (
  key text, app text, path text, label text, description text, instance_scope text, division_code text,
  required_all text[], required_any text[], availability text, sort_order integer
) on commit drop;

-- workspace-registry:begin (keep identical to packages/config/src/workspaces.ts)
insert into workspace_registry
  (key, app, path, label, description, instance_scope, division_code, required_all, required_any, availability, sort_order)
values
  ('pos.register', 'pos', '/', 'POS register', 'Take counter orders and record payments', 'outlet', null, '{pos.access,pos.order.create}', '{}', 'live', 10),
  ('admin.dashboard', 'admin', '/', 'Location dashboard', 'Whole transactions across divisions', 'location', null, '{admin.access,orders.view.all}', '{}', 'live', 20),
  ('admin.kitchen', 'admin', '/kitchen', 'Kitchen management', 'Menu, orders, customers and settings of the Kitchen', 'outlet', 'kitchen', '{admin.access}', '{catalogue.view,customers.view,inventory.view,orders.view,promotions.view,reports.view,settings.view,staff.view}', 'live', 30),
  ('admin.store', 'admin', '/store', 'Store management', 'Products, orders, customers and settings of the Store', 'outlet', 'store', '{admin.access}', '{catalogue.view,customers.view,inventory.view,orders.view,promotions.view,reports.view,settings.view,staff.view}', 'live', 50),
  ('admin.location', 'admin', '/location', 'Devices and printing', 'Devices, Kitchen displays, printers and the print queue of a location', 'location', null, '{admin.access}', '{devices.view,print.view}', 'live', 60),
  ('admin.assets', 'admin', '/assets', 'Assets and maintenance', 'Equipment and property of a location, its service and room checks', 'location', null, '{admin.access}', '{assets.view}', 'live', 65),
  ('admin.platform', 'admin', '/platform', 'Platform settings', 'Divisions, locations, taxes and platform settings', 'none', null, '{admin.access,platform.manage}', '{}', 'live', 70);
-- workspace-registry:end

insert into public.workspaces (key, app, path, label, description, instance_scope, division_code, required_all,
                               required_any, availability, sort_order)
select key, app, path, label, description, instance_scope, division_code, required_all, required_any, availability,
       sort_order
from workspace_registry
on conflict (key) do update
set app = excluded.app, path = excluded.path, label = excluded.label, description = excluded.description,
    instance_scope = excluded.instance_scope, division_code = excluded.division_code,
    required_all = excluded.required_all, required_any = excluded.required_any,
    availability = excluded.availability, sort_order = excluded.sort_order;

-- ---------------------------------------------------------------------------
-- 2. Types
-- ---------------------------------------------------------------------------
create type public.asset_status as enum ('in_use', 'in_storage', 'in_repair', 'out_of_service', 'retired');
create type public.asset_condition as enum ('new', 'good', 'fair', 'poor');
create type public.asset_retirement as enum ('sold', 'donated', 'scrapped', 'lost', 'stolen');
create type public.maintenance_kind as enum ('repair', 'service');
create type public.service_interval as enum ('day', 'week', 'month', 'year');
create type public.asset_check_state as enum ('open', 'finished', 'given_up');
create type public.asset_file_kind as enum ('receipt', 'invoice', 'warranty', 'manual', 'photo', 'other');

-- ---------------------------------------------------------------------------
-- 3. Master data (the cloud's): places, categories, suppliers
-- ---------------------------------------------------------------------------
-- A room or area of a location (the kitchen line, the walk-in, the shop floor). Assets name
-- one; stock can share the same list later.
create table public.places (
  id uuid primary key default public.uuid_v7(),
  location_id uuid not null references public.locations (id),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- So an asset's place always belongs to the asset's location.
  unique (id, location_id)
);
comment on table public.places is 'Rooms and areas of a location that assets name (ADR-108).';
create unique index places_name_key on public.places (location_id, lower(name));

-- Kinds of asset, for the whole business. The useful life drives the estimated value.
create table public.asset_categories (
  id uuid primary key default public.uuid_v7(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  -- Null: not worn down (an estimate is not made).
  useful_life_months integer check (useful_life_months between 1 and 600),
  -- What is left at the end of the useful life, as a share of the price.
  residual_percent integer not null default 0 check (residual_percent between 0 and 90),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.asset_categories is 'Kinds of asset with their useful life for the estimated value (ADR-108).';
create unique index asset_categories_name_key on public.asset_categories (lower(name));

-- Who sold or services an asset. The basic record procurement will build on (DATABASE_DESIGN §9).
create table public.suppliers (
  id uuid primary key default public.uuid_v7(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 120),
  contact_name text check (char_length(contact_name) between 1 and 80),
  phone text check (char_length(phone) between 1 and 40),
  email text check (char_length(email) between 3 and 254),
  account_number text check (char_length(account_number) between 1 and 60),
  notes text check (char_length(notes) between 1 and 2000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.suppliers is 'Businesses that sell or service what the business owns (ADR-108); procurement builds on it.';
create unique index suppliers_name_key on public.suppliers (lower(name));

insert into public.asset_categories (name, useful_life_months, residual_percent) values
  ('Kitchen equipment', 84, 0),
  ('Refrigeration', 84, 0),
  ('Furniture and fixtures', 84, 0),
  ('Shelving and storage', 120, 0),
  ('Computers and tills', 60, 0),
  ('Scales and small equipment', 60, 0),
  ('Vehicles', 60, 10),
  ('Safety', 60, 0);

-- ---------------------------------------------------------------------------
-- 4. Assets and their history (the site's)
-- ---------------------------------------------------------------------------
create sequence private.asset_tag_seq;

create table public.assets (
  id uuid primary key default public.uuid_v7(),
  location_id uuid not null references public.locations (id),
  -- A-0001: given by private.next_asset_tag, never typed.
  tag text not null unique check (tag ~ '^A-[0-9]{4,9}$'),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 120),
  category_id uuid not null references public.asset_categories (id),
  -- Identical pieces share one entry and one label. Moving or retiring part of them splits it.
  quantity integer not null default 1 check (quantity between 1 and 99999),
  make text check (char_length(make) between 1 and 80),
  model text check (char_length(model) between 1 and 80),
  serial_number text check (char_length(serial_number) between 1 and 80),
  -- As written on the plate: "115 V", "208-230 V, 30 A".
  power text check (char_length(power) between 1 and 40),
  status public.asset_status not null default 'in_use',
  condition public.asset_condition,
  notes text check (char_length(notes) between 1 and 4000),
  photo_path text check (photo_path ~ '^assets/[0-9a-f-]{36}/[0-9a-f-]{36}\.webp$'),
  -- Where and who: changed only by a move (asset_moves).
  place_id uuid,
  division_id uuid references public.divisions (id),
  assigned_staff_id uuid references public.staff_members (id),
  -- Purchase. price_cents is the price of one piece.
  supplier_id uuid references public.suppliers (id),
  bought_on date,
  price_cents bigint check (price_cents between 0 and 99999999999),
  warranty_until date,
  -- Overrides the category's useful life.
  useful_life_months integer check (useful_life_months between 1 and 600),
  split_from uuid references public.assets (id),
  retired_on date,
  retired_how public.asset_retirement,
  retired_reason text check (char_length(retired_reason) between 1 and 500),
  received_cents bigint check (received_cents between 0 and 99999999999),
  version integer not null default 1 check (version > 0),
  created_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin(),
  foreign key (place_id, location_id) references public.places (id, location_id),
  constraint assets_retired_check check (
    (status = 'retired') = (retired_on is not null and retired_how is not null and retired_reason is not null)),
  constraint assets_received_check check (received_cents is null or retired_how = 'sold')
);
comment on table public.assets is 'Equipment and property of a location (ADR-108). Read through api.* only: costs are hidden per caller.';
create index assets_location_idx on public.assets (location_id, status);
create index assets_place_idx on public.assets (place_id, location_id);
create index assets_category_idx on public.assets (category_id);
create index assets_division_idx on public.assets (division_id);
create index assets_staff_idx on public.assets (assigned_staff_id);
create index assets_supplier_idx on public.assets (supplier_id);
create index assets_split_from_idx on public.assets (split_from);
create index assets_created_by_idx on public.assets (created_by);
create index assets_owner_site_idx on public.assets (owner_site_id);
create index assets_serial_idx on public.assets (lower(serial_number)) where serial_number is not null;

-- Walking through one place and ticking what is there (0098 fills it).
create table public.asset_checks (
  id uuid primary key default public.uuid_v7(),
  location_id uuid not null references public.locations (id),
  place_id uuid not null,
  state public.asset_check_state not null default 'open',
  started_by uuid references public.staff_members (id),
  started_at timestamptz not null default now(),
  finished_by uuid references public.staff_members (id),
  finished_at timestamptz,
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin(),
  foreign key (place_id, location_id) references public.places (id, location_id),
  check ((state = 'open') = (finished_at is null))
);
comment on table public.asset_checks is 'Room checks: one place at a time, everyone checking it works on one list (ADR-108).';
-- Two people who check the same place work on the same list.
create unique index asset_checks_open_key on public.asset_checks (place_id) where state = 'open';
create index asset_checks_location_idx on public.asset_checks (location_id, started_at desc);
create index asset_checks_place_idx on public.asset_checks (place_id, location_id);
create index asset_checks_started_by_idx on public.asset_checks (started_by);
create index asset_checks_finished_by_idx on public.asset_checks (finished_by);
create index asset_checks_owner_site_idx on public.asset_checks (owner_site_id);

create table public.asset_check_lines (
  check_id uuid not null references public.asset_checks (id),
  asset_id uuid not null references public.assets (id),
  -- How many the list said were here; 0 for something that belongs elsewhere.
  expected integer not null default 0 check (expected between 0 and 99999),
  found integer not null default 0 check (found between 0 and 99999),
  -- Ticked without its label.
  by_hand boolean not null default false,
  found_by uuid references public.staff_members (id),
  found_at timestamptz,
  -- Where the register said it was, for something that belongs elsewhere.
  listed_place_id uuid references public.places (id),
  moved_here boolean not null default false,
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin(),
  primary key (check_id, asset_id)
);
create index asset_check_lines_asset_idx on public.asset_check_lines (asset_id);
create index asset_check_lines_found_by_idx on public.asset_check_lines (found_by);
create index asset_check_lines_listed_place_idx on public.asset_check_lines (listed_place_id);
create index asset_check_lines_owner_site_idx on public.asset_check_lines (owner_site_id);

-- Labels scanned in a check that no asset has.
create table public.asset_check_codes (
  check_id uuid not null references public.asset_checks (id),
  code text not null check (char_length(code) between 1 and 200),
  seen_at timestamptz not null default now(),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin(),
  primary key (check_id, code)
);
create index asset_check_codes_owner_site_idx on public.asset_check_codes (owner_site_id);

-- One row per scan sent, so a scan sent again after a lost connection counts once.
create table public.asset_check_scans (
  check_id uuid not null references public.asset_checks (id),
  scan_key uuid not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin(),
  primary key (check_id, scan_key)
);
create index asset_check_scans_owner_site_idx on public.asset_check_scans (owner_site_id);

-- Where an asset was and is, since when, and who moved it. The first row is where it started.
create table public.asset_moves (
  id uuid primary key default public.uuid_v7(),
  asset_id uuid not null references public.assets (id),
  moved_at timestamptz not null default now(),
  moved_by uuid references public.staff_members (id),
  quantity integer not null check (quantity between 1 and 99999),
  from_location_id uuid references public.locations (id),
  from_place_id uuid references public.places (id),
  from_division_id uuid references public.divisions (id),
  from_staff_id uuid references public.staff_members (id),
  to_location_id uuid not null references public.locations (id),
  to_place_id uuid references public.places (id),
  to_division_id uuid references public.divisions (id),
  to_staff_id uuid references public.staff_members (id),
  -- On the entry some pieces left: the new entry they are now.
  split_to uuid references public.assets (id),
  check_id uuid references public.asset_checks (id),
  note text check (char_length(note) between 1 and 300),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin()
);
comment on table public.asset_moves is 'Every place and keeper an asset had (ADR-108). Append-only.';
create index asset_moves_asset_idx on public.asset_moves (asset_id, moved_at desc);
create index asset_moves_moved_by_idx on public.asset_moves (moved_by);
create index asset_moves_from_location_idx on public.asset_moves (from_location_id);
create index asset_moves_from_place_idx on public.asset_moves (from_place_id);
create index asset_moves_from_division_idx on public.asset_moves (from_division_id);
create index asset_moves_from_staff_idx on public.asset_moves (from_staff_id);
create index asset_moves_to_location_idx on public.asset_moves (to_location_id);
create index asset_moves_to_place_idx on public.asset_moves (to_place_id);
create index asset_moves_to_division_idx on public.asset_moves (to_division_id);
create index asset_moves_to_staff_idx on public.asset_moves (to_staff_id);
create index asset_moves_split_to_idx on public.asset_moves (split_to);
create index asset_moves_check_idx on public.asset_moves (check_id);
create index asset_moves_owner_site_idx on public.asset_moves (owner_site_id);

-- How often something is serviced, and when it is due next.
create table public.maintenance_plans (
  id uuid primary key default public.uuid_v7(),
  asset_id uuid not null references public.assets (id),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  every_count integer not null check (every_count between 1 and 999),
  every_unit public.service_interval not null,
  next_due date not null,
  -- Who usually does it.
  supplier_id uuid references public.suppliers (id),
  is_active boolean not null default true,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin(),
  unique (id, asset_id)
);
comment on table public.maintenance_plans is 'Service plans of assets: what, how often, next due (ADR-108).';
create index maintenance_plans_asset_idx on public.maintenance_plans (asset_id);
create index maintenance_plans_supplier_idx on public.maintenance_plans (supplier_id);
create index maintenance_plans_due_idx on public.maintenance_plans (next_due) where is_active;
create index maintenance_plans_owner_site_idx on public.maintenance_plans (owner_site_id);

-- A repair or a service that was done. Its cost describes the asset; it is not an expense.
create table public.maintenance_records (
  id uuid primary key default public.uuid_v7(),
  asset_id uuid not null references public.assets (id),
  kind public.maintenance_kind not null,
  plan_id uuid,
  done_on date not null,
  work text not null check (work = btrim(work) and char_length(work) between 1 and 500),
  supplier_id uuid references public.suppliers (id),
  -- Someone who is not a supplier, such as one of the staff.
  done_by text check (char_length(done_by) between 1 and 120),
  cost_cents bigint check (cost_cents between 0 and 99999999999),
  -- The plan's next due before and after this record set it, so taking it back can restore it.
  plan_due_before date,
  plan_due_after date,
  created_by uuid references public.staff_members (id),
  created_at timestamptz not null default now(),
  -- A mistake is taken back with a reason: it stops counting but stays visible.
  removed_at timestamptz,
  removed_by uuid references public.staff_members (id),
  removed_reason text check (char_length(removed_reason) between 1 and 300),
  version integer not null default 1 check (version > 0),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin(),
  foreign key (plan_id, asset_id) references public.maintenance_plans (id, asset_id),
  unique (id, asset_id),
  check ((removed_at is null) = (removed_reason is null)),
  check (plan_id is not null or (plan_due_before is null and plan_due_after is null))
);
comment on table public.maintenance_records is 'Repairs and services done on assets (ADR-108). Taken back, never deleted.';
create index maintenance_records_asset_idx on public.maintenance_records (asset_id, done_on desc);
create index maintenance_records_plan_idx on public.maintenance_records (plan_id, asset_id);
create index maintenance_records_supplier_idx on public.maintenance_records (supplier_id);
create index maintenance_records_created_by_idx on public.maintenance_records (created_by);
create index maintenance_records_removed_by_idx on public.maintenance_records (removed_by);
create index maintenance_records_owner_site_idx on public.maintenance_records (owner_site_id);

-- Papers and pictures of an asset or of one of its repairs: receipts, invoices, warranties,
-- manuals. The file is in the private asset-files bucket.
create table public.asset_files (
  id uuid primary key default public.uuid_v7(),
  asset_id uuid not null references public.assets (id),
  maintenance_id uuid,
  kind public.asset_file_kind not null,
  title text not null check (title = btrim(title) and char_length(title) between 1 and 120),
  storage_path text not null unique
    check (storage_path ~ '^assets/[0-9a-f-]{36}/files/[0-9a-f-]{36}\.(webp|pdf)$'),
  content_type text not null check (content_type in ('image/webp', 'application/pdf')),
  bytes integer not null check (bytes between 1 and 10485760),
  -- Receipts and invoices show what was paid: only those with assets.costs open them.
  shows_cost boolean not null,
  added_by uuid references public.staff_members (id),
  added_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.staff_members (id),
  removed_reason text check (char_length(removed_reason) between 1 and 300),
  owner_site_id uuid references public.sites (id) default private.deployment_site_id(),
  origin public.record_origin not null default private.deployment_origin(),
  foreign key (maintenance_id, asset_id) references public.maintenance_records (id, asset_id),
  check ((removed_at is null) = (removed_reason is null))
);
comment on table public.asset_files is 'Receipts, invoices, warranties and manuals of assets and their repairs (ADR-108).';
create index asset_files_asset_idx on public.asset_files (asset_id);
create index asset_files_maintenance_idx on public.asset_files (maintenance_id, asset_id);
create index asset_files_added_by_idx on public.asset_files (added_by);
create index asset_files_removed_by_idx on public.asset_files (removed_by);
create index asset_files_owner_site_idx on public.asset_files (owner_site_id);

-- ---------------------------------------------------------------------------
-- 5. Ownership, guards, RLS
-- ---------------------------------------------------------------------------
alter table public.places enable row level security;
alter table public.asset_categories enable row level security;
alter table public.suppliers enable row level security;
alter table public.assets enable row level security;
alter table public.asset_checks enable row level security;
alter table public.asset_check_lines enable row level security;
alter table public.asset_check_codes enable row level security;
alter table public.asset_check_scans enable row level security;
alter table public.asset_moves enable row level security;
alter table public.maintenance_plans enable row level security;
alter table public.maintenance_records enable row level security;
alter table public.asset_files enable row level security;

insert into sync.ownership_rules (table_name, rule, note) values
  ('places', 'cloud', 'Set up in Admin (ADR-108)'),
  ('asset_categories', 'cloud', 'Business-wide master data (BUSINESS_OPERATIONS §2)'),
  ('suppliers', 'cloud', 'Business-wide master data; one first used offline is provisional (BUSINESS_OPERATIONS §2)'),
  ('assets', 'site', 'Assets kept at a location are the site''s (OFFLINE_FIRST §5.6)'),
  ('asset_checks', 'site', 'Room checks are walked at the site'),
  ('asset_check_lines', 'site', 'Written with its room check'),
  ('asset_check_codes', 'site', 'Written with its room check'),
  ('asset_check_scans', 'site', 'Written with its room check'),
  ('asset_moves', 'site', 'Written with its asset'),
  ('maintenance_plans', 'site', 'Kept with its asset'),
  ('maintenance_records', 'site', 'Written with its asset'),
  ('asset_files', 'site', 'Kept with its asset; the file is uploaded when online (BUSINESS_OPERATIONS §2)');

create trigger places_cloud_owner before insert or update or delete on public.places
  for each statement execute function private.assert_cloud_owner();
create trigger asset_categories_cloud_owner before insert or update or delete on public.asset_categories
  for each statement execute function private.assert_cloud_owner();
create trigger suppliers_cloud_owner before insert or update or delete on public.suppliers
  for each statement execute function private.assert_cloud_owner();

create trigger assets_owner before insert or update or delete on public.assets
  for each row execute function private.assert_owner();
create trigger asset_checks_owner before insert or update or delete on public.asset_checks
  for each row execute function private.assert_owner();
create trigger asset_check_lines_owner before insert or update or delete on public.asset_check_lines
  for each row execute function private.assert_owner();
create trigger asset_check_codes_owner before insert or update or delete on public.asset_check_codes
  for each row execute function private.assert_owner();
create trigger asset_check_scans_owner before insert or update or delete on public.asset_check_scans
  for each row execute function private.assert_owner();
create trigger asset_moves_owner before insert or update or delete on public.asset_moves
  for each row execute function private.assert_owner();
create trigger maintenance_plans_owner before insert or update or delete on public.maintenance_plans
  for each row execute function private.assert_owner();
create trigger maintenance_records_owner before insert or update or delete on public.maintenance_records
  for each row execute function private.assert_owner();
create trigger asset_files_owner before insert or update or delete on public.asset_files
  for each row execute function private.assert_owner();

-- Nothing of the history is rewritten or deleted.
create trigger asset_moves_append_only before update or delete on public.asset_moves
  for each row execute function private.reject_change();
create trigger asset_check_scans_append_only before update or delete on public.asset_check_scans
  for each row execute function private.reject_change();

create function private.reject_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'MAKOLA_IMMUTABLE: % rows are never deleted (retire, stop or take back instead)', tg_table_name
    using errcode = 'P0001';
end;
$$;
revoke all on function private.reject_delete() from public, anon, authenticated;

create trigger places_no_delete before delete on public.places for each row execute function private.reject_delete();
create trigger asset_categories_no_delete before delete on public.asset_categories
  for each row execute function private.reject_delete();
create trigger suppliers_no_delete before delete on public.suppliers for each row execute function private.reject_delete();
create trigger assets_no_delete before delete on public.assets for each row execute function private.reject_delete();
create trigger asset_checks_no_delete before delete on public.asset_checks
  for each row execute function private.reject_delete();
create trigger asset_check_lines_no_delete before delete on public.asset_check_lines
  for each row execute function private.reject_delete();
create trigger maintenance_plans_no_delete before delete on public.maintenance_plans
  for each row execute function private.reject_delete();
create trigger maintenance_records_no_delete before delete on public.maintenance_records
  for each row execute function private.reject_delete();
create trigger asset_files_no_delete before delete on public.asset_files
  for each row execute function private.reject_delete();

create trigger places_touch before update on public.places for each row execute function private.touch_updated_at();
create trigger asset_categories_touch before update on public.asset_categories
  for each row execute function private.touch_updated_at();
create trigger suppliers_touch before update on public.suppliers for each row execute function private.touch_updated_at();
create trigger assets_touch before update on public.assets for each row execute function private.touch_updated_at();
create trigger maintenance_plans_touch before update on public.maintenance_plans
  for each row execute function private.touch_updated_at();

create trigger places_protect before update on public.places
  for each row execute function private.protect_columns('location_id');
create trigger assets_protect before update on public.assets
  for each row execute function private.protect_columns('tag', 'created_by', 'created_at', 'split_from');

-- ---------------------------------------------------------------------------
-- 6. The files bucket
-- ---------------------------------------------------------------------------
-- Private: a person reads a file through a short signed link, made only when they may see
-- the asset, and for a receipt or an invoice only with assets.costs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('asset-files', 'asset-files', false, 4194304, array['image/webp', 'application/pdf'])
on conflict (id) do nothing;

-- The asset a path in asset-files belongs to: assets/{asset_id}/{uuid}.webp (the photo) or
-- assets/{asset_id}/files/{uuid}.{webp|pdf} (a paper). Null for any other shape.
create function private.asset_of_path(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case when p_name ~ '^assets/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp|files/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|pdf))$'
              then split_part(p_name, '/', 2)::uuid end;
$$;
revoke all on function private.asset_of_path(text) from public, anon;
grant execute on function private.asset_of_path(text) to authenticated;

create function private.can_write_asset_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.assets a
    where a.id = private.asset_of_path(p_name)
      and a.status <> 'retired'
      and a.location_id = any (private.my_locations('assets.edit')));
$$;
revoke all on function private.can_write_asset_file(text) from public, anon;
grant execute on function private.can_write_asset_file(text) to authenticated;

create function private.can_read_asset_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- A photo (split entries share theirs), or a paper not taken off; receipts and invoices
  -- only with assets.costs.
  select exists (select 1 from public.assets a
                 where a.photo_path = p_name and a.location_id = any (private.my_locations('assets.view')))
      or exists (select 1 from public.asset_files f
                 join public.assets a on a.id = f.asset_id
                 where f.storage_path = p_name and f.removed_at is null
                   and a.location_id = any (private.my_locations('assets.view'))
                   and (not f.shows_cost or a.location_id = any (private.my_locations('assets.costs'))));
$$;
revoke all on function private.can_read_asset_file(text) from public, anon;
grant execute on function private.can_read_asset_file(text) to authenticated;

create policy asset_files_read on storage.objects for select to authenticated
  using (bucket_id = 'asset-files' and private.can_read_asset_file(name));
create policy asset_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'asset-files' and private.can_write_asset_file(name));

-- ---------------------------------------------------------------------------
-- 7. Helpers
-- ---------------------------------------------------------------------------
-- A day as YYYY-MM-DD, or null.
create function private.jdate(p jsonb, k text)
returns date
language plpgsql
stable
set search_path = ''
as $$
begin
  case coalesce(jsonb_typeof(p -> k), 'null')
    when 'null' then return null;
    when 'string' then
      if p ->> k ~ '^\d{4}-\d{2}-\d{2}$' then
        begin
          return to_date(p ->> k, 'YYYY-MM-DD');
        exception when others then
          null;
        end;
        if to_char(to_date(p ->> k, 'YYYY-MM-DD'), 'YYYY-MM-DD') = p ->> k then
          return to_date(p ->> k, 'YYYY-MM-DD');
        end if;
      end if;
    else null;
  end case;
  raise exception 'MAKOLA_INVALID_INPUT: % must be a day (YYYY-MM-DD)', k using errcode = 'P0001';
end;
$$;
revoke all on function private.jdate(jsonb, text) from public, anon, authenticated;

-- Today where the location is.
create function private.location_today(p_location_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone l.timezone)::date from public.locations l where l.id = p_location_id;
$$;
revoke all on function private.location_today(uuid) from public, anon, authenticated;

-- Whether the caller holds an asset permission at the location.
create function private.asset_can(p_location_id uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_location_id = any (private.my_locations(p_permission));
$$;
revoke all on function private.asset_can(uuid, text) from public, anon, authenticated;

-- The asset, or "not found" when the caller may not see it (never saying that it exists),
-- or "forbidden" when they see it but may not do this. p_lock takes the row lock first.
create function private.asset_for(p_id uuid, p_permission text, p_lock boolean default false)
returns public.assets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.assets;
begin
  if p_lock then
    select * into v from public.assets where id = p_id for update;
  else
    select * into v from public.assets where id = p_id;
  end if;
  if not found or not private.asset_can(v.location_id, 'assets.view') then
    raise exception 'MAKOLA_NOT_FOUND: there is no such asset' using errcode = 'P0001';
  end if;
  if p_permission <> 'assets.view' and not private.asset_can(v.location_id, p_permission) then
    raise exception 'MAKOLA_FORBIDDEN: this needs %', p_permission using errcode = 'P0001';
  end if;
  return v;
end;
$$;
revoke all on function private.asset_for(uuid, text, boolean) from public, anon, authenticated;

create function private.asset_version(p_asset public.assets, p jsonb)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if private.jint(p, 'version') is distinct from p_asset.version then
    raise exception 'MAKOLA_STALE: someone changed this asset in the meantime; look at it again' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.asset_version(public.assets, jsonb) from public, anon, authenticated;

create function private.next_asset_tag()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select 'A-' || lpad(nextval('private.asset_tag_seq')::text, 4, '0');
$$;
revoke all on function private.next_asset_tag() from public, anon, authenticated;

-- The tag in a scanned or typed label: the QR's address (…/A/A-0031), A-0031, a-31, A 0031.
create function private.asset_tag_in(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'A-' || lpad(ltrim(m[1], '0'), 4, '0')
  from regexp_match(btrim(coalesce(p_code, '')), '(?:^|/)A[- ]?([0-9]{1,9})$', 'i') m
  where ltrim(m[1], '0') <> '';
$$;
revoke all on function private.asset_tag_in(text) from public, anon, authenticated;

-- The estimated value of an asset on a day: straight line from its price down to the residual
-- share over its useful life (ADR-108). Null without a price, a day bought or a useful life.
create function private.asset_value(p_asset public.assets, p_on date)
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_life integer;
  v_residual integer;
  v_cost numeric;
  v_months integer;
begin
  if p_asset.price_cents is null or p_asset.bought_on is null then
    return null;
  end if;
  select coalesce(p_asset.useful_life_months, c.useful_life_months), c.residual_percent
  into v_life, v_residual
  from public.asset_categories c where c.id = p_asset.category_id;
  if v_life is null then
    return null;
  end if;
  v_cost := p_asset.price_cents::numeric * p_asset.quantity;
  v_months := greatest(0, (extract(year from age(p_on, p_asset.bought_on)) * 12
                           + extract(month from age(p_on, p_asset.bought_on)))::integer);
  return round(v_cost - (v_cost - v_cost * v_residual / 100) * least(v_months, v_life) / v_life)::bigint;
end;
$$;
revoke all on function private.asset_value(public.assets, date) from public, anon, authenticated;

-- The earliest next due of an asset's active plans; none for a retired asset.
create function private.asset_next_service(p_asset_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select min(p.next_due)
  from public.maintenance_plans p
  join public.assets a on a.id = p.asset_id and a.status <> 'retired'
  where p.asset_id = p_asset_id and p.is_active;
$$;
revoke all on function private.asset_next_service(uuid) from public, anon, authenticated;

create function private.staff_name(p_staff_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.display_name from public.staff_members s where s.id = p_staff_id;
$$;
revoke all on function private.staff_name(uuid) from public, anon, authenticated;

-- Where an asset is, in words.
create function private.asset_where(p_location_id uuid, p_place_id uuid, p_division_id uuid, p_staff_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'location_id', p_location_id,
    'location', (select l.name from public.locations l where l.id = p_location_id),
    'place_id', p_place_id,
    'place', (select pl.name from public.places pl where pl.id = p_place_id),
    'division_id', p_division_id,
    'division', (select d.name from public.divisions d where d.id = p_division_id),
    'staff_id', p_staff_id,
    'staff', private.staff_name(p_staff_id));
$$;
revoke all on function private.asset_where(uuid, uuid, uuid, uuid) from public, anon, authenticated;

-- A new place, division or person for an asset at a location: each must be in use there.
create function private.check_asset_where(p_location_id uuid, p_place_id uuid, p_division_id uuid, p_staff_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.locations l where l.id = p_location_id and l.is_active) then
    raise exception 'MAKOLA_INVALID_INPUT: location: this location is not in use' using errcode = 'P0001';
  end if;
  if p_place_id is not null and not exists (
    select 1 from public.places p where p.id = p_place_id and p.location_id = p_location_id and p.is_active) then
    raise exception 'MAKOLA_INVALID_INPUT: place: choose a place in use at this location' using errcode = 'P0001';
  end if;
  if p_division_id is not null and not exists (
    select 1 from public.division_locations dl
    where dl.division_id = p_division_id and dl.location_id = p_location_id and dl.is_active) then
    raise exception 'MAKOLA_INVALID_INPUT: division: this division is not at this location' using errcode = 'P0001';
  end if;
  if p_staff_id is not null and not exists (
    select 1 from public.staff_members s
    where s.id = p_staff_id and s.status in ('active', 'invited')
      and exists (select 1 from public.division_locations dl
                  where dl.location_id = p_location_id
                    and dl.id = any (private.staff_member_outlets(s.id)))) then
    raise exception 'MAKOLA_INVALID_INPUT: staff: this person does not work here now' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.check_asset_where(uuid, uuid, uuid, uuid) from public, anon, authenticated;

-- An asset as the caller may see it: costs only with assets.costs.
create function private.asset_json(p_asset public.assets, p_costs boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.location_today(p_asset.location_id);
  v_next date := private.asset_next_service(p_asset.id);
  v_value_on date := case when p_asset.status = 'retired' then p_asset.retired_on else v_today end;
  v_value bigint;
begin
  v_value := case when p_costs then private.asset_value(p_asset, v_value_on) end;
  return jsonb_build_object(
    'id', p_asset.id, 'tag', p_asset.tag, 'name', p_asset.name, 'version', p_asset.version,
    'category_id', p_asset.category_id,
    'category', (select c.name from public.asset_categories c where c.id = p_asset.category_id),
    'quantity', p_asset.quantity, 'make', p_asset.make, 'model', p_asset.model,
    'serial_number', p_asset.serial_number, 'power', p_asset.power,
    'status', p_asset.status, 'condition', p_asset.condition, 'notes', p_asset.notes,
    'photo_path', p_asset.photo_path,
    'where', private.asset_where(p_asset.location_id, p_asset.place_id, p_asset.division_id, p_asset.assigned_staff_id),
    'supplier_id', p_asset.supplier_id,
    'supplier', (select s.name from public.suppliers s where s.id = p_asset.supplier_id),
    'bought_on', p_asset.bought_on, 'warranty_until', p_asset.warranty_until,
    'warranty_ended', p_asset.warranty_until < v_today,
    'next_service', v_next, 'service_late', v_next < v_today,
    'retired', case when p_asset.status = 'retired' then jsonb_build_object(
      'on', p_asset.retired_on, 'how', p_asset.retired_how, 'reason', p_asset.retired_reason,
      'received_cents', case when p_costs then p_asset.received_cents end) end,
    'split_from', (select jsonb_build_object('id', s.id, 'tag', s.tag, 'name', s.name)
                   from public.assets s where s.id = p_asset.split_from
                     and private.asset_can(s.location_id, 'assets.view')),
    'today', v_today,
    'costs', case when p_costs then jsonb_build_object(
      'price_cents', p_asset.price_cents,
      'paid_cents', p_asset.price_cents * p_asset.quantity,
      'useful_life_months', p_asset.useful_life_months,
      'category_life_months', (select c.useful_life_months from public.asset_categories c where c.id = p_asset.category_id),
      'value_cents', v_value,
      'value_on', v_value_on,
      'gain_cents', case when p_asset.retired_how = 'sold' and p_asset.received_cents is not null and v_value is not null
                         then p_asset.received_cents - v_value end) end);
end;
$$;
revoke all on function private.asset_json(public.assets, boolean) from public, anon, authenticated;

-- The facts of an asset as words, for the audit log's before and after. Costs sit under "costs",
-- so the history can leave them out for people without assets.costs.
create function private.asset_facts(p_asset public.assets)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'name', p_asset.name,
    'category', (select c.name from public.asset_categories c where c.id = p_asset.category_id),
    'quantity', p_asset.quantity, 'make', p_asset.make, 'model', p_asset.model,
    'serial_number', p_asset.serial_number, 'power', p_asset.power, 'status', p_asset.status,
    'condition', p_asset.condition, 'notes', p_asset.notes,
    'supplier', (select s.name from public.suppliers s where s.id = p_asset.supplier_id),
    'bought_on', p_asset.bought_on, 'warranty_until', p_asset.warranty_until,
    'costs', jsonb_strip_nulls(jsonb_build_object('price_cents', p_asset.price_cents,
                                                  'useful_life_months', p_asset.useful_life_months))));
$$;
revoke all on function private.asset_facts(public.assets) from public, anon, authenticated;

-- The fields that changed, before and after.
create function private.json_diff(p_before jsonb, p_after jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'before', coalesce((select jsonb_object_agg(k, p_before -> k) from jsonb_object_keys(p_before || p_after) k
                        where p_before -> k is distinct from p_after -> k and k <> 'costs'), '{}')
              || case when p_before -> 'costs' is distinct from p_after -> 'costs'
                      then jsonb_build_object('costs', coalesce(p_before -> 'costs', '{}')) else '{}' end,
    'after', coalesce((select jsonb_object_agg(k, p_after -> k) from jsonb_object_keys(p_before || p_after) k
                       where p_before -> k is distinct from p_after -> k and k <> 'costs'), '{}')
             || case when p_before -> 'costs' is distinct from p_after -> 'costs'
                     then jsonb_build_object('costs', coalesce(p_after -> 'costs', '{}')) else '{}' end);
$$;
revoke all on function private.json_diff(jsonb, jsonb) from public, anon, authenticated;

-- One row of an asset's moves. p_asset gives where it was; p_for, when set, is the entry the row
-- belongs to (the new entry of a split, which starts where the group was).
create function private.record_asset_move(
  p_asset public.assets, p_quantity integer, p_to_location uuid, p_to_place uuid, p_to_division uuid,
  p_to_staff uuid, p_split_to uuid, p_check_id uuid, p_note text, p_first boolean default false,
  p_for uuid default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.asset_moves (asset_id, moved_by, quantity, from_location_id, from_place_id, from_division_id,
                                  from_staff_id, to_location_id, to_place_id, to_division_id, to_staff_id,
                                  split_to, check_id, note)
  values (coalesce(p_for, p_asset.id), private.my_staff_id(), p_quantity,
          case when not p_first then p_asset.location_id end,
          case when not p_first then p_asset.place_id end,
          case when not p_first then p_asset.division_id end,
          case when not p_first then p_asset.assigned_staff_id end,
          p_to_location, p_to_place, p_to_division, p_to_staff, p_split_to, p_check_id, p_note);
$$;
revoke all on function private.record_asset_move(public.assets, integer, uuid, uuid, uuid, uuid, uuid, uuid, text, boolean, uuid)
  from public, anon, authenticated;

-- Splits p_quantity pieces off a group into a new entry with a new tag, every detail copied
-- except the serial number (it names one piece, which stays) and, when p_plans, the active
-- service plans. The new entry starts where p_where says. Returns the new entry.
create function private.split_asset(p_asset public.assets, p_quantity integer, p_location uuid, p_place uuid,
                                    p_division uuid, p_staff uuid, p_plans boolean)
returns public.assets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.assets;
begin
  insert into public.assets (location_id, tag, name, category_id, quantity, make, model, power, status, condition,
                             notes, photo_path, place_id, division_id, assigned_staff_id, supplier_id, bought_on,
                             price_cents, warranty_until, useful_life_months, split_from, created_by)
  values (p_location, private.next_asset_tag(), p_asset.name, p_asset.category_id, p_quantity, p_asset.make,
          p_asset.model, p_asset.power, p_asset.status, p_asset.condition, p_asset.notes, p_asset.photo_path,
          p_place, p_division, p_staff, p_asset.supplier_id, p_asset.bought_on, p_asset.price_cents,
          p_asset.warranty_until, p_asset.useful_life_months, p_asset.id, private.my_staff_id())
  returning * into v;
  update public.assets set quantity = quantity - p_quantity, version = version + 1 where id = p_asset.id;
  if p_plans then
    insert into public.maintenance_plans (asset_id, name, every_count, every_unit, next_due, supplier_id)
    select v.id, p.name, p.every_count, p.every_unit, p.next_due, p.supplier_id
    from public.maintenance_plans p where p.asset_id = p_asset.id and p.is_active;
  end if;
  return v;
end;
$$;
revoke all on function private.split_asset(public.assets, integer, uuid, uuid, uuid, uuid, boolean)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. Reading
-- ---------------------------------------------------------------------------
-- What the asset pages of a location need: what the caller may do, the categories, places,
-- suppliers, divisions and people to choose from.
create function api.asset_setup(p_location_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_location_id is null or not private.asset_can(p_location_id, 'assets.view') then
    raise exception 'MAKOLA_FORBIDDEN: assets need assets.view at this location' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'location', (select jsonb_build_object('id', l.id, 'name', l.name, 'timezone', l.timezone,
                                           'today', private.location_today(l.id))
                 from public.locations l where l.id = p_location_id),
    'can', jsonb_build_object(
      'edit', private.asset_can(p_location_id, 'assets.edit'),
      'move', private.asset_can(p_location_id, 'assets.move'),
      'check', private.asset_can(p_location_id, 'assets.check'),
      'costs', private.asset_can(p_location_id, 'assets.costs'),
      'retire', private.asset_can(p_location_id, 'assets.retire')),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'useful_life_months', c.useful_life_months,
        'residual_percent', c.residual_percent, 'is_active', c.is_active,
        'assets', (select count(*) from public.assets a
                   where a.category_id = c.id and a.location_id = p_location_id and a.status <> 'retired'))
        order by lower(c.name))
      from public.asset_categories c), '[]'),
    'places', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'is_active', p.is_active,
        'assets', (select count(*) from public.assets a where a.place_id = p.id and a.status <> 'retired'))
        order by lower(p.name))
      from public.places p where p.location_id = p_location_id), '[]'),
    'suppliers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'contact_name', s.contact_name, 'phone', s.phone, 'email', s.email,
        'account_number', s.account_number, 'notes', s.notes, 'is_active', s.is_active)
        order by lower(s.name))
      from public.suppliers s), '[]'),
    'divisions', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'code', d.code) order by d.code)
      from public.divisions d
      join public.division_locations dl on dl.division_id = d.id and dl.location_id = p_location_id and dl.is_active),
      '[]'),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.display_name) order by lower(s.display_name))
      from public.staff_members s
      where s.status in ('active', 'invited')
        and exists (select 1 from public.division_locations dl
                    where dl.location_id = p_location_id and dl.id = any (private.staff_member_outlets(s.id)))),
      '[]'));
end;
$$;
revoke all on function api.asset_setup(uuid) from public, anon;
grant execute on function api.asset_setup(uuid) to authenticated;

-- The asset list of a location: a Show choice (all, service, repair, warranty, no_place,
-- retired), words that must all match, filters, a sort and a page. The counts of each Show
-- choice follow the words and the filters, so each one says what it would give.
create function api.asset_list(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_location uuid := private.juuid(p, 'location_id');
  v_show text := coalesce(private.jtext(p, 'show', 20), 'all');
  v_search text := private.jtext(p, 'search', 120);
  v_category uuid := private.juuid(p, 'category_id');
  v_place uuid := private.juuid(p, 'place_id');
  v_division uuid := private.juuid(p, 'division_id');
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_sort text := coalesce(private.jtext(p, 'sort', 20), 'tag');
  v_desc boolean := coalesce(private.jtext(p, 'dir', 4), 'asc') = 'desc';
  v_page integer := greatest(1, coalesce(private.jint(p, 'page'), 1)::integer);
  v_size integer := least(200, greatest(1, coalesce(private.jint(p, 'size'), 50)::integer));
  v_today date;
  v_words text[];
  v_result jsonb;
begin
  perform private.assert_keys(p, array['location_id', 'show', 'search', 'category_id', 'place_id', 'division_id',
                                       'supplier_id', 'sort', 'dir', 'page', 'size'], 'the asset list');
  if v_location is null or not private.asset_can(v_location, 'assets.view') then
    raise exception 'MAKOLA_FORBIDDEN: assets need assets.view at this location' using errcode = 'P0001';
  end if;
  if v_show not in ('all', 'service', 'repair', 'warranty', 'no_place', 'retired') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown choice of assets to show' using errcode = 'P0001';
  end if;
  if v_sort not in ('tag', 'name', 'category', 'place', 'assigned', 'status', 'service') then
    raise exception 'MAKOLA_INVALID_INPUT: unknown sort' using errcode = 'P0001';
  end if;
  v_today := private.location_today(v_location);
  -- Each word is matched as written: % and _ are not wildcards.
  v_words := array(select replace(replace(replace(lower(w), '\', '\\'), '%', '\%'), '_', '\_')
                   from regexp_split_to_table(coalesce(v_search, ''), '\s+') w where w <> '');

  with base as (
    select a.*, private.asset_next_service(a.id) as next_service,
           c.name as category_name, pl.name as place_name, d.name as division_name,
           s.display_name as staff_name
    from public.assets a
    join public.asset_categories c on c.id = a.category_id
    left join public.places pl on pl.id = a.place_id
    left join public.divisions d on d.id = a.division_id
    left join public.staff_members s on s.id = a.assigned_staff_id
    where a.location_id = v_location
      and (v_category is null or a.category_id = v_category)
      and (v_place is null or a.place_id = v_place)
      and (v_division is null or a.division_id = v_division)
      and (v_supplier is null or a.supplier_id = v_supplier
           or exists (select 1 from public.maintenance_records r
                      where r.asset_id = a.id and r.supplier_id = v_supplier and r.removed_at is null))
      and not exists (
        select 1 from unnest(v_words) w
        where not (lower(a.tag) like '%' || w || '%' or lower(a.name) like '%' || w || '%'
                   or lower(coalesce(a.serial_number, '')) like '%' || w || '%'
                   or lower(coalesce(a.make, '')) like '%' || w || '%'
                   or lower(coalesce(a.model, '')) like '%' || w || '%'
                   or lower(c.name) like '%' || w || '%'
                   or lower(coalesce(pl.name, '')) like '%' || w || '%'
                   or lower(coalesce(d.name, '')) like '%' || w || '%'
                   or lower(coalesce(s.display_name, '')) like '%' || w || '%'))
  ),
  shown as (
    select b.*,
           b.status <> 'retired' as is_all,
           b.status <> 'retired' and b.next_service <= v_today + 30 as is_service,
           b.status = 'in_repair' as is_repair,
           b.status <> 'retired' and b.warranty_until between v_today and v_today + 60 as is_warranty,
           b.status <> 'retired' and b.place_id is null as is_no_place,
           b.status = 'retired' as is_retired
    from base b
  ),
  picked as (
    select s.* from shown s
    where case v_show when 'all' then s.is_all when 'service' then s.is_service when 'repair' then s.is_repair
                      when 'warranty' then s.is_warranty when 'no_place' then s.is_no_place else s.is_retired end
  ),
  ordered as (
    select pk.*, row_number() over (order by
      -- Empty values last whichever way.
      case v_sort when 'category' then pk.category_name is null when 'place' then pk.place_name is null
                  when 'assigned' then coalesce(pk.staff_name, pk.division_name) is null
                  when 'service' then pk.next_service is null else false end,
      case when not v_desc then case v_sort
        when 'name' then lower(pk.name) when 'category' then lower(pk.category_name)
        when 'place' then lower(pk.place_name) when 'assigned' then lower(coalesce(pk.staff_name, pk.division_name))
        when 'status' then (array_position(array['in_repair', 'out_of_service', 'in_use', 'in_storage', 'retired'],
                                           pk.status::text))::text
        when 'service' then to_char(pk.next_service, 'YYYY-MM-DD') end end asc,
      case when v_desc then case v_sort
        when 'name' then lower(pk.name) when 'category' then lower(pk.category_name)
        when 'place' then lower(pk.place_name) when 'assigned' then lower(coalesce(pk.staff_name, pk.division_name))
        when 'status' then (array_position(array['in_repair', 'out_of_service', 'in_use', 'in_storage', 'retired'],
                                           pk.status::text))::text
        when 'service' then to_char(pk.next_service, 'YYYY-MM-DD') end end desc,
      case when v_desc and v_sort = 'tag' then length(pk.tag) end desc,
      case when v_desc and v_sort = 'tag' then pk.tag end desc,
      length(pk.tag), pk.tag) as n
    from picked pk
  )
  select jsonb_build_object(
    'today', v_today,
    'counts', (select jsonb_build_object(
      'all', count(*) filter (where is_all), 'service', count(*) filter (where is_service),
      'repair', count(*) filter (where is_repair), 'warranty', count(*) filter (where is_warranty),
      'no_place', count(*) filter (where is_no_place), 'retired', count(*) filter (where is_retired)) from shown),
    'total', (select count(*) from picked),
    'page', v_page, 'size', v_size,
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'tag', o.tag, 'name', o.name, 'quantity', o.quantity, 'category', o.category_name,
        'place', o.place_name, 'division', o.division_name, 'staff', o.staff_name, 'status', o.status,
        'condition', o.condition, 'serial_number', o.serial_number, 'next_service', o.next_service,
        'service_late', o.next_service < v_today, 'warranty_until', o.warranty_until,
        'has_photo', o.photo_path is not null) order by o.n)
      from ordered o where o.n > (v_page - 1) * v_size and o.n <= v_page * v_size), '[]'))
  into v_result;
  return v_result;
end;
$$;
revoke all on function api.asset_list(jsonb) from public, anon;
grant execute on function api.asset_list(jsonb) to authenticated;

-- One asset with its service plans, this year's repairs and services, its papers and what the
-- caller may do with it.
create function api.asset(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.assets := private.asset_for(p_id, 'assets.view');
  v_costs boolean := private.asset_can(v.location_id, 'assets.costs');
  v_today date := private.location_today(v.location_id);
  v_year date := date_trunc('year', v_today)::date;
begin
  return private.asset_json(v, v_costs) || jsonb_build_object(
    'can', jsonb_build_object(
      'edit', v.status <> 'retired' and private.asset_can(v.location_id, 'assets.edit'),
      'move', v.status <> 'retired' and private.asset_can(v.location_id, 'assets.move'),
      'retire', v.status <> 'retired' and private.asset_can(v.location_id, 'assets.retire'),
      'bring_back', v.status = 'retired' and private.asset_can(v.location_id, 'assets.retire'),
      'costs', v_costs),
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', pl.id, 'name', pl.name, 'every_count', pl.every_count, 'every_unit', pl.every_unit,
        'next_due', pl.next_due, 'late', pl.is_active and v.status <> 'retired' and pl.next_due < v_today,
        'supplier_id', pl.supplier_id,
        'supplier', (select s.name from public.suppliers s where s.id = pl.supplier_id),
        'is_active', pl.is_active, 'version', pl.version,
        'last_done', (select max(r.done_on) from public.maintenance_records r
                      where r.plan_id = pl.id and r.removed_at is null))
        order by not pl.is_active, pl.next_due)
      from public.maintenance_plans pl where pl.asset_id = v.id), '[]'),
    'this_year', jsonb_build_object(
      'from', v_year,
      'count', (select count(*) from public.maintenance_records r
                where r.asset_id = v.id and r.removed_at is null and r.done_on >= v_year),
      'cost_cents', case when v_costs then (select coalesce(sum(r.cost_cents), 0) from public.maintenance_records r
                                            where r.asset_id = v.id and r.removed_at is null and r.done_on >= v_year) end,
      'records', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', r.id, 'kind', r.kind, 'done_on', r.done_on, 'work', r.work,
          'cost_cents', case when v_costs then r.cost_cents end) order by r.done_on desc, r.created_at desc)
        from public.maintenance_records r
        where r.asset_id = v.id and r.removed_at is null and r.done_on >= v_year), '[]')),
    'files', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', f.id, 'kind', f.kind, 'title', f.title, 'path', f.storage_path, 'content_type', f.content_type,
        'bytes', f.bytes, 'added_at', f.added_at, 'maintenance_id', f.maintenance_id,
        'maintenance', (select jsonb_build_object('kind', r.kind, 'done_on', r.done_on, 'work', r.work)
                        from public.maintenance_records r where r.id = f.maintenance_id))
        order by f.added_at desc)
      from public.asset_files f
      where f.asset_id = v.id and f.removed_at is null and (not f.shows_cost or v_costs)), '[]'),
    'parts', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'tag', s.tag, 'quantity', s.quantity, 'status', s.status)
                       order by length(s.tag), s.tag)
      from public.assets s where s.split_from = v.id and private.asset_can(s.location_id, 'assets.view')), '[]'));
end;
$$;
revoke all on function api.asset(uuid) from public, anon;
grant execute on function api.asset(uuid) to authenticated;

-- An asset from a scanned or typed label: the tag, or else a serial number that exactly one
-- asset the caller may see has (retired ones only when nothing else matches).
create function api.find_asset(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tag text := private.asset_tag_in(p_code);
  v_code text := btrim(coalesce(p_code, ''));
  v_ids uuid[];
begin
  if char_length(v_code) = 0 or char_length(v_code) > 200 then
    raise exception 'MAKOLA_INVALID_INPUT: scan or type a label' using errcode = 'P0001';
  end if;
  if v_tag is not null then
    select array_agg(a.id) into v_ids from public.assets a
    where a.tag = v_tag and private.asset_can(a.location_id, 'assets.view');
  end if;
  if v_ids is null then
    select array_agg(a.id order by a.status = 'retired') into v_ids from (
      select a.id, a.status from public.assets a
      where lower(a.serial_number) = lower(v_code) and private.asset_can(a.location_id, 'assets.view')
      order by a.status = 'retired' limit 2) a;
    -- Two live assets with the same serial: the label does not say which.
    if cardinality(v_ids) = 2 and (select count(*) from public.assets a
                                   where a.id = any (v_ids) and a.status <> 'retired') <> 1 then
      v_ids := null;
    end if;
  end if;
  if v_ids is null then
    raise exception 'MAKOLA_NOT_FOUND: no asset has this label' using errcode = 'P0001';
  end if;
  return (select jsonb_build_object('id', a.id, 'tag', a.tag, 'name', a.name, 'location_id', a.location_id)
          from public.assets a where a.id = v_ids[1]);
end;
$$;
revoke all on function api.find_asset(text) from public, anon;
grant execute on function api.find_asset(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Adding and changing
-- ---------------------------------------------------------------------------
-- Adds an asset (no id) or changes one (id and version). Where it is and who has it are set
-- when it is added and changed only by a move; its count can only grow here (fewer pieces
-- are a retirement). A price is kept as it is when the caller may not see costs.
create function api.save_asset(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_old public.assets;
  v public.assets;
  v_location uuid;
  v_costs boolean;
  v_name text := private.jtext(p, 'name', 120);
  v_category uuid := private.juuid(p, 'category_id');
  v_quantity bigint := coalesce(private.jint(p, 'quantity'), 1);
  v_status text := coalesce(private.jtext(p, 'status', 20), 'in_use');
  v_condition text := private.jtext(p, 'condition', 10);
  v_bought date := private.jdate(p, 'bought_on');
  v_warranty date := private.jdate(p, 'warranty_until');
  v_price bigint := private.jint(p, 'price_cents');
  v_life bigint := private.jint(p, 'useful_life_months');
  v_supplier uuid := private.juuid(p, 'supplier_id');
  v_today date;
  v_diff jsonb;
begin
  perform private.assert_keys(p, array['id', 'version', 'location_id', 'name', 'category_id', 'quantity', 'make',
                                       'model', 'serial_number', 'power', 'status', 'condition', 'notes', 'place_id',
                                       'division_id', 'assigned_staff_id', 'supplier_id', 'bought_on', 'price_cents',
                                       'warranty_until', 'useful_life_months'], 'an asset');
  if v_id is null then
    v_location := private.juuid(p, 'location_id');
    if v_location is null or not private.asset_can(v_location, 'assets.edit') then
      raise exception 'MAKOLA_FORBIDDEN: adding assets needs assets.edit at this location' using errcode = 'P0001';
    end if;
  else
    if p ? 'location_id' or p ? 'place_id' or p ? 'division_id' or p ? 'assigned_staff_id' then
      raise exception 'MAKOLA_INVALID_INPUT: move the asset to change where it is or who has it'
        using errcode = 'P0001';
    end if;
    v_old := private.asset_for(v_id, 'assets.edit', true);
    perform private.asset_version(v_old, p);
    if v_old.status = 'retired' then
      raise exception 'MAKOLA_INVALID_INPUT: this asset is retired; bring it back first' using errcode = 'P0001';
    end if;
    v_location := v_old.location_id;
  end if;
  v_costs := private.asset_can(v_location, 'assets.costs');
  v_today := private.location_today(v_location);

  if v_name is null then
    raise exception 'MAKOLA_INVALID_INPUT: name: give the asset a name' using errcode = 'P0001';
  end if;
  if v_category is null or not exists (select 1 from public.asset_categories c where c.id = v_category
                                        and (c.is_active or c.id = v_old.category_id)) then
    raise exception 'MAKOLA_INVALID_INPUT: category: choose a category' using errcode = 'P0001';
  end if;
  if v_quantity not between 1 and 99999 then
    raise exception 'MAKOLA_INVALID_INPUT: quantity: between 1 and 99,999' using errcode = 'P0001';
  end if;
  if v_id is not null and v_quantity < v_old.quantity then
    raise exception 'MAKOLA_INVALID_INPUT: quantity: fewer pieces are retired (sold, scrapped, lost …), not typed in'
      using errcode = 'P0001';
  end if;
  if v_status not in ('in_use', 'in_storage', 'in_repair', 'out_of_service') then
    raise exception 'MAKOLA_INVALID_INPUT: status: choose in use, in storage, in repair or out of service'
      using errcode = 'P0001';
  end if;
  if v_condition is not null and v_condition not in ('new', 'good', 'fair', 'poor') then
    raise exception 'MAKOLA_INVALID_INPUT: condition: choose new, good, fair or poor' using errcode = 'P0001';
  end if;
  if v_bought > v_today then
    raise exception 'MAKOLA_INVALID_INPUT: bought_on: this day has not come yet' using errcode = 'P0001';
  end if;
  if v_price is not null and v_price not between 0 and 99999999999 then
    raise exception 'MAKOLA_INVALID_INPUT: price_cents: the price is not a usable amount' using errcode = 'P0001';
  end if;
  if v_life is not null and v_life not between 1 and 600 then
    raise exception 'MAKOLA_INVALID_INPUT: useful_life_months: between 1 month and 50 years' using errcode = 'P0001';
  end if;
  if v_supplier is not null and not exists (select 1 from public.suppliers s where s.id = v_supplier
                                             and (s.is_active or s.id = v_old.supplier_id)) then
    raise exception 'MAKOLA_INVALID_INPUT: supplier: choose a supplier in use' using errcode = 'P0001';
  end if;
  -- Hidden amounts are never overwritten by someone who cannot see them.
  if not v_costs then
    v_price := v_old.price_cents;
    v_life := v_old.useful_life_months;
  end if;

  if v_id is null then
    perform private.check_asset_where(v_location, private.juuid(p, 'place_id'), private.juuid(p, 'division_id'),
                                      private.juuid(p, 'assigned_staff_id'));
    insert into public.assets (location_id, tag, name, category_id, quantity, make, model, serial_number, power,
                               status, condition, notes, place_id, division_id, assigned_staff_id, supplier_id,
                               bought_on, price_cents, warranty_until, useful_life_months, created_by)
    values (v_location, private.next_asset_tag(), v_name, v_category, v_quantity, private.jtext(p, 'make', 80),
            private.jtext(p, 'model', 80), private.jtext(p, 'serial_number', 80), private.jtext(p, 'power', 40),
            v_status::public.asset_status, v_condition::public.asset_condition, private.jtext(p, 'notes', 4000),
            private.juuid(p, 'place_id'), private.juuid(p, 'division_id'), private.juuid(p, 'assigned_staff_id'),
            v_supplier, v_bought, v_price, v_warranty, v_life, private.my_staff_id())
    returning * into v;
    perform private.record_asset_move(v, v.quantity, v.location_id, v.place_id, v.division_id, v.assigned_staff_id,
                                      null, null, null, true);
    perform private.audit('asset.added', 'asset', v.id, null,
                          jsonb_build_object('tag', v.tag) || private.asset_facts(v), null, v.location_id);
  else
    v := v_old;
    v.name := v_name; v.category_id := v_category; v.quantity := v_quantity;
    v.make := private.jtext(p, 'make', 80); v.model := private.jtext(p, 'model', 80);
    v.serial_number := private.jtext(p, 'serial_number', 80); v.power := private.jtext(p, 'power', 40);
    v.status := v_status::public.asset_status; v.condition := v_condition::public.asset_condition;
    v.notes := private.jtext(p, 'notes', 4000); v.supplier_id := v_supplier; v.bought_on := v_bought;
    v.price_cents := v_price; v.warranty_until := v_warranty; v.useful_life_months := v_life;
    v_diff := private.json_diff(private.asset_facts(v_old), private.asset_facts(v));
    if v_diff -> 'after' = '{}'::jsonb then
      -- Nothing changed: no new version, nothing written.
      return jsonb_build_object('id', v_old.id, 'tag', v_old.tag, 'version', v_old.version, 'changed', false);
    end if;
    update public.assets
    set name = v.name, category_id = v.category_id, quantity = v.quantity, make = v.make, model = v.model,
        serial_number = v.serial_number, power = v.power, status = v.status, condition = v.condition,
        notes = v.notes, supplier_id = v.supplier_id, bought_on = v.bought_on, price_cents = v.price_cents,
        warranty_until = v.warranty_until, useful_life_months = v.useful_life_months, version = version + 1
    where id = v_id
    returning * into v;
    perform private.audit('asset.changed', 'asset', v.id, v_diff -> 'before', v_diff -> 'after', null, v.location_id);
  end if;
  return jsonb_build_object('id', v.id, 'tag', v.tag, 'version', v.version, 'changed', true);
end;
$$;
revoke all on function api.save_asset(jsonb) from public, anon;
grant execute on function api.save_asset(jsonb) to authenticated;

-- Moves an asset, or some pieces of a group (they become a new entry with a new tag), to
-- another place, division or person, or to another location. Needs assets.move where it is
-- and where it goes.
create function api.move_asset(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.assets;
  v_moved public.assets;
  v_part public.assets;
  v_location uuid;
  v_place uuid := private.juuid(p, 'place_id');
  v_division uuid := private.juuid(p, 'division_id');
  v_staff uuid := private.juuid(p, 'assigned_staff_id');
  v_quantity bigint;
  v_note text := private.jtext(p, 'note', 300);
  v_check uuid := private.juuid(p, 'check_id');
begin
  perform private.assert_keys(p, array['id', 'version', 'quantity', 'location_id', 'place_id', 'division_id',
                                       'assigned_staff_id', 'note', 'check_id'], 'a move');
  v := private.asset_for(private.juuid(p, 'id'), 'assets.move', true);
  perform private.asset_version(v, p);
  if v.status = 'retired' then
    raise exception 'MAKOLA_INVALID_INPUT: this asset is retired; bring it back first' using errcode = 'P0001';
  end if;
  v_location := coalesce(private.juuid(p, 'location_id'), v.location_id);
  if not private.asset_can(v_location, 'assets.move') then
    raise exception 'MAKOLA_FORBIDDEN: moving there needs assets.move at that location' using errcode = 'P0001';
  end if;
  v_quantity := coalesce(private.jint(p, 'quantity'), v.quantity);
  if v_quantity < 1 or v_quantity > v.quantity then
    raise exception 'MAKOLA_INVALID_INPUT: quantity: there are only %', v.quantity using errcode = 'P0001';
  end if;
  if v_location = v.location_id and v_place is not distinct from v.place_id
     and v_division is not distinct from v.division_id and v_staff is not distinct from v.assigned_staff_id then
    raise exception 'MAKOLA_INVALID_INPUT: it is already there; choose another place, division or person'
      using errcode = 'P0001';
  end if;
  -- Only what changes must be in use: an asset may stay in a place no longer used.
  perform private.check_asset_where(
    v_location,
    case when v_place is distinct from v.place_id or v_location <> v.location_id then v_place end,
    case when v_division is distinct from v.division_id or v_location <> v.location_id then v_division end,
    case when v_staff is distinct from v.assigned_staff_id or v_location <> v.location_id then v_staff end);
  if v_check is not null and not exists (select 1 from public.asset_checks c where c.id = v_check) then
    raise exception 'MAKOLA_INVALID_INPUT: unknown room check' using errcode = 'P0001';
  end if;

  if v_quantity < v.quantity then
    v_part := private.split_asset(v, v_quantity::integer, v_location, v_place, v_division, v_staff, true);
    perform private.record_asset_move(v, v_quantity::integer, v_location, v_place, v_division, v_staff, v_part.id,
                                      v_check, v_note);
    perform private.record_asset_move(v, v_quantity::integer, v_location, v_place, v_division, v_staff, null,
                                      v_check, v_note, false, v_part.id);
    v_moved := v_part;
  else
    perform private.record_asset_move(v, v.quantity, v_location, v_place, v_division, v_staff, null, v_check, v_note);
    update public.assets
    set location_id = v_location, place_id = v_place, division_id = v_division, assigned_staff_id = v_staff,
        version = version + 1
    where id = v.id
    returning * into v_moved;
  end if;
  perform private.audit('asset.moved', 'asset', v.id,
                        private.asset_where(v.location_id, v.place_id, v.division_id, v.assigned_staff_id),
                        private.asset_where(v_location, v_place, v_division, v_staff)
                          || jsonb_build_object('quantity', v_quantity, 'note', v_note,
                                                'split_to', case when v_part.id is not null then v_part.tag end),
                        null, v.location_id);
  return jsonb_build_object('id', v_moved.id, 'tag', v_moved.tag, 'split', v_part.id is not null,
                            'version', (select a.version from public.assets a where a.id = v.id));
end;
$$;
revoke all on function api.move_asset(jsonb) from public, anon;
grant execute on function api.move_asset(jsonb) to authenticated;

-- Retires an asset that was sold, given away, scrapped, lost or stolen; for part of a group,
-- those pieces are split off first and the rest stays. Its history and papers stay.
create function api.retire_asset(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.assets;
  v_target public.assets;
  v_part public.assets;
  v_how text := private.jtext(p, 'how', 20);
  v_on date := private.jdate(p, 'on');
  v_reason text := private.jtext(p, 'reason', 500);
  v_received bigint := private.jint(p, 'received_cents');
  v_quantity bigint;
begin
  perform private.assert_keys(p, array['id', 'version', 'quantity', 'how', 'on', 'reason', 'received_cents'],
                              'a retirement');
  v := private.asset_for(private.juuid(p, 'id'), 'assets.retire', true);
  perform private.asset_version(v, p);
  if v.status = 'retired' then
    raise exception 'MAKOLA_INVALID_INPUT: this asset is already retired' using errcode = 'P0001';
  end if;
  v_quantity := coalesce(private.jint(p, 'quantity'), v.quantity);
  if v_quantity < 1 or v_quantity > v.quantity then
    raise exception 'MAKOLA_INVALID_INPUT: quantity: there are only %', v.quantity using errcode = 'P0001';
  end if;
  if v_how is null or v_how not in ('sold', 'donated', 'scrapped', 'lost', 'stolen') then
    raise exception 'MAKOLA_INVALID_INPUT: how: say what happened to it' using errcode = 'P0001';
  end if;
  v_on := coalesce(v_on, private.location_today(v.location_id));
  if v_on > private.location_today(v.location_id) then
    raise exception 'MAKOLA_INVALID_INPUT: on: this day has not come yet' using errcode = 'P0001';
  end if;
  if v.bought_on is not null and v_on < v.bought_on then
    raise exception 'MAKOLA_INVALID_INPUT: on: this is before it was bought' using errcode = 'P0001';
  end if;
  if v_reason is null then
    raise exception 'MAKOLA_INVALID_INPUT: reason: say why' using errcode = 'P0001';
  end if;
  if v_received is not null and (v_received not between 0 and 99999999999) then
    raise exception 'MAKOLA_INVALID_INPUT: received_cents: not a usable amount' using errcode = 'P0001';
  end if;
  if v_how <> 'sold' or not private.asset_can(v.location_id, 'assets.costs') then
    v_received := null;
  end if;

  if v_quantity < v.quantity then
    -- The retired pieces get no service plans: nothing is due on what the business no longer has.
    v_part := private.split_asset(v, v_quantity::integer, v.location_id, v.place_id, v.division_id,
                                  v.assigned_staff_id, false);
    perform private.record_asset_move(v, v_quantity::integer, v.location_id, v.place_id, v.division_id,
                                      v.assigned_staff_id, v_part.id, null, 'Retired');
    perform private.record_asset_move(v, v_quantity::integer, v.location_id, v.place_id, v.division_id,
                                      v.assigned_staff_id, null, null, 'Retired', false, v_part.id);
    v_target := v_part;
  else
    v_target := v;
  end if;
  update public.assets
  set status = 'retired', retired_on = v_on, retired_how = v_how::public.asset_retirement,
      retired_reason = v_reason, received_cents = v_received, version = version + 1
  where id = v_target.id
  returning * into v_target;
  perform private.audit('asset.retired', 'asset', v_target.id,
                        jsonb_build_object('status', v.status),
                        jsonb_build_object('how', v_how, 'on', v_on, 'reason', v_reason, 'quantity', v_quantity,
                                           'split_from', case when v_part.id is not null then v.tag end,
                                           'costs', jsonb_strip_nulls(jsonb_build_object('received_cents', v_received))),
                        null, v.location_id);
  return jsonb_build_object('id', v_target.id, 'tag', v_target.tag, 'split', v_part.id is not null,
                            'version', v_target.version);
end;
$$;
revoke all on function api.retire_asset(jsonb) from public, anon;
grant execute on function api.retire_asset(jsonb) to authenticated;

-- Brings a retired asset back (a mistake, or it was found), as in storage.
create function api.bring_back_asset(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.assets;
  v_reason text := private.jtext(p, 'reason', 500);
begin
  perform private.assert_keys(p, array['id', 'version', 'reason'], 'bringing an asset back');
  v := private.asset_for(private.juuid(p, 'id'), 'assets.retire', true);
  perform private.asset_version(v, p);
  if v.status <> 'retired' then
    raise exception 'MAKOLA_INVALID_INPUT: this asset is not retired' using errcode = 'P0001';
  end if;
  if v_reason is null then
    raise exception 'MAKOLA_INVALID_INPUT: reason: say why it comes back' using errcode = 'P0001';
  end if;
  update public.assets
  set status = 'in_storage', retired_on = null, retired_how = null, retired_reason = null, received_cents = null,
      version = version + 1
  where id = v.id
  returning * into v;
  perform private.audit('asset.brought_back', 'asset', v.id, null,
                        jsonb_build_object('reason', v_reason, 'status', 'in_storage'), null, v.location_id);
  return jsonb_build_object('id', v.id, 'version', v.version);
end;
$$;
revoke all on function api.bring_back_asset(jsonb) from public, anon;
grant execute on function api.bring_back_asset(jsonb) to authenticated;

-- Sets the photo (already uploaded to asset-files at assets/{id}/{uuid}.webp) or, with no
-- path, takes it off. The old file stays: an entry split from this one may share it.
create function api.set_asset_photo(p_id uuid, p_path text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.assets := private.asset_for(p_id, 'assets.edit', true);
begin
  if v.status = 'retired' then
    raise exception 'MAKOLA_INVALID_INPUT: this asset is retired; bring it back first' using errcode = 'P0001';
  end if;
  if p_path is not null and (p_path !~ ('^assets/' || p_id || '/[0-9a-f-]{36}\.webp$')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'asset-files' and o.name = p_path)) then
    raise exception 'MAKOLA_INVALID_INPUT: the photo was not uploaded' using errcode = 'P0001';
  end if;
  if p_path is not distinct from v.photo_path then
    return jsonb_build_object('id', v.id, 'version', v.version);
  end if;
  update public.assets set photo_path = p_path, version = version + 1 where id = v.id returning * into v;
  perform private.audit(case when p_path is null then 'asset.photo_removed' else 'asset.photo_changed' end,
                        'asset', v.id, null, null, null, v.location_id);
  return jsonb_build_object('id', v.id, 'version', v.version);
end;
$$;
revoke all on function api.set_asset_photo(uuid, text) from public, anon;
grant execute on function api.set_asset_photo(uuid, text) to authenticated;

-- Adds a paper (already uploaded to asset-files at assets/{id}/files/{uuid}.{webp|pdf}) to an
-- asset or to one of its repairs. Receipts and invoices show what was paid: assets.costs.
create function api.add_asset_file(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.assets := private.asset_for(private.juuid(p, 'asset_id'), 'assets.edit');
  v_maintenance uuid := private.juuid(p, 'maintenance_id');
  v_kind text := private.jtext(p, 'kind', 20);
  v_title text := private.jtext(p, 'title', 120);
  v_path text := private.jtext(p, 'path', 200);
  v_bytes bigint := private.jint(p, 'bytes');
  v_id uuid;
begin
  perform private.assert_keys(p, array['asset_id', 'maintenance_id', 'kind', 'title', 'path', 'bytes'], 'a paper');
  if v_kind is null or v_kind not in ('receipt', 'invoice', 'warranty', 'manual', 'photo', 'other') then
    raise exception 'MAKOLA_INVALID_INPUT: kind: say what the paper is' using errcode = 'P0001';
  end if;
  if v_kind in ('receipt', 'invoice') and not private.asset_can(v.location_id, 'assets.costs') then
    raise exception 'MAKOLA_FORBIDDEN: receipts and invoices show what was paid: they need assets.costs'
      using errcode = 'P0001';
  end if;
  if v_title is null then
    raise exception 'MAKOLA_INVALID_INPUT: title: give the paper a name' using errcode = 'P0001';
  end if;
  if v_path is null or v_path !~ ('^assets/' || v.id || '/files/[0-9a-f-]{36}\.(webp|pdf)$')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'asset-files' and o.name = v_path) then
    raise exception 'MAKOLA_INVALID_INPUT: the file was not uploaded' using errcode = 'P0001';
  end if;
  if v_maintenance is not null and not exists (
    select 1 from public.maintenance_records r where r.id = v_maintenance and r.asset_id = v.id) then
    raise exception 'MAKOLA_INVALID_INPUT: that repair is not this asset''s' using errcode = 'P0001';
  end if;
  insert into public.asset_files (asset_id, maintenance_id, kind, title, storage_path, content_type, bytes,
                                  shows_cost, added_by)
  values (v.id, v_maintenance, v_kind::public.asset_file_kind, v_title, v_path,
          case when v_path like '%.pdf' then 'application/pdf' else 'image/webp' end,
          coalesce(v_bytes, 1)::integer, v_kind in ('receipt', 'invoice'), private.my_staff_id())
  returning id into v_id;
  perform private.audit('asset.file_added', 'asset', v.id, null,
                        jsonb_build_object('kind', v_kind, 'title', v_title), null, v.location_id);
  return jsonb_build_object('id', v_id);
end;
$$;
revoke all on function api.add_asset_file(jsonb) from public, anon;
grant execute on function api.add_asset_file(jsonb) to authenticated;

-- Takes a paper off (a wrong file), with a reason. It is kept, but no longer opens.
create function api.remove_asset_file(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file public.asset_files;
  v public.assets;
  v_reason text := private.jtext(p, 'reason', 300);
begin
  perform private.assert_keys(p, array['id', 'reason'], 'taking a paper off');
  select * into v_file from public.asset_files where id = private.juuid(p, 'id') for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: there is no such paper' using errcode = 'P0001';
  end if;
  v := private.asset_for(v_file.asset_id, 'assets.edit');
  if v_file.shows_cost and not private.asset_can(v.location_id, 'assets.costs') then
    raise exception 'MAKOLA_NOT_FOUND: there is no such paper' using errcode = 'P0001';
  end if;
  if v_file.removed_at is not null then
    return;
  end if;
  if v_reason is null then
    raise exception 'MAKOLA_INVALID_INPUT: reason: say why it comes off' using errcode = 'P0001';
  end if;
  update public.asset_files set removed_at = now(), removed_by = private.my_staff_id(), removed_reason = v_reason
  where id = v_file.id;
  perform private.audit('asset.file_removed', 'asset', v.id, jsonb_build_object('title', v_file.title),
                        jsonb_build_object('reason', v_reason), null, v.location_id);
end;
$$;
revoke all on function api.remove_asset_file(jsonb) from public, anon;
grant execute on function api.remove_asset_file(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 10. Categories, places and suppliers
-- ---------------------------------------------------------------------------
create function private.assets_editor_somewhere()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if cardinality(private.my_locations('assets.edit')) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: this needs assets.edit' using errcode = 'P0001';
  end if;
end;
$$;
revoke all on function private.assets_editor_somewhere() from public, anon, authenticated;

-- Adds or changes a category. Its useful life and what is left at the end set estimated values:
-- they need assets.costs, and are kept as they are without it.
create function api.save_asset_category(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_old public.asset_categories;
  v public.asset_categories;
  v_name text := private.jtext(p, 'name', 60);
  v_life bigint := private.jint(p, 'useful_life_months');
  v_residual bigint := coalesce(private.jint(p, 'residual_percent'), 0);
  v_active boolean := coalesce(private.jbool(p, 'is_active'), true);
begin
  perform private.assert_keys(p, array['id', 'name', 'useful_life_months', 'residual_percent', 'is_active'],
                              'a category');
  perform private.assets_editor_somewhere();
  if v_name is null then
    raise exception 'MAKOLA_INVALID_INPUT: name: give the category a name' using errcode = 'P0001';
  end if;
  if v_life is not null and v_life not between 1 and 600 then
    raise exception 'MAKOLA_INVALID_INPUT: useful_life_months: between 1 month and 50 years' using errcode = 'P0001';
  end if;
  if v_residual not between 0 and 90 then
    raise exception 'MAKOLA_INVALID_INPUT: residual_percent: between 0 and 90' using errcode = 'P0001';
  end if;
  if v_id is not null then
    select * into v_old from public.asset_categories where id = v_id for update;
    if not found then
      raise exception 'MAKOLA_NOT_FOUND: there is no such category' using errcode = 'P0001';
    end if;
  end if;
  if cardinality(private.my_locations('assets.costs')) = 0 then
    v_life := case when v_id is null then null else v_old.useful_life_months end;
    v_residual := coalesce(v_old.residual_percent, 0);
  end if;
  begin
    if v_id is null then
      insert into public.asset_categories (name, useful_life_months, residual_percent, is_active)
      values (v_name, v_life, v_residual, v_active)
      returning * into v;
    else
      update public.asset_categories
      set name = v_name, useful_life_months = v_life, residual_percent = v_residual, is_active = v_active
      where id = v_id
      returning * into v;
    end if;
  exception when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: name: there is already a category with this name' using errcode = 'P0001';
  end;
  perform private.audit('asset_category.saved', 'asset_category', v.id, to_jsonb(v_old) - 'updated_at',
                        to_jsonb(v) - 'updated_at', null, null);
  return jsonb_build_object('id', v.id, 'name', v.name);
end;
$$;
revoke all on function api.save_asset_category(jsonb) from public, anon;
grant execute on function api.save_asset_category(jsonb) to authenticated;

-- Adds or changes a place of a location. A place that still holds assets stays in use.
create function api.save_place(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_old public.places;
  v public.places;
  v_location uuid := private.juuid(p, 'location_id');
  v_name text := private.jtext(p, 'name', 60);
  v_active boolean := coalesce(private.jbool(p, 'is_active'), true);
  v_held integer;
begin
  perform private.assert_keys(p, array['id', 'location_id', 'name', 'is_active'], 'a place');
  if v_id is not null then
    select * into v_old from public.places where id = v_id for update;
    if not found then
      raise exception 'MAKOLA_NOT_FOUND: there is no such place' using errcode = 'P0001';
    end if;
    v_location := v_old.location_id;
  end if;
  if v_location is null or not private.asset_can(v_location, 'assets.edit') then
    raise exception 'MAKOLA_FORBIDDEN: places need assets.edit at this location' using errcode = 'P0001';
  end if;
  if v_name is null then
    raise exception 'MAKOLA_INVALID_INPUT: name: give the place a name' using errcode = 'P0001';
  end if;
  if not v_active and coalesce(v_old.is_active, true) then
    select count(*) into v_held from public.assets a where a.place_id = v_id and a.status <> 'retired';
    if v_held > 0 then
      raise exception 'MAKOLA_INVALID_INPUT: % still has % %; move them first', v_old.name, v_held,
        case when v_held = 1 then 'asset' else 'assets' end using errcode = 'P0001';
    end if;
    if exists (select 1 from public.asset_checks c where c.place_id = v_id and c.state = 'open') then
      raise exception 'MAKOLA_INVALID_INPUT: a room check of % is going on; finish it first', v_old.name
        using errcode = 'P0001';
    end if;
  end if;
  begin
    if v_id is null then
      insert into public.places (location_id, name, is_active) values (v_location, v_name, v_active) returning * into v;
    else
      update public.places set name = v_name, is_active = v_active where id = v_id returning * into v;
    end if;
  exception when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: name: there is already a place with this name' using errcode = 'P0001';
  end;
  perform private.audit('place.saved', 'place', v.id, to_jsonb(v_old) - 'updated_at', to_jsonb(v) - 'updated_at',
                        null, v.location_id);
  return jsonb_build_object('id', v.id, 'name', v.name);
end;
$$;
revoke all on function api.save_place(jsonb) from public, anon;
grant execute on function api.save_place(jsonb) to authenticated;

create function api.save_supplier(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v_old public.suppliers;
  v public.suppliers;
  v_name text := private.jtext(p, 'name', 120);
  v_email text := private.jtext(p, 'email', 254);
begin
  perform private.assert_keys(p, array['id', 'name', 'contact_name', 'phone', 'email', 'account_number', 'notes',
                                       'is_active'], 'a supplier');
  perform private.assets_editor_somewhere();
  if v_name is null then
    raise exception 'MAKOLA_INVALID_INPUT: name: give the supplier a name' using errcode = 'P0001';
  end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'MAKOLA_INVALID_INPUT: email: this is not an email address' using errcode = 'P0001';
  end if;
  if v_id is not null then
    select * into v_old from public.suppliers where id = v_id for update;
    if not found then
      raise exception 'MAKOLA_NOT_FOUND: there is no such supplier' using errcode = 'P0001';
    end if;
  end if;
  begin
    if v_id is null then
      insert into public.suppliers (name, contact_name, phone, email, account_number, notes, is_active)
      values (v_name, private.jtext(p, 'contact_name', 80), private.jtext(p, 'phone', 40), v_email,
              private.jtext(p, 'account_number', 60), private.jtext(p, 'notes', 2000),
              coalesce(private.jbool(p, 'is_active'), true))
      returning * into v;
    else
      update public.suppliers
      set name = v_name, contact_name = private.jtext(p, 'contact_name', 80), phone = private.jtext(p, 'phone', 40),
          email = v_email, account_number = private.jtext(p, 'account_number', 60),
          notes = private.jtext(p, 'notes', 2000), is_active = coalesce(private.jbool(p, 'is_active'), true)
      where id = v_id
      returning * into v;
    end if;
  exception when unique_violation then
    raise exception 'MAKOLA_INVALID_INPUT: name: there is already a supplier with this name' using errcode = 'P0001';
  end;
  perform private.audit('supplier.saved', 'supplier', v.id, to_jsonb(v_old) - 'updated_at', to_jsonb(v) - 'updated_at',
                        null, null);
  return jsonb_build_object('id', v.id, 'name', v.name);
end;
$$;
revoke all on function api.save_supplier(jsonb) from public, anon;
grant execute on function api.save_supplier(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 11. History
-- ---------------------------------------------------------------------------
-- One timeline of an asset, newest first: where it went (with splits), every repair and
-- service (taken-back ones too, marked), the room checks that saw or missed it, and every other
-- change from the audit log. Costs only for those with assets.costs.
create function api.asset_history(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.assets := private.asset_for(p_id, 'assets.view');
  v_costs boolean := private.asset_can(v.location_id, 'assets.costs');
begin
  return coalesce((
    select jsonb_agg(e order by (e ->> 'at') desc, e ->> 'kind')
    from (
      select jsonb_build_object(
        'kind', case when m.from_location_id is null then 'added'
                     when m.split_to is not null then 'split' else 'moved' end,
        'at', m.moved_at, 'by', private.staff_name(m.moved_by), 'quantity', m.quantity, 'note', m.note,
        'from', case when m.from_location_id is not null then
                  private.asset_where(m.from_location_id, m.from_place_id, m.from_division_id, m.from_staff_id) end,
        'to', private.asset_where(m.to_location_id, m.to_place_id, m.to_division_id, m.to_staff_id),
        'split_to', (select jsonb_build_object('id', s.id, 'tag', s.tag, 'name', s.name)
                     from public.assets s where s.id = m.split_to),
        'check_id', m.check_id) as e
      from public.asset_moves m where m.asset_id = v.id
      union all
      select jsonb_build_object(
        'kind', r.kind, 'at', r.created_at, 'by', private.staff_name(r.created_by), 'id', r.id,
        'done_on', r.done_on, 'work', r.work,
        'done_by', coalesce((select s.name from public.suppliers s where s.id = r.supplier_id), r.done_by),
        'plan', (select pl.name from public.maintenance_plans pl where pl.id = r.plan_id),
        'cost_cents', case when v_costs then r.cost_cents end,
        'removed', case when r.removed_at is not null then jsonb_build_object(
          'at', r.removed_at, 'by', private.staff_name(r.removed_by), 'reason', r.removed_reason) end)
      from public.maintenance_records r where r.asset_id = v.id
      union all
      select jsonb_build_object(
        'kind', 'check', 'at', c.finished_at, 'by', private.staff_name(c.finished_by), 'check_id', c.id,
        'place', (select pl.name from public.places pl where pl.id = c.place_id),
        'result', case when l.expected = 0 then 'elsewhere' when l.found >= l.expected then 'seen' else 'missing' end,
        'found', l.found, 'expected', l.expected, 'moved_here', l.moved_here)
      from public.asset_check_lines l
      join public.asset_checks c on c.id = l.check_id and c.state = 'finished'
      where l.asset_id = v.id
      union all
      select jsonb_build_object(
        'kind', 'change', 'at', g.occurred_at, 'action', g.action,
        'by', (select s.display_name from public.staff_members s where s.auth_user_id = g.actor_id),
        'before', case when v_costs then g.before else g.before - 'costs' end,
        'after', case when v_costs then g.after else g.after - 'costs' end)
      from public.audit_logs g
      where g.entity_type = 'asset' and g.entity_id = v.id
        and g.action not in ('asset.added', 'asset.moved', 'asset.maintenance_logged', 'asset.maintenance_taken_back')
    ) x), '[]');
end;
$$;
revoke all on function api.asset_history(uuid) from public, anon;
grant execute on function api.asset_history(uuid) to authenticated;
