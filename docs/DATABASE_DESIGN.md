# Database Design

> Status: **Phase 0 specification, version 2** (2026-12-19). This is the target schema for the first migrations (M1.3–M1.5).
>
> Version 2 applies the corrections from the architecture review of 2026-12-19 (in git history):
> - multi-location readiness through division-locations;
> - unique order references;
> - a `held` fulfillment state with release times;
> - preparation stations;
> - decimal quantities;
> - discount and tax allocation;
> - item-level refunds;
> - devices, KDS screens and print jobs;
> - set-based RLS helpers;
> - division-scoped order projections.
>
> Tables needed at the Kitchen launch are marked **[P1]**. Tables marked **[P2]**, **[P3]**, **[P5]** or **[P6]** are designed now so later phases add tables instead of reshaping existing ones; each is created only in the phase shown.
>
> Related decisions: ADR-005 to ADR-009, ADR-012, ADR-014, ADR-016, ADR-020 to ADR-039 in [DECISIONS.md](DECISIONS.md). Device, KDS and printing behaviour: [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md).

---

## 1. Conventions

| Topic | Rule |
|---|---|
| Primary keys | `id uuid primary key default gen_random_uuid()` |
| Public identifiers | `slug text` (products, categories); `order_ref` (globally unique order reference); `display_number` (short number called out at the counter). Never expose sequential ids. |
| Timestamps | `created_at timestamptz not null default now()` and `updated_at timestamptz not null default now()`. `updated_at` is maintained by the `private.touch_updated_at()` trigger. |
| Money | `bigint` cents, columns named `*_cents`, with a `currency char(3) not null default 'USD'` column wherever amounts are persisted. `CHECK (x_cents >= 0)` unless a negative value is meaningful. |
| Rates | Integer basis points, `*_bps` (825 = 8.25%). |
| Quantities | `numeric(12,3)`. A CHECK requires a whole number when the unit of measure is `each` (ADR-035). |
| Enumerations | Postgres `enum` types for closed sets that code switches on (statuses, channels). Lookup tables for sets the business edits (tax categories, roles, prep stations). |
| Text limits | `CHECK (char_length(name) between 1 and 120)` and similar, so the database rejects oversized input even if application validation is bypassed. |
| Soft delete | Catalogue rows, devices and printers are **archived or revoked** (`archived_at`, `revoked_at`), never deleted once referenced; an archived product nothing ever used can be (0162, ADR-147). Orders, payments, movements, print jobs and audit rows are never deleted. |
| Foreign keys | Always declared and indexed. `ON DELETE RESTRICT` by default. `CASCADE` only for pure child rows (for example `product_images` when a never-sold draft product is deleted). `SET NULL` never on order snapshot links. |
| Functions | `set search_path = ''`, fully qualified names. `SECURITY DEFINER` only in `api`/`private` and only when needed. `EXECUTE` revoked from `public` and granted explicitly. |
| Scope columns | Every operational row carries the narrowest scope it belongs to: `location_id`, `division_id` or `division_location_id` (ADR-024). |
| Naming | Tables are snake_case and plural. FK columns are `<entity>_id`. Booleans are `is_*` / `has_*` / `*_enabled`. |

---

## 2. Schema layout and overview

| Schema | Holds | Exposed through the Data API? |
|---|---|---|
| `public` | Domain tables (RLS on every table); security-invoker views | Yes, reads only where policies allow |
| `api` | Callable RPCs (`api.place_order`, `api.kds_board`, …) | Yes, `EXECUTE` granted per function |
| `private` | Helper functions; internal tables (idempotency keys, counters, pairing codes, transition tables, rate limits) | **No** |
| `auth`, `storage`, `realtime` | Supabase-managed | Supabase rules |

### 2.1 Entity overview

```mermaid
erDiagram
  locations ||--o{ division_locations : hosts
  divisions ||--o{ division_locations : "operates at"
  products ||--|{ product_variants : has
  products ||--o{ division_offerings : "offered as"
  divisions ||--o{ division_offerings : sells
  division_offerings ||--|{ offering_locations : "listed at outlet"
  division_offerings ||--o{ offering_prices : "priced by"
  orders }o--|| locations : "placed at"
  orders ||--|{ fulfillment_groups : "split into"
  division_locations ||--o{ fulfillment_groups : fulfils
  fulfillment_groups ||--|{ order_items : contains
  customers ||--o{ orders : places
  orders ||--o{ payments : "paid by"
  locations ||--o{ devices : "installed at"
  fulfillment_groups ||--o{ print_jobs : "printed as"
  staff_members ||--o{ staff_role_assignments : holds
  inventory_locations ||--o{ inventory_levels : stocks
```

A **division-location** (an "outlet") is one division operating at one physical location: "Makola Kitchen at West Bellfort". Settings, hours, prep stations, availability, stock, KDS screens and order fulfillment are all scoped to an outlet. Today there are two outlets, Kitchen and Store at the one location. A second location adds outlets, not tables (ADR-024).

---

## 3. Business structure [P1]

```mermaid
erDiagram
  locations ||--o{ division_locations : ""
  divisions ||--o{ division_locations : ""
  division_locations ||--o{ division_location_hours : "open during"
  division_locations ||--o{ division_location_special_hours : "exceptions"
  division_locations ||--o{ prep_stations : "has stations"
  division_locations ||--o{ inventory_locations : owns
  locations ||--o{ tax_rates : "taxed at"
  locations ||--o{ devices : ""
  locations ||--o{ printers : ""
```

### `locations`
A physical site. There is one today: 9051 West Bellfort, Houston. The exact street suffix must be confirmed (Q-08).

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| code | text unique | `houston-bellfort` |
| name | text | |
| address_line1, address_line2, city, region, postal_code, country | text | country `US` |
| timezone | text | `America/Chicago`. Validated against `pg_timezone_names`. |
| phone_e164 | text | `+17139954343` |
| order_prefix | text unique | `MK`. Prefix of `order_ref` (ADR-025). |
| require_registered_pos_terminal | boolean default true | POS orders must come from a registered terminal (ADR-031, proposed). Set to `false` if the owner defers ADR-031. |
| is_active | boolean | |

### `divisions`
A business division. It is **data, not a code enum**, so a future division needs no schema change.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| code | text unique | `kitchen`, `store`. Code paths that need a specific division look it up by code. |
| name | text | "Makola Kitchen", "Makola Store" |
| short_label | char(1) | `K`, `S`; used in fulfillment-group labels (`1042-K`) |
| is_active | boolean | **Operating**: the division may sell on any channel enabled for its outlets (ADR-033). It does **not** mean "online storefront live". |

Divisions have **no** location column. Where a division operates is defined by `division_locations`.

### `division_locations` [P1] — a division operating at a location (an "outlet")
This replaces v1's `division_settings`. Every value is typed, with **no jsonb "settings bag"**.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| division_id, location_id | uuid FK | `UNIQUE (division_id, location_id)` |
| is_active | boolean | |
| online_ordering_enabled | boolean | Customer storefront ordering. Kitchen `true` at K1. Store `false` until Phase 5 (ADR-033). |
| pos_enabled | boolean | Sold on the POS at this location. Store `true` at P1 only if the owner answers Q-14 yes. |
| allow_guest_checkout | boolean | |
| ordering_paused_until | timestamptz null | |
| last_order_cutoff_minutes | int | Minutes before closing after which online orders are refused |
| pickup_enabled, delivery_enabled | boolean | |
| delivery_fee_cents, delivery_fee_taxable, delivery_minimum_cents, free_delivery_threshold_cents | | Q-03, Q-04 |
| prep_minutes_min, prep_minutes_max | int | Customer-facing estimate; also the default lead time for releasing scheduled orders |
| auto_accept_online, auto_accept_pos | boolean | Auto-accept when a group is released |
| auto_progress | boolean not null default false | Kitchen only (`api.save_auto_progress`): the job `auto_progress` moves its orders along by themselves (0093, ADR-103) |
| require_payment_before_handover | boolean default true | Blocks `ready → completed` for **pickup** groups while the order is unpaid (§7.4, Q-22) |
| customer_cancel_window_minutes | int | |
| allowed_pos_methods | `fulfillment_method[]` | Kitchen `{pickup}`; Store `{pickup,counter_handover}`: pickup for phone orders, handover for walk-ins (ADR-033, ADR-094) |

### `division_location_hours` and `division_location_special_hours`
- `division_location_hours`: `(division_location_id, weekday 0–6, opens_at time, closes_at time)`. Several rows per day allow split shifts. A shift that crosses midnight is two rows; `closes_at = '24:00'` closes at midnight. An exclusion constraint rejects overlapping shifts (`tsrange` on a fixed date, with `btree_gist`).
- `division_location_special_hours`: `(division_location_id, date, opens_at, closes_at, is_closed, note)`, for holidays. Rows for a date replace the weekly hours for that date; a closed row cannot coexist with open rows.
- Ordering checks use `private.outlet_is_open(division_location_id, at timestamptz)`, evaluated in the location's timezone.

### `prep_stations` [P1]
`(id, division_location_id, code, name, is_default, is_active, sort_order)`, with `UNIQUE (division_location_id, code)`.

- Codes are things like `main`, `grill`, `drinks`.
- Exactly one default station per Kitchen outlet (partial unique index).
- K1 uses only the default station. Stations exist so ticket routing and per-station KDS screens need no reshaping (review F-19).

### `platform_settings`
A single-row table for platform-wide values: brand name, support email, and the color of Admin (`admin_color`, one of eight; 0127, ADR-118), changed by `api.save_admin_color(p_color)` (`platform.manage`, MFA, audited; pgTAP `61_admin_color`, 13). The platform serves **one business** (ADR-037).

---

## 4. Product catalogue

### 4.1 Responsibilities

| Concern | Table | Scope |
|---|---|---|
| What the product **is** (name, description, brand, kind) | `products` | Global |
| Sellable forms (size, pack, SKU, barcode, unit of measure) | `product_variants` | Global |
| Images | `product_images` | Global |
| Customer-facing grouping | `categories` + `category_assignments` | Division |
| Who makes it (name, logo, shown or hidden) | `brands` | Division |
| Whether and how a division sells it (status, channels, tax, inventory mode) | `division_offerings` | Division |
| Listed and available at an outlet; stock source | `offering_locations` | Outlet |
| What it costs | `offering_prices` | Division default, optional location override |
| Configurable choices (protein, spice, extras) | `modifier_groups`, `modifier_options`, `offering_modifier_groups` | Division |
| Kitchen preparation data | `kitchen_offering_settings`, `recipes` | Division (Kitchen only) |
| Stock | `inventory_levels` via `offering_locations.inventory_location_id` | Outlet |

```mermaid
erDiagram
  products ||--|{ product_variants : "has (≥1)"
  products ||--o{ product_images : shows
  products ||--o{ division_offerings : "offered as"
  divisions ||--o{ division_offerings : lists
  division_offerings ||--|{ offering_locations : "per outlet"
  division_locations ||--o{ offering_locations : ""
  division_offerings ||--o{ offering_prices : "effective-dated"
  product_variants ||--o{ offering_prices : ""
  locations ||--o{ offering_prices : "optional override"
  divisions ||--o{ categories : owns
  categories ||--o{ category_assignments : groups
  division_offerings ||--o{ category_assignments : "placed in"
  divisions ||--o{ modifier_groups : owns
  modifier_groups ||--|{ modifier_options : offers
  division_offerings ||--o{ offering_modifier_groups : uses
  modifier_groups ||--o{ offering_modifier_groups : ""
  division_offerings ||--o| kitchen_offering_settings : "kitchen prep"
  tax_categories ||--o{ division_offerings : "taxed as"
  inventory_locations ||--o{ offering_locations : "draws stock from"
```

### `products` [P1] — global identity only
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| slug | text unique | |
| name | text | 1–120 characters |
| description | text null | ≤ 2000 characters |
| kind | enum `product_kind` | `prepared_food`, `packaged_good`, `fresh_produce`, `beverage`, `household`, `other`. Used for defaults and reporting, **not** for pricing. |
| brand | text null | Shown on the Store's cards and filters (ADR-101); set in the editor and by the import's Brand column (0092). A trigger keeps it equal to its brand's name (0167) |
| brand_id | uuid FK → brands null | Set by the trigger `products_keep_brand` from `brand`, never by the app (0167, ADR-150) |
| created_by_division_id | uuid FK → divisions | Which division's staff created it (audit only, not ownership) |
| archived_at | timestamptz null | |

**There is no price, availability, stock, tax or category column here** (ADR-005). A pgTAP test asserts that no column name on `products` contains `price`, `cents`, `stock`, `available` or `tax`.

Who may edit a product's identity, given that it is shared:
- A division manager may edit a product that is offered **only** by their division.
- Editing a product offered by more than one division requires `catalogue.shared.edit`. Platform admins hold it, and optionally both divisions' managers. This stops the Kitchen renaming something the Store sells.

### `product_variants` [P1]
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| product_id | uuid FK → products | |
| name | text | `Regular` for the default variant; `Large`, `500 ml × 12` |
| sku | text null | Unique among codes in use (0090) |
| barcode | text null | GTIN/UPC; unique among codes in use (0090) |
| codes_held | boolean | False while every division has archived the product: its SKUs and barcodes are free (0090, ADR-100) |
| sold_by | enum `sold_by` | `unit` \| `weight` \| `volume` (ADR-035) |
| unit_of_measure | enum `uom` | `each`, `lb`, `kg`, `oz`, `g`, `l`, `ml`. `CHECK (sold_by <> 'unit' OR unit_of_measure = 'each')` |
| quantity_step | numeric(12,3) | `1` for each; e.g. `0.01` for weight |
| is_default | boolean | Exactly one default per product (partial unique index) |
| sort_order | int | |
| pieces | int null | Pieces in one of this size, 1 to 999; null when it is not counted (0161, ADR-146). Words only: never a price or stock |
| archived_at | timestamptz null | |

Constraints:
- A product always has at least one non-archived variant. A deferred constraint trigger checks this at commit.
- Prices of weighted or volume variants are **per unit of measure** (for example per lb).

### `product_images` [P1]
`(id, product_id, variant_id, storage_path, alt_text, width, height, sort_order, in_gallery)`.

- `in_gallery` (0091, ADR-101): an extra photo shown on the product's page beside the main one, at most 8 (`private.gallery_limit()`). Never a size's photo (`product_images_gallery_check`). Added by `api.add_product_photo` and removed by `api.remove_product_photo`, which refuses the main photo of any offering. A replaced main or size photo is taken off the product, row and file, by `api.remove_replaced_photos` (0163, ADR-148).

- `storage_path` must match `products/{product_id}/{uuid}.{webp|jpg|png}`.
- The first image by `sort_order` is primary.
- Division offerings may override it with `division_offerings.image_id` (FK to `product_images`).
- Rows are added only through `api.add_product_image` (migration 0011), after the server has stored the re-encoded file: the path must sit in the product's folder, the caller must pass `private.can_write_product_image`, and the storage object must exist. Each addition is audited (`catalogue.image_added`).
- Files in `product-images` (all six folders: `products/`, `categories/`, `brands/`, `banners/`, `adverts/`, `landing/`) are removed under one pair of storage rules, `unused_pictures_read` and `unused_pictures_delete` (0163, ADR-148): `private.can_remove_picture` asks for the right to change that picture, and that no product, category, brand, banner, advert or part of the landing page uses it.

### `division_offerings` [P1] — a division sells a product
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| division_id | uuid FK → divisions | |
| product_id | uuid FK → products | |
| status | enum `offering_status` | `draft`, `active`, `hidden`, `archived` |
| available_online | boolean | Sold on `kitchen.` / `store.` |
| available_pos | boolean | Sold on `pos.` |
| display_name | text null | Overrides the product name in this division ("Water (cold)") |
| short_description | text null | Division-specific blurb |
| image_id | uuid FK → product_images null | |
| tax_category_id | uuid FK → tax_categories | **Required** |
| fulfillment_division_id | uuid FK → divisions | Who prepares or hands over the item. Defaults to `division_id`. Exists for the rare case where one division sells and another fulfils. |
| inventory_mode | enum | `untracked`, `tracked`, `tracked_allow_negative` |
| is_featured | boolean | |
| sort_order | int | |
| archived_at | timestamptz null | |

Constraint: `UNIQUE (division_id, product_id)`, one offering per product per division.

v1's `is_available` and `inventory_location_id` moved to `offering_locations`, so availability and stock are per outlet (review F-22).

### `offering_locations` [P1] — per outlet
| Column | Type | Notes |
|---|---|---|
| offering_id | uuid FK → division_offerings | PK with `division_location_id` |
| division_location_id | uuid FK → division_locations | Must be an outlet of the offering's division (trigger) |
| is_listed | boolean | Sold at this outlet |
| inventory_location_id | uuid FK → inventory_locations null | Required when the offering is tracked. Must belong to the same outlet (trigger). |

Rows are created automatically for every active outlet of the division when an offering is created, and for every offering when an outlet is created.

### `outlet_availability` [L2] — the staff "86" switch, site-owned
Moved out of `offering_locations` in 0046 (ADR-076), so staff at the site can change it while the cloud cannot be reached.

| Column | Type | Notes |
|---|---|---|
| id | uuid | UUIDv7 |
| division_location_id | uuid FK → division_locations | |
| offering_id | uuid FK → division_offerings | |
| variant_id | uuid FK → product_variants null | Null: the whole offering. A size: only that size |
| is_available | boolean | `false`: temporarily unavailable, still listed |
| unavailable_until | timestamptz null | Optional automatic restore (for example "86 until tomorrow") |
| reason | text null | |
| owner_site_id, origin | | Site ownership (§18) |

Unique per (outlet, offering, size), nulls not distinct. No row means available. Read by `private.offering_available()` and `sellable_items`; written by `api.set_offering_availability` (whole offering) and `private.restore_availability()`.

**Availability is per division per outlet.** 86-ing the Kitchen's bottled water has no effect on the Store's offering (business rule 12), nor on the Kitchen at another location.

### `offering_prices` [P1] — effective-dated, per variant
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| offering_id | uuid FK → division_offerings | |
| variant_id | uuid FK → product_variants | Must belong to the offering's product (trigger) |
| location_id | uuid FK → locations null | **NULL = the division-wide default price.** A value = an override for that location (ADR-024). |
| price_cents | bigint ≥ 0 | Per unit of measure for weighted variants |
| compare_at_cents | bigint null | Strikethrough "was" price, display only |
| currency | char(3) | `USD` |
| effective | tstzrange not null | `[from, to)`; upper bound open-ended for the current price |
| created_by | uuid FK → staff_members | |

Constraints and rules:
- No overlapping price periods:

  ```sql
  EXCLUDE USING gist (
    offering_id WITH =,
    variant_id WITH =,
    (coalesce(location_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
    effective WITH &&)
  ```

  This uses `btree_gist`. For one (offering, variant, location-or-default), price periods can never overlap.
- Prices are **never updated in place**. `api.set_offering_price(offering, variant, cents, location default null, effective_from default now())` closes the current range and inserts a new row. This gives a complete price history plus support for scheduled price changes.
- **Resolution** (`private.current_price(offering, variant, location, at)`): use the location override valid at `at` if one exists, otherwise the division default. No other fallback exists. If neither exists, the item is not sellable there.
- An offering can be `active` only if every non-archived variant has a resolvable price at every outlet where it is listed. This is checked by `api.save_offering` and by a commit-time trigger on status change.

The **current sellable item** is exposed as the view `public.sellable_items` (security invoker, so RLS applies). It has one row per (outlet × active offering × non-archived variant) where the offering is listed at the outlet and a current price resolves. Columns:
- `division_location_id, location_id, division_id, division_code, offering_id, product_id, variant_id`;
- `name, variant_name, sold_by, unit_of_measure, quantity_step`;
- `price_cents, compare_at_cents, is_available, available_online, available_pos`;
- `tax_category_id, image_path, category_ids`.

Storefronts and the POS read this view, never the raw tables.

### 4.2 Implementation notes (M1.4, 2026-12-20)

Migration `0004_catalogue.sql`. Decisions made while building it:

- **Writes.**
  - `api.save_offering(payload)` creates or updates an offering. On creation it takes either `product_id` (an existing product, FR-M-03) or `product` (a new product with its variants, FR-M-01), so the form in FR-M-01 is one transaction. Products are never created without an offering, so no orphan products appear.
  - `api.set_offerings_status({ids, status})` (0133, ADR-127) is the Products bulk bar: it runs `api.save_offering` with that status for each id (at most 200) in one transaction, all or none, and a refusal names the product in the error's detail.
  - `api.delete_products({ids})` (0162, ADR-147; `catalogue.archive`) deletes the products of those offerings (at most 200) that are archived in every division and that no order, stock movement, purchase order, promotion or advert names (`private.product_kept_because`). It answers `{deleted: [{id, name, photos}], kept: [{id, name, why}]}`. Prices, listings, sizes, photos and sold-out switches go with the product; the no-delete trigger on `offering_prices` lets through only the offering it names. Refused (`MAKOLA_IN_USE`) once any shop server has synced. The app removes the files afterwards (`private.can_delete_product_image`, now part of the rule in 0163).
  - On update, only keys present in the payload change. Prices in the payload name their variant by `variant_id` or `variant_name`. Variant names are unique per product among live variants.
  - Status is applied last, so an offering can be created `active` together with its prices.
  - `api.save_product(payload)` edits identity and variants only.
  - `api.save_product_and_offering(p_product, p_offering, p_other_prices)` (0089, 0090, ADR-099, ADR-100) runs both in one transaction, so a size added to an active product is saved with its price. `p_other_prices` (`[{id, prices}]`) prices the size for the other division that sells it; nothing else of that offering changes. Admin uses it whenever a product's name, description or sizes change.
  - Payload values are type-checked (`private.jtext`, `jbool`, `jint`, `jnum`, `juuid`, `jarray`); a bad value raises `MAKOLA_INVALID_INPUT`.
- **Division-wide writes** (offering fields, categories, a division default price) need the permission at **every** active outlet of the division (`private.has_division_permission`). Per-outlet writes need it at that outlet: availability, and a location price override. A manager assigned to one location therefore changes only that location's overrides and availability.
- **Shared products.** A product offered by one division needs `catalogue.edit` there. A product offered by several needs `catalogue.shared.edit` for **every** division offering it, so a Kitchen manager holding it only for the Kitchen still cannot rename what the Store sells. Archiving a product needs `catalogue.archive` for every such division.
- **Prices.** `private.set_price` closes the period that the new start falls in and ends the new row at the next scheduled start. Prices cannot be backdated. A trigger allows an update only to a price row's end; every other column is protected, and deletes are rejected. `private.current_price` resolves the location override first, then the division default.
  - Ending a location override (returning to the division price) has no API yet. It arrives with the price editor (M2.2).
- **Active needs prices.** `private.assert_offering_sellable` runs inside `api.save_offering` and as deferred constraint triggers on offerings, listings, prices and variants. It raises `MAKOLA_PRICE_MISSING`. Variants: deferred triggers require at least one live variant and exactly one live default.
- **Listings.** A new offering is listed at every active outlet of its division. A new outlet gets an unlisted row for every existing offering: a new site sells only what someone lists there.
- **Visibility.** RLS policies use security-definer set functions evaluated once per statement:
  - `private.public_offerings()`: active, online, listed at an online outlet;
  - `private.my_pos_offerings()`: active, POS, listed at a POS-enabled outlet where the caller holds `pos.order.create`;
  - `private.my_divisions(permission)`.

  They are needed because offering and listing policies that queried each other would recurse. The public and cashiers see only current prices; catalogue staff see the history. Any `catalogue.edit` holder can read product identity, to offer an existing product.
- **`sellable_items`** treats an 86'd item whose `unavailable_until` has passed as available. `private.restore_availability()` (pg_cron, every 5 minutes) then clears the switch.
- **Taxes.** Tax categories are inserted by the migration. `tax_rates` has `is_confirmed` and `note`. The seed marks 8.25% on prepared food confirmed (owner, 2026-12-22); the Store's categories stay unconfirmed (Q-04). The admin changes and confirms rates in Admin (0060, §10).


`offering_discounts(offering_id, variant_id null, location_id null, kind percent|amount|fixed_price, value, effective tstzrange)`. Order-level promotions and coupons are in §10.

### `categories` and `category_assignments` [P1]
- `categories(id, division_id, slug, name, icon, image_path, sort_order, is_visible, archived_at)` with `UNIQUE (division_id, slug)`. Categories are division-owned: the Kitchen's "Soups" and the Store's "Pantry" are separate trees. Single level in v1, with an optional `parent_id` reserved for the Store.
- `category_assignments(category_id, offering_id, sort_order)`, primary key `(category_id, offering_id)`. A trigger requires the category and the offering to share a division.

- `image_path` (0091, ADR-101): the category's photo, `categories/{division_id}/{uuid}.webp` (`categories_image_path_check`), readable by visitors, set only through `api.set_category_image(category, path)`. It needs `catalogue.edit` on the division and a stored file in that division's folder; it returns the previous path for the app to delete, and audits `catalogue.category_photo_set`.

### `brands` [P1]
- `brands(id, division_id, slug, name, image_path, is_visible)` (0167, ADR-150): the makers of a division's products, only used by the Store. A name is unique in its division, whatever the capitals; the slug is made once and never changes.
- `products.brand` stays the text everyone reads. When it is written, `products_keep_brand` finds the brand or makes it, writes its name as the list has it, and sets `brand_id`. So the editor, the import and SQL all fill the list.
- `image_path`: the logo, `brands/{division_id}/{uuid}.webp`, set only through `api.set_brand_image`. Visitors read the shown brands of online divisions; staff with `catalogue.view` read all of theirs.

The POS shows a combined category list grouped by division.

### Modifiers [P1]
- `modifier_groups(id, division_id, name, selection 'single'|'multiple', min_select, max_select, archived_at)`, with `CHECK (0 ≤ min ≤ max)`.
- `modifier_options(id, group_id, name, kitchen_name null, price_delta_cents (may be negative), is_default, is_available, sort_order, archived_at)`.
- `offering_modifier_groups(offering_id, group_id, sort_order, min_override, max_override)`. A trigger requires the group and the offering to share a division.

Modifier prices are division-specific because groups belong to a division.

If a per-offering option price override is ever needed, add `offering_modifier_option_prices` at that point. It is not built in v1: the reference app's per-product option prices added a lot of complexity for little use.

---

## 5. Kitchen operations

### `kitchen_offering_settings` [P1] (1:1 with a Kitchen offering)
| Column | Notes |
|---|---|
| offering_id | PK, FK → division_offerings |
| requires_preparation | boolean default true. `false` for items handed out as they are (canned drinks); such groups can skip `preparing`. |
| prep_minutes | int null |
| prep_station_code | text default `main`. Resolved to the outlet's `prep_stations` row at order time; falls back to the default station. |
| kitchen_name | text null. Short ticket and KDS name ("JOLLOF L"). |
| is_batch_item | boolean |
| allergens | text[] |

A trigger requires the offering's division code to be `kitchen`. None of this pollutes `products`.

### Recipes [P3+]
- `recipes(id, offering_id, variant_id null, yield_quantity, notes)`.
- `recipe_ingredients(recipe_id, ingredient_variant_id FK → product_variants, quantity numeric, unit)`.

Ingredients are products with kind `fresh_produce`/`packaged_good` offered internally. A future `internal` channel flag keeps them off the menu. When recipes exist, placing an order can write ingredient deduction movements (ADR-022).

### Kitchen Display System
The KDS has no order tables of its own.
- It reads fulfillment groups through `api.kds_board` (§13).
- It changes them only through the shared transition function (§7.4).
- Its screen configuration lives in `kds_screens` (§11).

See ADR-028 and [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md §7](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#7-kitchen-and-store-displays-adr-028-adr-095).

---

## 6. Customers, staff, access and devices

```mermaid
erDiagram
  auth_users ||--o| profiles : "1:1"
  auth_users ||--o| customers : "may own"
  auth_users ||--o| staff_members : "may be"
  customers ||--o{ customer_addresses : saves
  staff_members ||--o{ staff_role_assignments : holds
  roles ||--o{ staff_role_assignments : ""
  divisions ||--o{ staff_role_assignments : "division scope (null = all)"
  locations ||--o{ staff_role_assignments : "location scope (null = all)"
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : ""
  locations ||--o{ devices : "installed at"
  division_locations ||--o{ devices : "KDS outlet"
```

### `profiles` [P1]
`id uuid PK = auth.users.id, display_name, avatar_path, created_at`. Created by a trigger on `auth.users` insert.

### `customers` [P1] — platform-wide
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| auth_user_id | uuid unique null FK → auth.users `ON DELETE SET NULL` | Null for guest and POS-created customers. SET NULL is allowed here because this is not an order snapshot; it supports account deletion after anonymisation. |
| full_name | text | |
| email, email_normalized | text null | Normalized is lower-cased and trimmed; unique where not null **and** auth_user_id is not null |
| phone_e164 | text null | Indexed (POS lookup) |
| marketing_opt_in | boolean default false | |
| merged_into_id | uuid FK → customers null | Guest history claimed by an account |
| blocked_at, blocked_reason | | Restriction (Phase 3) |
| created_via | enum | `online_signup`, `guest_checkout`, `pos`, `integration` |

Guest checkout creates or reuses a guest `customers` row matched on normalized email **only through the order core**. Matching never reveals to the caller whether a row existed.

A customer account (`account_type` customer or absent) signs in once for every customer site, through the shared customer session (ADR-040). A trigger rejects linking `customers.auth_user_id` to a staff account.

Implemented in `0006_customers.sql` (2026-12-20): signing up as a customer creates the `customers` row (`created_via = online_signup`) in the same trigger that creates the profile. Staff auth users never get one. `email_normalized` is a generated column.

### `customer_addresses` [P1]
`(id, customer_id, label, line1, line2, city, region, postal_code, country, delivery_instructions, is_default, archived_at)`.

### `staff_members` [P1]
`(id, auth_user_id unique FK ON DELETE RESTRICT, username unique citext, display_name, first_name null, last_name null, contact_email null, status 'invited'|'active'|'suspended'|'deactivated', must_change_password boolean, created_at)`.

- **Staff accounts are separate auth users** (ADR-040). Each is created only by the server (admin API) with:
  - a synthetic, non-deliverable login address `{staff_member_id}@staff-login.makolamarketplace.com`;
  - `app_metadata.account_type = 'staff'`.

  Staff sign in with **username + password**. `contact_email` is for notifications only and is never an auth identifier.
- `private.staff_details` (0071, ADR-086), one row per employee: phone, job title, start date, employment type, staff number (unique), emergency contact, date of birth, address, notes. No API role can read it; `api.staff_member` returns the first five as `details` and the rest as `personal`, for the admin only.
- Trigger: `staff_members.auth_user_id` must reference an auth user whose `account_type` is `staff`. A matching trigger on `customers` forbids linking a staff account.
- Staff auth users are deactivated, never deleted, because orders, events and audit rows reference them.

### Access control [P1]
- `permissions(key text PK, module, description, scope 'outlet'|'location'|'platform', is_sensitive boolean, requires_mfa boolean, cross_division boolean)`. The catalogue in [SECURITY_AND_PERMISSIONS.md §3](SECURITY_AND_PERMISSIONS.md#3-permission-catalogue) is inserted by migration `0003`, not by the seed, because production needs it too.
  - `cross_division` marks permissions that reveal other divisions' data or platform settings (`orders.view.all`, `platform.manage`). They count **only from assignments without a division scope**, whatever role carries them. So `pos_supervisor@kitchen` does not see whole transactions, while `pos_supervisor` assigned to a location does (implemented 2026-12-20).
- `roles(id, key unique, name, description, scope 'platform'|'division'|'any', is_system boolean)`. `any` exists for `pos_supervisor`, which SECURITY §4 allows at either scope.
- `role_permissions(role_id, permission_key)`, primary key on both.
- `staff_role_assignments(id, staff_member_id, role_id, division_id null, location_id null, granted_by, created_at, revoked_at)`:
  - `division_id` NULL means all divisions. A trigger enforces the role's scope because the check spans tables: `platform` roles take no division, `division` roles need one, `any` roles may do either. Violations raise `MAKOLA_INVALID_SCOPE`.
  - Only revocation changes a row (`revoked_at`, `revoked_by`); `protect_columns` rejects any other edit, so a change of role is a new row.
  - `location_id` NULL means all locations. Today every assignment uses NULL; a second location makes the column meaningful (ADR-024).
  - Unique on active `(staff_member_id, role_id, division_id, location_id)` (NULLS NOT DISTINCT).
  - An assignment covers a set of **outlets**: every division-location matching both scopes. Permission checks are evaluated against outlets (§14).

A customer is never in `staff_role_assignments`. "Customer" is not a role row: it is the absence of staff access plus a `customers.auth_user_id` link.

### Unified staff identity and workspaces [P1, M1.8] (ADR-047)
Built in migration `0010_staff_identity` (M1.8, 2026-12-20; devices and printing move to 0011 and 0012) and tested by `supabase/tests/database/06_staff_identity.test.sql` (88 pgTAP tests). The specification is [SECURITY_AND_PERMISSIONS.md §12](SECURITY_AND_PERMISSIONS.md#12-unified-staff-identity-and-workspaces-adr-047).

| Object | Columns and rules |
|---|---|
| `permissions` (changed) | New column `approvable boolean` (true for `orders.cancel.after_accept`, `pos.order.override_cutoff`, `pos.order.void_unpaid`, `payments.refund`); new key `admin.access` (module `admin`, outlet scope), granted to `platform_admin`, `location_manager`, `division_manager`, `division_staff` and `viewer` |
| `staff_permission_grants` | `(id, staff_member_id, permission_key, division_id null, location_id null, granted_by, reason (required), expires_at null, created_at, revoked_at, revoked_by)`. Revocation only (as assignments; identifying columns protected by trigger); included by `my_grants()` while unrevoked and unexpired, under the same `cross_division` rule as role assignments. The API to create grants arrives with staff management (M3.3); M1.8 has the table, the RLS read policy and the tests |
| `workspaces` | `(key PK, app 'admin'|'pos', path, label, description, instance_scope 'none'|'location'|'outlet', division_code null 'kitchen'|'store', required_all text[], required_any text[], availability 'live'|'planned', sort_order)`. A trigger checks that every key names a permission. `division_code` is a check, not a foreign key, because divisions are seed data. Seeded inside the migration between `-- workspace-registry:begin` and `end`; mirrors `WORKSPACES` in `@makola/config` (a Vitest test parses the latest block). Readable by any staff session |
| `staff_members` (changed) | `default_workspace_key null FK → workspaces`, `default_division_id null`, `default_location_id null` (set only through `api.set_default_workspace`, Q-36) |
| `private.staff_session_families` | `(id, staff_member_id, started_at, mfa_verified_at null, ended_at null, end_reason 'sign_out'|'suspended'|'deactivated'|'revoked', origin 'cloud'|'site')`. Suspending or deactivating a member ends its families (trigger) |
| `private.staff_sessions` | `(session_id PK → auth.sessions on delete cascade, family_id, app, created_at)`. A staff session without a row here grants nothing |
| `private.workspace_handoffs` | `(id, secret_hash bytea unique (SHA-256), family_id, source_session_id, workspace_key, division_id null, location_id null, target_app, created_at, expires_at (60 s), used_at null)`. The secret itself is never stored. Rows older than a day are purged nightly (cron `purge_workspace_handoffs`) |
| `private.login_attempts` | `(id, username citext, ip_hash, kind 'sign_in'|'approval', succeeded, created_at)`. Throttling (`private.login_throttled`, 0059, ADR-081): an address the person has signed in from in the last 30 days gets its own 5 failures in 15 minutes since its own last success; every other address shares 5 failures per username in 15 minutes; 20 failures per IP hash (SECURITY §8, §12.6). Index `(username, ip_hash, created_at) where succeeded` finds a known address. Kept 30 days (cron `purge_login_attempts`) |
| `approvals` | `(id, action_key → permissions, target_type, target_id, division_location_id, requested_by_session, requester_staff_id, approver_staff_id, method 'password'|'password_totp'|'pin', reason null, created_at, expires_at, used_at null)`; approver ≠ requester. M1.8 accepts `password` only: an approver whose permission requires MFA gets `MAKOLA_MFA_REQUIRED` until TOTP approvals (M2.8) |
| `private.staff_pins` | `(staff_member_id PK, pin_hash, failed_attempts, locked_at)`. Phase 6 (Q-35) |

Functions:
- for staff sessions (`authenticated`): `api.my_staff_session()`, `api.my_workspaces()`, `api.create_workspace_handoff(key, division, location)` (30 per 10 minutes), `api.record_session_mfa()`, `api.end_my_session_family()`, `api.set_default_workspace(staff_member, key, division, location)` (needs `staff.manage` over the employee and the chosen instance; audited), `api.create_approval(…)`;
- for the server only (`service_role`; the browser cannot call them): `api.staff_sign_in_begin(username, ip_hash)` and `api.staff_sign_in_finish(attempt, succeeded)` (throttled lookup of the synthetic login address), `api.staff_session_start(session, app)` (new family; audited `staff.signed_in`), `api.redeem_workspace_handoff(secret, target_app)` (single use; raises `MAKOLA_HANDOFF_INVALID`), `api.staff_session_join(session, family, app)`;
- private helpers: `jwt_session_id()`, `my_session_family()`, `staff_mfa_ok()`, `staff_member_grants(member)`, `staff_workspace_instances(member, mfa_ok)`, `my_live_staff_member()`, `end_session_family(family, reason)`, `login_throttled(username, ip_hash)`, `consume_approval(…)` (raises `MAKOLA_APPROVAL_INVALID`).

`private.staff_session_is_fresh()` now means "this session belongs to a live family younger than 12 hours", so the cap counts from the first sign-in across handoffs. `private.staff_mfa_ok()` accepts a JWT at `aal2` or a family MFA verification, and replaces the raw `aal` check in `my_grants()`. `my_grants()` keeps its signature and also returns unexpired individual grants.

### `devices` [P2] — every non-human client (ADR-027)
This table replaces v1's `pos_devices`.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| kind | enum `device_kind` | `local_bridge`, `kds_display`, `pos_terminal`, `site_server`, `stock_tablet` (ADR-156), `customer_display` (future) |
| location_id | uuid FK → locations | Required. A device belongs to exactly one location. |
| division_location_id | uuid FK null | Required for `kds_display` (the outlet it shows); null for bridges and POS terminals |
| name | text | "Kitchen pass screen", "Counter 1", "Back-office PC" |
| status | enum | `pending_pairing`, `active`, `revoked` |
| capabilities | `device_capability[]` | For example `kds.view`, `kds.transition`, `kds.complete`, `kds.reprint`, `print.receive`, `pos.station`. Defaults come from the kind and are narrowed by staff. |
| token_hash | bytea null | SHA-256 of the current 256-bit device token. The token itself is never stored. |
| token_hash_previous, previous_valid_until | bytea null, timestamptz null | Accepted during a rotation grace period ([hardware doc §5](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md#5-devices-adr-027-adr-056)) |
| token_rotated_at | timestamptz | |
| signal_topic | text unique | A random 128-bit, base32 string for data-free realtime wake-up signals. Rotated with the token and on revocation (ADR-038). |
| paired_at, paired_by | | |
| revoked_at, revoked_by, revoke_reason | | |
| last_seen_at, app_version, platform_info jsonb, last_ip_hash | | Health monitoring. `platform_info` is validated by CHECK: allowed keys only. |
| created_by, created_at | | |

- Pairing codes live in `private.device_pairing_codes(device_id, code_hash, expires_at, attempts, used_at)`. A code is 8 characters from a 31-character unambiguous alphabet, single use, valid for 10 minutes, with at most 5 attempts.
- Devices are **not** Supabase Auth users and never receive a Supabase session or any secret key. They call only `api.device_*`, `api.kds_*` and `api.bridge_*` functions, which authenticate the token (ADR-027).

---

## 7. Order lifecycle

### 7.1 The explicit model: parent order → fulfillment groups → items

```mermaid
erDiagram
  orders ||--|{ fulfillment_groups : "one per outlet involved"
  fulfillment_groups ||--|{ order_items : "only that division's items"
  order_items ||--o{ order_item_modifiers : "chosen options (snapshot)"
  prep_stations ||--o{ order_items : "station snapshot"
  orders ||--o{ order_events : history
  fulfillment_groups ||--o{ order_events : history
  orders ||--o{ payments : ""
  payments ||--o{ payment_allocations : "split by group (P6)"
  fulfillment_groups ||--o{ payment_allocations : ""
  orders ||--o{ print_jobs : "receipts"
  fulfillment_groups ||--o{ print_jobs : "tickets"
  orders }o--o| orders : "related_order (add-on)"
  customers ||--o{ orders : places
  staff_members ||--o{ orders : "assisted by"
  devices ||--o{ orders : "taken on (POS terminal)"
```

**Invariants.** Every one of these is enforced by constraints, triggers or the order core, and tested in pgTAP.

1. **An `order` is one customer transaction.** It has one customer, one payment status, one set of totals and one receipt. It has no fulfillment status of its own; `orders.status` is derived from its groups (§7.5).
2. **A `fulfillment_group` is the only unit a division works on.** There is exactly one per (order, outlet), enforced by `UNIQUE (order_id, division_location_id)`. KDS screens, division dashboards, prep tickets and division reports see groups, never whole orders.
3. **Every `order_item` belongs to exactly one group**, and its `division_id` equals the group's (trigger). A Store item can therefore never appear on a Kitchen screen or ticket.
4. **Fulfillment, payment and printing have independent statuses and histories:** `fulfillment_groups.status` (per group), `orders.payment_status` (per order) and `print_jobs.status` (per job). None is derived from another. Print status is derived from print jobs and is never stored on groups or orders.
5. **Every channel produces the same structure.** Channels (online, POS, phone, integrations) are attributes of the order. The Kitchen queue is "all Kitchen groups at this outlet in a queue state", whatever their channel. There are no channel-specific queues or tables.
6. **Only `api.place_order` creates orders, groups and items.** The KDS, printers, the Local Bridge and realtime listeners can only read, transition or acknowledge. They have no code path that inserts an order or a group, so they cannot create duplicates.
7. **Items and modifiers are immutable snapshots** (§7.3). Corrections are new records: cancellations, refunds, add-on orders (ADR-034).

### 7.2 Tables

#### `orders` [P1] — one customer transaction
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| order_ref | text unique | **Globally unique** reference: `{location.order_prefix}-{yyMMdd}-{daily_number}`, e.g. `MK-261219-1042`. Used for lookup, receipts, emails and support (ADR-025). |
| location_id | uuid FK → locations | Where the order is fulfilled |
| business_date | date | In the location's timezone |
| daily_number | int | From `private.order_counters`. `UNIQUE (location_id, business_date, daily_number)` |
| display_number | text | Short number called out and shown on the KDS, e.g. `1042`. **Not unique** across days or locations. |
| public_token_hash | bytea | SHA-256 of a 256-bit token. Lets guests view their order through `api.get_order_by_token`. |
| customer_id | uuid FK → customers null | Null only for an anonymous POS walk-in |
| channel | enum `order_channel` | `online`, `pos`, `phone`, `integration` |
| origin_app | enum | `landing`, `kitchen`, `store`, `pos`, `integration`. Where it was submitted. Online orders come from the main site's checkout (`landing`, ADR-085); `kitchen` and `store` are on older ones. |
| external_source, external_reference | text null | Integrations only. `UNIQUE (external_source, external_reference)` makes partner webhooks idempotent. |
| assisted_by_staff_id | uuid FK → staff_members null | **Required** when channel ∈ {pos, phone}; must be null for `online` (CHECK) |
| pos_device_id | uuid FK → devices null | The POS terminal (`kind = 'pos_terminal'`) that submitted the order. Required for pos/phone when `locations.require_registered_pos_terminal` (ADR-031). Used for receipt routing and audit. |
| related_order_id | uuid FK → orders null | Add-on order linked to an earlier order (ADR-034) |
| status | enum `order_status` | Derived (§7.5) |
| payment_status | enum `payment_status` | `unpaid`, `pending`, `partially_paid`, `paid`, `partially_refunded`, `refunded`, `voided` |
| contact_name, contact_email, contact_phone_e164 | text | Snapshot at order time |
| subtotal_cents, discount_cents, tax_cents, fee_cents, tip_cents, total_cents | bigint | `CHECK (total = subtotal − discount + tax + fee + tip)`. Each equals the sum over its groups (commit-time trigger). |
| currency | char(3) | |
| customer_note | text null | ≤ 500 characters |
| placed_at | timestamptz | |
| cancelled_at, cancelled_by, cancel_reason | | Set when every group is cancelled |

#### `fulfillment_groups` [P1] — one per (order, outlet)
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| order_id | uuid FK → orders | |
| division_location_id | uuid FK → division_locations | `UNIQUE (order_id, division_location_id)` |
| division_id | uuid | Denormalized from the outlet for indexing (trigger keeps it consistent) |
| label | text | `{display_number}-{short_label}`, e.g. `1042-K` |
| method | enum `fulfillment_method` | `pickup`, `delivery`, `counter_handover` (handed over at the counter at the time of sale) |
| status | enum `fulfillment_status` | §7.4 |
| hold_reason | enum null | `awaiting_payment`, `scheduled`. Set only while `status = 'held'` (CHECK). (ADR-026) |
| scheduled_for | timestamptz null | Customer's requested time; ASAP when null |
| release_at | timestamptz | When the group enters the queue: `scheduled_for − lead time` for scheduled orders, otherwise `placed_at` |
| delivery_address | jsonb null | Snapshot `{line1, line2, city, region, postal_code, instructions}`, validated by CHECK on required keys |
| subtotal_cents, discount_cents, tax_cents, fee_cents, tip_cents, total_cents | bigint | The group's **allocated** amounts (§7.6). Sums equal the order's. |
| prep_estimate_minutes | int null | |
| released_at, accepted_at, started_at, ready_at, completed_at, cancelled_at | timestamptz | |
| cancel_reason | text null | |
| announce_at | timestamptz null | Ready early by the automatic status: the customer sees Preparing, and the ready email waits, until this time (0093, ADR-103). Cleared by a change of status |
| unknown_at | timestamptz null | Not marked collected an hour after pickup where orders move by themselves: a manager settles it (`api.resolve_unknown_order`). While set, a change of status needs `orders.cancel.after_accept` (0095). Cleared by a change of status |
| version | int not null default 1 | Incremented on every change. Used for optimistic concurrency and KDS change detection (review F-23). |

#### `order_items` [P1] — immutable snapshot
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| fulfillment_group_id | uuid FK | |
| line_number | int | `UNIQUE (fulfillment_group_id, line_number)` |
| division_id | uuid | Snapshot; equals the group's division (trigger) |
| product_id, variant_id, offering_id | uuid | Kept for reporting. FKs are `ON DELETE RESTRICT`; catalogue rows an order names are archived, never deleted. |
| offering_price_id | uuid FK → offering_prices | The exact price row used |
| product_name, variant_name, kitchen_name | text | Snapshot (display and ticket names at order time) |
| variant_pieces | int null | Snapshot of `product_variants.pieces`, set by the trigger `order_items_pieces`, never by the client (0161, ADR-146) |
| sold_by, unit_of_measure | enum | Snapshot (ADR-035) |
| quantity | numeric(12,3) | > 0. A whole number from 1 to 99 when `each`. For weighted lines this is the weight. |
| unit_price_cents | bigint | Variant price per unit of measure at order time |
| modifiers_unit_cents | bigint | Sum of option deltas per unit |
| line_subtotal_cents | bigint | `round((unit + modifiers) × quantity)`, half-up |
| line_discount_cents | bigint | Item-level offer (sale or automatic promotion) |
| order_discount_alloc_cents | bigint | This line's share of order-level discounts (§7.6) |
| taxable_cents | bigint | `CHECK = line_subtotal − line_discount − order_discount_alloc` |
| tax_category_code, tax_rate_bps | | Snapshot |
| tax_cents | bigint | Allocated share of the group's tax (§7.6) |
| line_total_cents | bigint | `CHECK = taxable + tax` |
| requires_preparation | boolean | Snapshot |
| prep_station_id | uuid FK → prep_stations null | Resolved at placement (§7.7 step 9) |
| notes | text null | ≤ 240 characters, special instructions |
| pricing_details | jsonb | Snapshot of offers applied (`{promotion_id, name, kind, value}`) |

#### `order_item_modifiers` [P1] — immutable snapshot
`(id, order_item_id, modifier_group_id, modifier_option_id, group_name, option_name, kitchen_name, price_delta_cents)`.

#### `order_events` [P1] — append-only history
`(id, order_id, fulfillment_group_id null, event_type, from_status, to_status, actor_kind 'customer'|'staff'|'device'|'system'|'integration', actor_id, device_id null, note, created_at)`.

This covers:
- status changes, holds and releases;
- payment updates and cancellations;
- cutoff overrides;
- undo (recall) actions;
- print failures that need attention.

### 7.3 Immutability enforcement
- **Fully immutable tables:** `order_items`, `order_item_modifiers`, `order_events`, `payment_events`, `inventory_movements`, `print_job_events` and `audit_logs`. A `BEFORE UPDATE OR DELETE` trigger raises an error for every role, including `service_role`. Corrections are new rows.
- **Partly mutable tables:** `orders`, `fulfillment_groups`, `payments`, `notification_outbox` and (later) `print_jobs`. One generic trigger function, `private.enforce_mutable_columns()`, compares `OLD` and `NEW` with a **per-table allowlist of mutable columns** stored in `private.mutable_columns`: statuses, timestamps, version, cancellation fields and lease fields. Any other change is rejected. The reference app hard-coded every protected column in the trigger body; with an allowlist, **new columns are protected by default**.
- No role has direct `INSERT`/`UPDATE` grants on these tables. Changes go only through `api.*` functions.

### 7.4 Fulfillment group state machine (per outlet)

```mermaid
stateDiagram-v2
  [*] --> held: awaiting payment / scheduled
  [*] --> pending: released at placement
  [*] --> completed: counter_handover (POS)
  held --> pending: payment confirmed / release_at reached
  held --> cancelled: payment failed or expired / cancelled
  pending --> accepted: accept (staff, KDS, auto-accept)
  pending --> cancelled: staff or customer cancels
  accepted --> preparing: start
  accepted --> ready: no preparation needed
  preparing --> ready: bump
  ready --> preparing: undo (within 5 minutes)
  ready --> out_for_delivery: method = delivery
  out_for_delivery --> completed: delivered
  ready --> completed: handed over / picked up
  accepted --> cancelled: manager
  preparing --> cancelled: manager
  ready --> cancelled: manager
  completed --> [*]
  cancelled --> [*]
```

Rules are enforced by `private.transition_fulfillment(group_id, to_status, expected_version, actor)`. Staff reach it through `api.transition_fulfillment`; KDS devices through `api.kds_transition`.

- **Transition table.** Allowed transitions live in `private.fulfillment_transitions(from, to, method, required_permission, required_device_capability, max_age_seconds)`.
- **Locking and concurrency.** The function locks the group row (`FOR UPDATE`) and requires `expected_version` to match. If it does not match, it returns `MAKOLA_STALE` with the current status and version. Two people tapping at once cannot double-advance, and a stale undo cannot reverse a newer change.
- **Authorization.** It checks the permission for the group's outlet (staff), or the device capability and outlet (KDS device).
- **Side effects.**
  - Writes `order_events`.
  - Bumps `version`.
  - Refreshes the order status.
  - Emits realtime signals (ADR-038).
  - Creates print jobs for routes whose trigger matches (`on_accept`, `on_ready`; ADR-030).
- **Holds (ADR-026).**
  - `held/scheduled` groups are released at `release_at` by a `pg_cron` job running every minute (`private.release_due_groups()`).
  - `held/awaiting_payment` groups are released when the payment succeeds (webhook) and cancelled when the payment fails or the hold expires (Phase 3).
  - Release applies auto-accept and fires `on_release` print routes.
- **Undo.** `ready → preparing` is allowed within 5 minutes of `ready_at` (`max_age_seconds = 300`), for an accidental bump. The "ready for pickup" email is queued with a 60-second delay and withdrawn if the group is undone in that time.
- **Customer cancellation.** `pending → cancelled` (or `held → cancelled`) by a **customer** is allowed only within the outlet's cancellation window and only if nothing is paid. Otherwise it needs `orders.cancel` and a reason.
- **Cancellation after acceptance** requires `orders.cancel.after_accept` (manager, MFA) and a reason category. Every cancellation writes compensating inventory movements for tracked items. Cancelling a group never cancels other groups of the order.
- **`counter_handover` groups** (POS sales handed over at the time of sale) are created directly as **`completed`**, whether or not payment has been recorded yet. Payment is tracked separately. Unpaid POS orders appear in the POS "Unpaid" list until payment is recorded or the order is voided by a supervisor. This replaces v1's contradictory rule (review F-03). Since ADR-096 the till takes a walk-in's Store items through `api.sell_at_counter`, paid in the same transaction.
- **Payment gate on handover.** `ready → completed` for a **pickup** group is refused while the order is `unpaid`/`pending` **if** the outlet's `require_payment_before_handover` is true (default true, Q-22). The message tells staff to record the payment first. This is a configurable operational gate; the statuses themselves stay independent.

### 7.5 Order status (derived)

`orders.status` is recomputed by `private.refresh_order_status(order_id)` inside every transition:

| Group states | Order status |
|---|---|
| All `cancelled` | `cancelled` |
| All `completed` or `cancelled` (at least one completed) | `completed` |
| Any `ready`/`out_for_delivery`, none earlier | `ready` |
| Any `accepted`/`preparing` | `in_progress` |
| All remaining groups `pending` | `placed` |
| All remaining groups `held` | `scheduled` if every hold is `scheduled`, otherwise `awaiting_payment` |

"Remaining" means groups that are not `cancelled`. A mix of `held` and `pending` groups counts as `placed`.

The customer tracking page and the POS show the order status plus one line per group ("Kitchen: preparing · Store: handed over").

### 7.6 Allocation rules (ADR-032)
Every amount exists per line and per group, and sums exactly to the order totals. This makes per-division revenue, tax reports and partial refunds correct for mixed orders.

1. **Item offers** (sale price or automatic promotion) are applied per line. A line gets the **better** of the two, never both.
2. **Order-level discounts** (coupons, manual POS discounts in Phase 6) are allocated to eligible lines in proportion to `line_subtotal − line_discount`, using the **largest-remainder** method, so the line allocations sum exactly to the discount.
3. **Tax** is computed per (fulfillment group, tax category) on the sum of `taxable_cents`, at the location's effective rate for that category, rounded half-up. It is then allocated back to the group's lines by largest remainder. Line tax always sums to group tax. Rounding is to be confirmed by the accountant (Q-04).
4. **Fees** (delivery) belong to the group that incurs them. **Tips** belong to the group they reward: delivery tips go to the delivering group. POS tips come in Phase 6.
5. **Payments.** The payments of a counter sale together cover the whole order (split tender, 0101, ADR-109), so division revenue for a paid order is exactly its group totals. Reports share each payment across the groups pro rata by group total. `payment_allocations` is needed only if staff ever split a payment between divisions themselves.
6. **Refunds** reference items (`refund_items`), so refunding the Store item of a mixed order reduces only Store revenue, and restocks only Store inventory when `restock` is set.

### 7.7 Order creation (`api.place_order`)

Input (validated in TypeScript with `@makola/domain` zod schemas, and again in SQL). The browser never sends prices, division ids it could not have seen, or locations.

```json
{
  "channel": "online|pos|phone",
  "origin_app": "landing|kitchen|store|pos",
  "customer": { "id": "uuid?", "name": "…", "email": "…?", "phone": "…?" },
  "groups": [
    { "division_id": "uuid", "method": "pickup|delivery|counter_handover",
      "scheduled_for": "iso?", "delivery_address_id": "uuid?" }
  ],
  "lines": [
    { "division_id": "uuid", "offering_id": "uuid", "variant_id": "uuid", "quantity": "2",
      "modifier_option_ids": ["uuid"], "notes": "no onions" }
  ],
  "coupon_code": "…?", "tip_bps": 0,
  "related_order_id": "uuid?",
  "confirm_after_cutoff": false,
  "expected_total_cents": 2399,
  "idempotency_key": "uuid"
}
```

For POS calls, the server action adds the terminal's device token as a request header taken from the terminal's httpOnly cookie. The browser cannot choose it (ADR-031).

Steps, in one transaction:

1. **Actor, channel and location.**
   - Read `auth.uid()` and the JWT claims. Resolve the actor: an anonymous guest, a customer, a staff member with active assignments, or an integration (service function only).
   - `online` is open to anyone. Guests are allowed only if `allow_guest_checkout` is set on every outlet in the order. The location is the app's outlet (the only Kitchen outlet today; a customer-selected location later).
   - `pos`/`phone` are staff only:
     - the caller holds `pos.order.create` for **every** outlet in the order;
     - when the location requires it, the request carries a valid active `pos_terminal` device token;
     - the terminal's location becomes the order's location.
2. **Idempotency.** Take `pg_advisory_xact_lock(hash(actor_key, idempotency_key))`. If `private.order_requests` already holds the key:
   - same payload hash → return the existing order;
   - different hash → raise `MAKOLA_IDEMPOTENCY_CONFLICT`.

   Integrations use the `external_source`/`external_reference` unique key instead.
3. **Outlets.**
   - Each line's division must appear in `groups`, and each group needs at least one line.
   - For each division, find the outlet at the order's location. The outlet must be active, the division must be active, and the channel must be enabled at the outlet (`online_ordering_enabled` or `pos_enabled`).
   - For `online`, the outlet must be open (hours, pause, cutoff). A future scheduled time must fall within opening hours.
   - The POS may override the cutoff only with `pos.order.override_cutoff` and `confirm_after_cutoff`; the override is recorded in `order_events`. A counter handover that is not the Kitchen's has no cutoff (0174, ADR-158).
   - The method must be enabled for the outlet (pickup or delivery) or listed in `allowed_pos_methods`.
4. **Lines.** Lock and read the `sellable_items` rows. Check that:
   - the offering is active, listed and available at the outlet, and allowed on this channel;
   - the variant belongs to the offering;
   - a current price exists;
   - the quantity respects `sold_by` and `quantity_step`. Weighted lines are POS-only until scales are integrated (Phase 5);
   - modifier options belong to groups attached to the offering, meet min/max, and are available.
5. **Pricing.** `private.price_cart()` computes, in order:
   - line prices;
   - item offers;
   - order discounts, allocated to lines;
   - tax per (group, tax category), allocated to lines;
   - fees per delivery group;
   - tip (§7.6).

   `api.quote_cart` uses the same function.
6. **Expected total.** If supplied and different from the computed total, raise `MAKOLA_PRICE_CHANGED` with the new total in `detail`.
7. **Inventory.** For tracked offerings, lock `inventory_levels` rows in a consistent order (sorted by id, to avoid deadlocks), check quantities, and insert `sale` movements from the outlet's inventory location.
8. **Customer.** Resolve or create the customer: account-linked, matched guest, or POS-created with `customers.create` permission.
9. **Insert.**
   - Allocate `daily_number` from `private.order_counters` (row lock per location and business date), then build `order_ref`, `display_number` and group labels.
   - Write the order, groups, items, item modifiers, the first `order_events` and the `order_requests` key.
   - Resolve each Kitchen item's `prep_station_id` from the outlet's station whose code matches `kitchen_offering_settings.prep_station_code`, falling back to the outlet's default station.
10. **Hold or release** each group (ADR-026):
    - an online card payment not yet confirmed (Phase 3) → `held/awaiting_payment`;
    - a scheduled time later than now + the outlet's lead time → `held/scheduled`, with `release_at`;
    - POS `counter_handover` → `completed`;
    - otherwise → `pending`, or `accepted` when the outlet auto-accepts this channel.
11. **Payment.** Create the initial payment record per §8 (for example a `pay_at_pickup` pending record, or a Stripe intent placeholder for online card payment).
12. **Side effects, inside the same transaction** (transactional outbox: committed or rolled back with the order):
    - `notification_outbox` rows (confirmation email, staff alert);
    - `print_jobs` for routes whose trigger has fired (`on_submit`, `on_release`, `on_accept` with auto-accept), each with its dedupe key (ADR-030). Until printing ships, `private.route_print_jobs` is a no-op stub;
    - data-free realtime signals for each affected outlet and the location (ADR-038).
13. Return `{order_id, order_ref, display_number, public_token (guests only), total_cents, payment_status, groups[{id, label, status, method}]}`.

Errors are raised with `SQLSTATE 'P0001'` and a stable `MAKOLA_*` code in `HINT`. The TypeScript layer maps codes to user-facing copy. **SQL never contains user-facing copy.**

### 7.8 Changing an order after placement (ADR-034)
- **No amendments in v1.** Items, prices and quantities of a placed order never change.
- **Removing items:** cancel the affected group (whole group) before acceptance, or a manager cancels after acceptance. Item-level removal of a paid order is a refund with `refund_items`.
- **Adding items:** place an **add-on order** with `related_order_id` pointing at the original. The KDS shows the add-on as its own ticket with "Add-on to 1042". It reaches the Kitchen as a new group, so nothing already in preparation is disturbed.
- **Changing fulfillment details** (pickup time, contact phone) is an audited update to allowlisted mutable columns by staff with `orders.fulfill`, only before `ready`.

### 7.9 Implementation notes (M1.5, 2026-12-20)
- **Payloads are allowlisted.** `place_order` and `quote_cart` reject unknown keys at every level (order, customer, group, line) with `MAKOLA_INVALID_INPUT`. A client-supplied price or total is therefore refused, not silently ignored. `coupon_code` is refused until coupons exist.
- **Location.** An online order may omit `location_id` only when exactly one location's online outlets cover every division in it; otherwise it must name one. POS and phone orders send `location_id` until terminals supply it (M2.6). While a location has `require_registered_pos_terminal` (the seed default), every staff-placed order there gets `MAKOLA_DEVICE_UNAUTHORIZED`.
- **Audiences.** A staff JWT cannot place an `online` order (`MAKOLA_FORBIDDEN`). Weighed lines are POS-only.
- **Open, cutoff and schedule.** "Accepting orders" means open now and still open `last_order_cutoff_minutes` later. A scheduled time must be within 14 days and inside opening hours. Online, it must also be on the 15-minute grid, no sooner than now + `prep_minutes_max` − 15 minutes (0158, ADR-142) and no later than now + 3 days (0160, ADR-145): the times `api.pickup_times` offers to the checkout. Till orders are not held to that. A group is held as `scheduled` when that time is later than now plus `prep_minutes_max`, with `release_at = scheduled_for − prep_minutes_max`.
- **Pricing.** There are no item offers or coupons yet, so `line_discount_cents` is 0. `compare_at_cents` is kept in `pricing_details`. A taxable delivery fee is refused until Q-04 is answered. `tip_bps` (0–5000) is allowed only with a delivery group and applies to that group's discounted subtotal.
- **Idempotency.** The actor key is `staff:{id}`, `customer:{id}`, `user:{uid}` or `guest`. Anonymous guests share one namespace, so a replay needs both the random key and the identical payload (SHA-256 of the canonical `jsonb` text).
- **Guest tokens.** HMAC-SHA256 under `private.secrets.order_token_key` of `order_id:idempotency_key`, as 64 hex characters. Only its SHA-256 is stored. It is returned to guests only, and a replay returns it again. `api.get_order_by_token` returns no contact details.
- **Customers.** A guest is matched by normalized email to an earlier *guest* record only, never to an account; otherwise a `guest_checkout` customer is created. At the POS, `customer.id` needs `customers.view` at the location, and a new contact needs `customers.create`. A blocked customer gets `MAKOLA_FORBIDDEN`.
- **Derived status.** Two mixes the §7.5 table does not list are `in_progress`: completed with pending groups, and ready with pending groups.
- **Payments.** An online order gets a pending `pay_at_pickup` row; a POS order starts `unpaid`. `api.record_counter_payment` takes the full outstanding amount only. It needs `orders.fulfill` at every outlet of the order, or `pos.payment.record` at every outlet, and the second also needs a registered terminal where the location requires one. It closes the `pay_at_pickup` placeholder. A zero-total order is `paid`.
- **Transitions.** The rules live in `private.fulfillment_transitions`. Staff must hold `orders.view` at the outlet even to learn that a group exists. Every cancellation needs a reason: `held`/`pending` need `orders.cancel`, and later states need `orders.cancel.after_accept` (MFA). Customer self-cancellation is built in `0012_customer_orders` (`api.cancel_my_order`, `api.cancel_order_by_token`: every open group pending or held, inside the outlet's `customer_cancel_window_minutes`, nothing authorized or paid; stock returns, the pay-at-pickup payment is cancelled, the event is a `customer` event). Not built yet: releasing `awaiting_payment` holds on payment (Phase 3).
- **Realtime topics** (private): `outlet:{division_location_id}` (holders of `orders.view`), `location:{location_id}` (`orders.view.all`) and `order:{order_id}` (anyone who can read the order under RLS). The payload is `{kind, group_id or order_id, v}`; Realtime adds its own `id`.
- **Jobs:** `release_due_groups` every minute; `purge_order_requests` daily at 03:17 UTC (keys older than 7 days).
- **New error codes:** `ITEM_UNAVAILABLE` and `OUTLET_CLOSED`.
- **Fix in 0009:** `enforce_mutable_columns()` became `SECURITY DEFINER`, so every role (including `service_role`) gets `MAKOLA_IMMUTABLE` rather than a permission error on the private allowlist.

---

## 8. Payments

```mermaid
erDiagram
  orders ||--o{ payments : ""
  payments ||--o{ payment_allocations : "per group (P6)"
  payments ||--o{ payment_events : "provider webhooks"
  payments ||--o{ refunds : ""
  refunds ||--o{ refund_items : "by item"
```

### `payments` [P1 table; online card P3]
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| order_id | uuid FK | |
| method | enum `payment_method` | `pay_at_pickup`, `cash`, `card_present`, `card_online`, `other`; `check`, `direct_pay`, `ebt_snap` since 0100 (ADR-109) |
| status | enum | `pending`, `authorized`, `succeeded`, `failed`, `cancelled`, `refunded`, `partially_refunded` |
| amount_cents, currency | | |
| provider | text null | `stripe` |
| provider_reference | text null | PaymentIntent id; unique per provider |
| collected_by_staff_id | uuid null | Cash or card-present |
| collected_on_device_id | uuid FK → devices null | POS terminal where it was recorded (receipt routing) |
| received_cents, change_cents | bigint null | Cash |
| reference | text null | 0101: a check's number, or (since 0102) a direct payment's reference number (1–40); refused for other methods |
| sent_with, receipt_number | text null | 0102: a direct payment's app (1–20) and receipt number (1–40) |
| payer_phone_e164 | text null | 0102: the phone of who wrote a check. Read only through `api.pos_order(s)` and `api.order_payments`; not in the audit log |
| card_brand, card_last4, wallet | text null | Never a full card number. Card data never touches Makola servers. `wallet`: `apple_pay`, `google_pay`, `link` (0044) |
| livemode, expires_at, provider_state, provider_state_at, failure_message | | Online card only (0044, ADR-074): the PaymentIntent's mode, the time to pay, Stripe's last state and the time of the event it came from, and the decline message |
| created_at, succeeded_at | | |

- Partial unique index: at most one `pending` online payment per order.
- `orders.payment_status` is recomputed from `payments` and `refunds` by `private.refresh_payment_status(order_id)` (`refunded` / `partially_refunded` from succeeded refunds since 0044). A paid online order is released by `private.release_paid_order` (0044), which also fires the `on_payment` print routes.
- **Payment codes (0103, ADR-111).** `location_pay_codes` `(location_id, app, image bytea, updated_at, updated_by_staff_id)`, key `(location_id, app)`; `app` is `Zelle`, `Cash App` or `Venmo`, the image a PNG up to 200 kB. No grants and no policies: `api.pay_codes(p_location_id)` gives them as base64 to staff with `pos.access` there or `platform.manage`; `api.save_pay_code(p_location_id, p_app, p_image)` saves or, without a picture, removes one: `platform.manage` with two-step sign-in, audited as `location.pay_code_saved` / `_removed` with a fingerprint.
- **Tenders (0101, ADR-109).** `api.sell_at_counter(p_order, p_tenders)` and `api.record_counter_tenders(p_order_id, p_tenders)` take 0–10 tenders `{method, amount_cents, received_cents?, reference?, sent_with?, receipt_number?, payer_phone?}`, whose amounts must be exactly what is owed; only cash has `received_cents`, and at most one tender gives change. `api.record_counter_payment` is one tender (Admin).
- **EBT SNAP (0101).** `division_locations.ebt_snap_enabled` (Store, off), `division_offerings.snap_eligible`, and `order_items.snap_cents`: what SNAP paid of a line, taken off its taxable amount, highest tax first. `snap_cents` in the order payload (till only) makes `api.place_order` record the payment itself. `api.save_ebt_snap` and `api.mark_snap_groceries` (audited) set it up; `api.quote_cart` returns `snap_eligible_cents`.
- **Cash at the POS and online card are different methods with different evidence.** They are never merged into one "paid" flag.

### `payment_allocations` [P6]
`(payment_id, fulfillment_group_id, amount_cents)`. The sum per payment equals the payment amount (commit-time trigger). Not built: split tender (0101) does not need it (§7.6 rule 5).

### `payment_events` [P3]
`(id, provider, provider_event_id, event_type, livemode, occurred_at, payment_id null, order_id null, outcome 'applied'|'ignored'|'rejected'|'refund_required', detail, received_at)`, with `UNIQUE (provider, provider_event_id)`, which makes webhooks idempotent. Immutable. Built in 0044 (ADR-074); events the server reads from Stripe itself are recorded as `sync:<intent>:<status>`.

### `refunds` and `refund_items` [P3 online / P6 POS]
- `refunds(id, payment_id, order_id, kind late_payment|staff|provider, status requested|sent|succeeded|failed|canceled, amount_cents, currency, reason, provider_reference unique, idempotency_key unique, requested_by_staff_id, failure_message, created_at, sent_at, settled_at)` (0044, ADR-074). A deferred constraint trigger keeps the sum of succeeded refunds ≤ the payment amount; a new refund takes only what the refunds not cancelled leave (`private.refund_committed`; a refund Stripe refused keeps its amount until it is given back another way, 0154, ADR-138). Staff refunds go through `api.request_refund`. Retry state is in `private.refund_attempts`, outside the replicated row (ADR-044).
- Since 0078 (ADR-090) a refund can belong to one part (`fulfillment_group_id`) or to an item taken out (`order_item_removal_id`, unique), and kind `order_change` (0077) is a refund that follows a change: `private.refund_excess` refunds a card payment whatever it holds beyond what the order now costs (since 0154, ADR-138, a staff refund counts against it only for what it gave beyond what its own part still costs). `api.request_refund(order, reason, group default null)` refunds one part with that outlet's `payments.refund`.
- `kds_item_picks(id, order_item_id unique, fulfillment_group_id, device_id, picked_at)` (0083, ADR-095, site-owned): a line ticked as picked on the Store's packing display through `api.kds_pick`; untick deletes it. Progress only: no order, item or total changes. The board (`private.kds_board`) changes with the ticks, with the order's other part and with the order's payment status (0085); `api.kds_start` accepts and starts a part in one step.
- `order_item_removals(id, order_id, fulfillment_group_id, order_item_id, quantity, subtotal_cents, discount_cents, tax_cents, total_cents, reason, staff_id, created_at)` (0078, ADR-090, site-owned, append-only): a missing item taken out before handover through `api.remove_order_item`, at the line's own amounts pro rata by quantity (cumulative rounding, so the steps add up to the line). The line never changes. It writes no stock movement (the items were not there), and a part cancelled afterwards gives back what each line sold less what was taken out (`private.return_sold_stock`, 0157, ADR-141). What an order costs now is `private.order_owed_cents` (the parts' totals less what was taken out; nothing for a cancelled part unless `fulfillment_groups.charge_kept`, set when it was not collected); what is still to pay is `private.order_due_cents`. `orders.payment_status` compares payments with what is owed. Reports read `private.groups_net` and `private.items_net`.
- `payment_disputes(id, payment_id, order_id, provider_reference unique, amount_cents, currency, reason, status, opened_at, status_at)` (0044): chargebacks, from `charge.dispute.*` events.
- `refund_items(refund_id, order_item_id, quantity numeric(12,3), amount_cents, restock boolean)`:
  - an item's refunded quantity never exceeds its sold quantity;
  - `restock` writes a `return` movement to the item's outlet inventory;
  - fee-only or goodwill refunds have no items.

---

## 9. Inventory

```mermaid
erDiagram
  division_locations ||--o{ inventory_locations : owns
  inventory_locations ||--o{ inventory_levels : ""
  product_variants ||--o{ inventory_levels : ""
  inventory_locations ||--o{ inventory_movements : ""
  product_variants ||--o{ inventory_movements : ""
  order_items ||--o{ inventory_movements : "sale of"
  refund_items ||--o{ inventory_movements : "return of"
  suppliers ||--o{ inventory_movements : "received from"
```

- `inventory_locations` [P1]: `(id, division_location_id, location_id (denormalized), name, code, is_active)`. Examples: "Kitchen walk-in", "Store shelf".
- `inventory_levels` [P1]: `(inventory_location_id, variant_id) PK, on_hand numeric(12,3), reserved numeric(12,3), updated_at`. Written **only** by `private.apply_movement`.
- `inventory_movements` [P1]: `(id, inventory_location_id, variant_id, quantity numeric(12,3) signed, reason 'receipt'|'sale'|'return'|'adjustment'|'transfer_in'|'transfer_out'|'waste'|'count', order_item_id null, refund_item_id null, supplier_id null, unit_cost_cents null, note, actor_kind, actor_id, created_at)`. Append-only.
- `suppliers`: built in 0097 for assets (§19), cloud-owned: `(id, name, contact_name, phone, email, account_number, notes, is_active)`. Since 0106 (ADR-110) `inventory_movements.supplier_id` references it, on receipts only. Read through `api.suppliers()` and `api.supplier(id)`, which count and list what the caller's own outlets received (`inventory.view`); `api.save_supplier` needs `assets.edit` or `inventory.receive`; so does `api.delete_supplier` (0131, ADR-126), which deletes one only while no delivery, purchase order, stock change, asset, maintenance plan or service record names it (`MAKOLA_IN_USE` otherwise) and audits `supplier.deleted`. Its no-delete trigger (`private.reject_supplier_delete`) lets through only the row that function names in the transaction-local `makola.delete_supplier`. `api.stock_activity` filters by it. `api.suppliers()` adds what is owed for those with `inventory.pay`. `private.apply_movement` has a nine-argument form with the supplier; the older one calls it. Purchase orders come later.
- **Deliveries (0111–0113, 0115, ADR-112):** site-owned, each table with `owner_site_id` and `origin`. No role is granted any of them; reads and writes go through `api.*`.
  - `stock_deliveries (id made by the browser, division_location_id, supplier_id, invoice_number, total_cents, note, received_by/at, cancelled_at/by/reason)`: the number is unique per outlet and supplier unless taken back.
  - `stock_delivery_lines (movement_id, delivery_id, position, unit_cost_cents)`: one per tracked item; its quantity is the movement's. `unit_cost_cents` is a cost learned later, and wins over the movement's (`private.receipt_cost`).
  - `stock_delivery_extras (id, delivery_id, position, name, quantity, unit_cost_cents)`: things that are not tracked, by name. No stock moves.
  - `stock_delivery_files (delivery_id, position, storage_path, content_type)`: the invoice's pages, in the private bucket `stock-invoices`.
  - `stock_delivery_payments (id, delivery_id, amount_cents, method, paid_on, reference, recorded_by, removed …, batch_id, waiting_pickup, picked_up_at/by/name)`: records only; one removed stays with its reason. The status (Not paid, Part paid, Paid, Taken back) is worked out, never stored. Since 0147 (ADR-134), the parts of one payment for several invoices share `batch_id` (a check is `coalesce(batch_id, id)`), and a check payment waits for pickup (`waiting_pickup`, set by a trigger) until `api.check_picked_up` records who took it.
  - `api.receive_delivery`, `api.check_delivery`, `api.pay_delivery`, `api.remove_delivery_payment`, `api.cancel_delivery`, `api.deliveries`, `api.delivery(id)`; since 0147 `api.pay_run` (owed by supplier, deliveries with no invoice, checks waiting), `api.pay_suppliers` (one payment spread oldest first; since 0156, ADR-140, it fills in a missing total only, audited, and judges "listed twice" on the ids as read), `api.check_picked_up` and `api.add_delivery_invoice`.
- **Purchase orders (0126, ADR-115):** site-owned like deliveries; no role is granted the tables.
  - `purchase_orders (id from the form, number 'PO-0001' from private.purchase_order_seq, division_location_id, supplier_id, expected_on, note, version, created_by/at, ordered_by/at, closed_at, cancelled_at, cancelled_reason)`: never deleted; its outlet and number never change.
  - `purchase_order_lines (order_id, position, variant_id | name, quantity, unit_cost_cents)`: an item once per order; written anew with each save.
  - `stock_deliveries.purchase_order_id`: the order a delivery answers, set when it is received. `private.order_received(id)` adds up what its standing deliveries brought, by variant or by name (capitals aside); `private.order_status(order)` works out draft, ordered, part, received, closed or cancelled. Neither is stored.
  - `api.save_purchase_order(p)` (new, changed, or `order: true` to order it; names the `version` it read), `api.end_purchase_order(p {id, to closed|open|cancelled, reason})`, `api.purchase_orders(p {show, division, q, page})`, `api.purchase_order(id)`, and `api.expected_orders(outlet)` for Receive items: what is left of each item, no costs. `api.receive_delivery` takes `order_id`; `api.delivery` returns the order and, for those who pay, `ordered_cost_cents` per line.
- **Transfers (0128, ADR-119):** site-owned; no role is granted the tables.
  - `stock_transfers (id from the form, from_outlet_id, to_outlet_id, note, created_by/at, undone_by/at)`: never deleted; only the undo columns change.
  - `stock_transfer_lines (out_movement_id, in_movement_id, transfer_id, position)`: append-only. A line is its movements; `in_movement_id` is null when the other outlet does not count the item.
  - `api.transfer_stock(p)`, `api.undo_transfer(p)`, `api.stock_transfers(p {from, q, page})`, `api.stock_transfer(id)`. Costs are the last price paid before the transfer, worked out on reading. `api.stock_activity` takes the kind `transfer`.

- **Counts from the stock tablet (0172, ADR-156):** site-owned; no role is granted the tables.
  - `stock_counts (division_location_id, state open|waiting|applied|discarded|given_up, started/finished/decided _by and _at)`: one open count at an outlet at a time.
  - `stock_count_lines (count_id, variant_id, counted, counted_by/at, on_hand, difference, movement_id)`: one for each item. `on_hand` is what the system had when it was counted, so sales made before the count is applied are allowed for.
  - `locations.stock_counts_need_approval` (default true), set by `api.save_stock_count_approval` (the admin).
  - Managers: `api.stock_counts()`, `api.stock_count(id)`, `api.decide_stock_count(p {id, how: approve|discard})`.
  - The tablet: `api.tablet_state()`, `api.tablet_unlock(p)`, `api.tablet_lock()`, `api.tablet_call(call, p)`. PINs are in `private.staff_pins` (cloud-owned, bcrypt), wrong tries in `private.staff_pin_tries`, who is at a tablet in `private.tablet_sessions`; `api.set_tablet_pin` is granted to `service_role` only.

Implemented in `0005_inventory.sql` (2026-12-20):
- `inventory_locations.is_default` marks one stock location per outlet. Making an offering tracked fills in each outlet's default. A deferred check requires a tracked offering to have a stock location at every outlet where it is listed. A stock location must belong to the listing's outlet.
- `private.check_quantity(variant, quantity)` rejects quantities that are not positive multiples of the variant's `quantity_step` (ADR-035). Both `apply_movement` and, from M1.5, the order core use it.
- Movement signs are checked: sales, waste and transfers out are negative; receipts, returns and transfers in are positive. The actor is derived from the request, as in `private.audit()`.
- `order_item_id` gets its foreign key in the orders migration.

Rules:
- Stock is tracked by (inventory location, variant). Every inventory location belongs to one outlet, meaning one division at one location. The Kitchen's water and the Store's water are separate stock even when they are the same variant (business rule 11).
- Selling a `tracked` offering with insufficient stock raises `MAKOLA_OUT_OF_STOCK` with the line id. `tracked_allow_negative` records the sale and flags it for review.
- Cancelling a group writes compensating `return` movements. Transfers between outlets are paired `transfer_out`/`transfer_in` movements.

---

## 10. Taxes, discounts and promotions

- `tax_categories` [P1]: `(id, code unique, name, description)`. Seeded: `prepared_food`, `grocery_exempt`, `general_merchandise`, `non_taxable`.
- `tax_rates` [P1]: `(id, location_id, tax_category_id, rate_bps, effective tstzrange, is_confirmed, note)`, with an exclusion constraint against overlapping periods. The seed (`01_business.sql`) loads 8.25% on prepared food, **confirmed by the owner on 2026-12-22**, and placeholder rates for the Store's categories, unconfirmed until the Store opens (Q-04).
  - **Sales tax in Admin (0060, ADR-081):** `api.tax_rates_admin()` returns every tax category of the location with the rate in effect now, since when, `is_confirmed` and the note; a category with no current rate is listed with a null rate, because orders for its items are refused. `api.set_tax_rate(category, rate_bps, confirmed, note)` checks 0 to 10,000 bps and a note of at most 300 characters. A new rate closes the current row at `now()` and inserts a row from `now()`: history is kept, and orders keep the rate stored on their lines. A change of only the confirmed mark or the note updates the row in place. Both need platform-wide `platform.manage` (the admin, with MFA) and audit `tax.rate_changed` / `tax.rate_confirmed`.
  - **Tax categories in Admin (0087, ADR-098):** `tax_categories.archived_at` (a deleted category is archived; a partial unique index keeps live names distinct, case ignored). `api.create_tax_category(name, description, rate_bps, confirmed, note)` makes a code from the name and sets the first rate through `api.set_tax_rate`; `api.rename_tax_category(id, name, description)` keeps the code; `api.delete_tax_category(id, move_to)` moves every offering in the category to `move_to` (another live category with a current rate), then archives it, and refuses the last live category. `api.tax_rates_admin()` lists live categories only, with `products` (offerings not archived). The trigger `division_offerings_live_tax_category` refuses an archived category on any offering. Same guard as rates; audits `tax.category_created`, `tax.category_renamed`, `tax.category_deleted`.
  - **Store import (0087, 0088, ADR-098):** `api.import_products({division_id, status, dry_run, products})`, Store only, at most 200 products a call (the app sends 100). Each product goes through `api.save_offering` (tracked, available online and at the till) and each counted pack through `api.count_stock` at the Store's single outlet; a missing category is added with `api.save_category`. A product the Store sells by name or barcode is skipped; a barcode another product still uses is a row's problem, while archived products' codes are free (0090); a row's error is caught and listed; a missing permission or authenticator code stops the whole call. A dry run, or any row with a problem, rolls everything back in a subtransaction and still returns the results. Audits `catalogue.imported`.
- Delivery fees are taxed according to the outlet's `delivery_fee_taxable` (accountant to confirm).
- Promotions (as built in M3.5, ADR-079; the earlier `promotions` / `coupons` design was replaced):
  - `offers(id, division_id, label, kind percent|amount, value, applies_to all|categories|dishes, starts_at, ends_at, is_active, archived_at)` and `offer_targets(offer_id, category_id | offering_id)`;
  - `promo_codes(id, division_id, code citext unique, kind, value, min_order_cents, max_uses, uses_per_customer, starts_at, ends_at, is_active, archived_at)`;
  - `promo_banners(id, division_id, title, body, image_path, link_kind none|dish|category, link ids, button_label, sort_order, dates, is_active)`;
  - `reward_programs(is_active, points_per_dollar, reward_points, reward_value_cents)`: one row for the whole business (ADR-135, 0151; it was one per division);
  - `order_savings(order_id unique, kind code|reward, promo_code_id, code, points, amount_cents)` and `reward_ledger(customer_id, division_id, kind earn|redeem|return|reverse|adjust|expire, points, order/group/refund ids, reason, staff_id)`, both append-only. Since 0151 a balance is the customer's across divisions; `reward_ledger.division_id` says where points were earned and is null for a reward spent, an adjustment or a reset; `order_savings.division_id` is null for a reward, which comes off the whole order.
- Discount and tax allocation follow §7.6 (ADR-032). A line gets the better of its sale price or its best offer, never both. An order takes one code or one reward. A code never combines with offers: it replaces them on its division's lines when it saves more, otherwise it is not used. A reward applies after the offers. Either is allocated to the eligible lines.

---

## 11. Devices, KDS screens and printing [P2–P3]

Behaviour, failure handling and security are specified in [LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md](LOCAL_HARDWARE_AND_KDS_ARCHITECTURE.md). This section defines the tables. The `devices` table is in §6.

```mermaid
erDiagram
  locations ||--o{ printers : ""
  devices ||--o{ printers : "bridge drives"
  locations ||--o{ print_routes : ""
  printers ||--o{ print_routes : "target / fallback"
  divisions ||--o{ print_routes : "match division"
  prep_stations ||--o{ print_routes : "match station"
  devices ||--o{ print_routes : "match POS terminal"
  printers ||--o{ print_jobs : ""
  print_routes ||--o{ print_jobs : "created by"
  orders ||--o{ print_jobs : ""
  fulfillment_groups ||--o{ print_jobs : ""
  print_jobs ||--o{ print_job_events : ""
  print_jobs ||--o{ print_jobs : "reprint of"
  division_locations ||--o{ kds_screens : ""
  devices ||--o| kds_screens : "displays"
```

### `kds_screens` [P2]
| Column | Notes |
|---|---|
| id, division_location_id, name | "Pass", "Grill" |
| device_id | FK → devices (`kds_display`) null. A screen can exist before a display is paired to it. |
| station_ids | uuid[]. Empty means all stations. When set, only items for those stations are listed, with a note of how many other items the group has. |
| show_held_scheduled | boolean. Show upcoming scheduled groups in an "Upcoming" lane. |
| show_channels | `order_channel[]` null. A channel filter; null shows all. |
| allow_complete | boolean. Whether this screen may hand orders over (`ready → completed`), subject to the payment gate. |
| ready_visible_minutes | int default 10. How long `ready` groups stay visible. Completed and cancelled groups stay in the recall list for 30 minutes. |
| sound_on_new, late_warn_percent, late_alert_percent | Alert settings (defaults 80% and 100% of the prep estimate) |
| layout | enum `lanes` \| `tiles` |

### `printers` [P3]
| Column | Notes |
|---|---|
| id, location_id, name | "Kitchen pass", "Counter receipt" |
| bridge_device_id | FK → devices (`local_bridge`) at the same location (trigger). Null for cloud-direct printers. |
| delivery | `bridge` (v1) \| `cloudprnt` \| `epson_sdp` (future cloud-direct adapters, ADR-030) |
| connection_type | `network_raw` (TCP 9100) \| `windows_spooler` (USB or any installed Windows printer, RAW) \| `serial` (future) |
| connection_config | jsonb with a CHECK per type: `{host, port}` or `{printer_name}`. Validated server-side: private-network addresses only for `network_raw`. |
| driver | `escpos` (v1) \| `star_line` (future) |
| paper_width_mm, chars_per_line, code_page | 80 or 58 mm; for example 48 or 32 characters |
| capabilities | `cut`, `drawer_kick`, `qr`, `logo`, `status_query` |
| status, status_detail, status_at | `unknown` \| `online` \| `offline` \| `paper_out` \| `paper_low` \| `cover_open` \| `error`, reported by the bridge |
| is_active, archived_at | |

### `print_routes` [P3] — routing rules
| Column | Notes |
|---|---|
| id, location_id, name, is_active | |
| document_type | `kitchen_ticket` \| `store_pick_ticket` \| `customer_receipt` \| `order_summary` \| `drawer_kick` (P6) |
| trigger | `on_submit` \| `on_release` \| `on_accept` \| `on_ready` \| `on_payment` \| `manual_only` |
| match_division_id | null = any |
| match_prep_station_id | null = any. One kitchen ticket per matching station. |
| match_channels | `order_channel[]`; null = any |
| match_methods | `fulfillment_method[]`; null = any |
| match_pos_device_id | For receipts: the POS terminal that took the order or recorded the payment |
| printer_id | Target |
| fallback_printer_id | null. Used when the target is offline or a job fails definitively before printing. |
| copies | 1–3 |

**Evaluation** (`private.route_print_jobs(event)`):
- Every active route whose non-null criteria all match creates a job, so one event may print on several printers (station printer plus expo printer).
- The dedupe key makes a second job for the same document, source, station, printer and trigger impossible.
- The dashboard validates the configuration. It warns when an outlet that accepts orders has no kitchen-ticket route, or a POS terminal has no receipt route.

### `print_jobs` [P3]
| Column | Notes |
|---|---|
| id, location_id | |
| printer_id | Current target (changed only by an explicit fallback, which is recorded as an event) |
| route_id | null for manual jobs and reprints |
| document_type, trigger | |
| order_id, fulfillment_group_id, prep_station_id, payment_id | Sources (nullable by type) |
| dedupe_key | **unique**. For automatic jobs: `auto:{document_type}:{group_or_order_or_payment_id}:{station_id or -}:{printer_id}:{trigger}`. For manual jobs and reprints: `manual:{uuid}`. |
| document | jsonb. **Versioned print-document snapshot** (`schema_version`), built server-side from order snapshots when the job is created. Immutable. Kitchen tickets carry no prices or payment details beyond a paid/unpaid flag (hardware doc §8). |
| copies | |
| status | `queued` \| `claimed` \| `printing` \| `printed` \| `failed` \| `expired` \| `cancelled` \| `unknown` |
| attempts, max_attempts, next_attempt_at | Retry with backoff |
| claimed_by_device_id, lease_expires_at, claimed_at, printing_at, printed_at | Lease protocol (hardware doc §8) |
| error_code, error_detail | |
| expires_at | Not printed automatically after this time. Defaults: kitchen tickets 2 h, receipts 15 min. |
| reprint_of_id | FK → print_jobs null |
| requested_by_kind, requested_by_id, reason | Manual jobs and reprints |
| created_at | |

- **Print status** of a group or order is derived by the view `group_print_status`; it is not stored (invariant 4).
- `print_job_events` [P3]: append-only `(id, job_id, status, detail, source 'cloud'|'bridge'|'staff'|'system', device_id, staff_id, created_at)`.

---

## 12. Audit, notifications and internal tables

- `audit_logs` [P1]: `(id, occurred_at, actor_kind, actor_id, device_id null, division_id null, location_id null, action text, entity_type, entity_id, before jsonb, after jsonb, request_id, ip_hash)`. Append-only. Written by `private.audit()`, which is called from every `api.*` mutation that changes:
  - catalogue, prices, settings;
  - roles, staff;
  - devices (create, pair, revoke, rotate), printers, routes;
  - reprints, late cancellations, refunds, cutoff overrides.

  Price changes are audited both through `offering_prices` history and here.
- `notification_outbox` [P1]: `(id, kind, recipient, payload, dedupe_key unique, send_after, status, attempts, next_attempt_at)`. Drained by the `notify-outbox` Edge Function, which pg_cron calls every minute (0015, ADR-053). `send_after` allows the 60-second "ready" email delay. Finished rows (sent, failed, withdrawn) are deleted 90 days after they were created (`purge_old_records`, 0059); waiting rows are never purged. Index `(send_after) where status in ('queued','sending')` serves the every-minute check (0058). The order core never calls external services inside its transaction.
- `private.order_requests` [P1]: `(actor_key, idempotency_key) PK, payload_hash, order_id, created_at`. Purged after 7 days.
- `private.order_counters` [P1, L2]: `(location_id, business_date, origin) PK, issued` (the count issued that day; `private.daily_number(origin, issued)` turns it into the number, §18).
- `private.rate_limits` [P1]: rolling counters (order placement, guest lookups, customer search, device pairing attempts, device-token failures).
- `private.device_pairing_codes` [P2]: see §6.

**`pg_cron` jobs:**

| Job | Schedule | Effect |
|---|---|---|
| `release_due_groups` | Every minute | `held/scheduled` → `pending` at `release_at` |
| `auto_progress` | Every minute | Where `division_locations.auto_progress` is on (0093, ADR-103): pending → accepted; accepted for 5 minutes → preparing; preparing → ready 30 minutes before the chosen time (ASAP: at the quoted time), with `announce_at`; ready and paid at the till → completed; ready an hour after pickup → `unknown_at`. Skips a part a person undid and a card order not yet paid |
| `expire_uncollected` | Every minute | Not at an outlet with automatic status (0093). A pickup reminder halfway through the collection window; ready pickup groups past the deadline → `cancelled`, reason "Not collected" (0014, ADR-052) |
| `notify_outbox` | Every minute | Calls the `notify-outbox` Edge Function through `pg_net` when outbox rows are due; needs the Vault secrets `notify_outbox_url` and `notify_outbox_secret` (0015, ADR-053) |
| `payments_sweep` | Every minute | When online card work is due, calls `POST /api/payments/sweep` through `pg_net` (Vault `payments_sweep_url`, `payments_sweep_secret`, optional `payments_sweep_host`). The web server asks Stripe first: paid → released; open → cancelled at Stripe, then the order cancelled as "Payment not completed"; and it sends queued refunds (0044, ADR-074) |
| `requeue_expired_leases` (P3) | Every 30 s | `claimed` leases past expiry → `queued`; `printing` leases past expiry → `unknown` |
| `expire_print_jobs` (P3) | Every minute | `queued` past `expires_at` → `expired` |
| `restore_availability` | Every 5 minutes | Switches `outlet_availability` rows back on past `unavailable_until` |
| `mark_offline_devices` | Every minute | Alerts for devices not seen for > 90 s |
| `purge_order_requests` | Daily | Deletes idempotency keys older than 7 days |
| `purge_login_attempts` | Daily | Deletes staff sign-in attempts older than 30 days (0010); the known-address rule reads the same 30 days |
| `purge_customer_auth_attempts` | Daily | Deletes customer sign-in, sign-up and reset attempts older than a day (0049) |
| `purge_workspace_handoffs` | Daily | Deletes handoff records older than a day |
| `kitchen_missed_orders` | Every minute | The missed-order alert to the Kitchen's managers (0028) |
| `expire_reward_points` | Daily | Resets points after 12 months without activity (ADR-079) |
| `purge_cron_history` | Daily | Deletes `cron.job_run_details` rows older than 7 days (0058): the every-minute jobs write about 7,500 rows a day |
| `purge_old_records` | Daily | `private.purge_old_records()` (0059): finished emails after 90 days, pairing failures after a day |

Thirteen jobs exist after 0059; the rows marked P3 above come with printing.

---

## 13. Key functions (API surface)

| Function | Caller | Purpose |
|---|---|---|
| `api.quote_cart(payload)` | anon/authenticated for `online`; staff with `pos.order.create` for `pos`/`phone` | Authoritative totals with no writes |
| `api.place_order(payload)` | as above | Order core (§7.7) |
| `api.first_admin_needed()`, `api.create_first_admin(staff_member_id, auth_user_id, username, display_name)` | `service_role` only (the secret key) | The first admin of a new project (0057, ADR-081): works only while no staff member has signed in; uses the checks of an invitation; audited `staff.first_admin_created`. `first_admin_needed` is also the health check's proof that the secret key works |
| `api.tax_rates_admin()`, `api.set_tax_rate(category, rate_bps, confirmed, note)` | staff with platform-wide `platform.manage` (MFA) | Sales tax in Admin (0060, §10) |
| `api.create_tax_category(…)`, `api.rename_tax_category(…)`, `api.delete_tax_category(category, move_to)` | staff with platform-wide `platform.manage` (MFA) | Tax categories in Admin (0087, ADR-098) |
| `api.import_products(p)` | staff with `catalogue.edit` on the Store; prices need `catalogue.price` (MFA), stock `inventory.adjust` | Store products from a spreadsheet (0087, 0088, ADR-098) |
| `api.set_category_image(category, path)` | staff with `catalogue.edit` on the category's division | A category's photo, or none (0091, ADR-101) |
| `api.add_product_photo(product, path, width, height, alt)`, `api.remove_product_photo(image)` | staff who may write the product's photos (`private.can_write_product_image`) | Up to 8 extra photos (0091, ADR-101) |
| `api.remove_replaced_photos(product)` | the same staff; photos they may not write stay | Takes the product's replaced main and size photos off it and returns their files; keeps all that is shown (0163, ADR-148) |
| `api.save_brand(p)`, `api.set_brand_image(brand, path)` | staff with `catalogue.edit` on the brand's division | Makes, renames (its products too), shows or hides a brand; its logo, or none. The second returns the old file (0167, ADR-150) |
| `api.delete_brand(brand)` | staff with `catalogue.archive` there (MFA) | Deletes a brand no product has, archived ones included (`MAKOLA_IN_USE`), and returns its logo (0167, ADR-150) |
| `api.landing_page()` | anyone | The landing page's saved parts with their versions, and the categories on show (0164, ADR-149) |
| `api.save_landing_section(key, content, version)` | staff with platform-wide `platform.manage` (MFA) | Saves one part after checking every field; refuses an older version (`MAKOLA_STALE`); returns the new version and the pictures to remove; audited `landing.<key>_saved` (0164, ADR-149) |
| `api.begin_staff_mfa_reset(staff_member_id)` | staff with `staff.manage` (MFA); never for the caller's own account | Step 1 of "Reset two-step sign-in" (0061): ends the employee's sessions, audits `staff.mfa_reset`, returns the auth user whose authenticator the server then removes |
| `api.staff_roles()`, `api.save_role(role_id, name, description, permission_keys)`, `api.archive_role(role_id)` | staff with platform-wide `staff.manage` (MFA); never a role the caller has | Roles and permissions (0062, ADR-082): lists every live role with its people; creates (null id) or changes a custom role with what its permissions need; archives one nobody has |
| `api.save_staff_details(staff_member_id, details)` | staff with platform-wide `staff.manage` (MFA); their own too | Names, contact, work and personal details (0071, ADR-086): only the keys given change; audited by name, without values |
| `api.extra_permission_needs(staff_member_id, permission, division, location, expires_at)` | staff with platform-wide `staff.manage` (MFA) | The labels `api.grant_staff_permission` would add beside the permission (0063) |
| `api.get_order_by_token(token)` | anon | Guest tracking; returns a safe projection |
| `api.my_orders(limit)` | customer | The signed-in customer's online orders, newest first: number, status, total, item summary (0012) |
| `api.my_order(order_ref)` | customer | The same view as `get_order_by_token`, for the owner (0012) |
| `api.outlet_order(group_id)` | staff with `orders.view` on the outlet | Admin order detail: the group's own items and totals only, history, contact, payment status, whether staff can take payment here (0013) |
| `api.release_group_now(group, expected_version)` / `api.update_group_pickup(group, scheduled_for, phone, expected_version)` | staff with `orders.fulfill` | Start a scheduled order now; change the pickup time or phone (FR-S-08) (0013) |
| `api.claim_notifications(limit)` / `api.complete_notification(id, error)` | `service_role` only | Outbox delivery for the `notify-outbox` Edge Function: lease and render due rows; report sent or failed, with backoff 1–16 min and `failed` after six attempts (0015) |
| `api.pickup_times(division, days)` | anon/authenticated | Checkout: ASAP allowed now, pause, prep range and 15-minute pickup slots inside opening hours for the next days (0012) |
| `api.division_orders(filters)` | staff with `orders.view` | **Outlet-scoped projection.** Returns the caller's outlets' groups and items with **allocated** amounts and the order header (number, channel, customer contact as permitted, payment status). It excludes other divisions' items and amounts and lists only their count (ADR-036). Open groups first, then the most recently placed finished ones (`0031`; before it, the oldest rows were kept and a busy day's newest orders fell off the list). Since `0155` (ADR-139) it takes `until` (placed before it) and `offset`, up to 1,000 rows a page in a fixed order, and Admin → Orders reads the chosen day to its last page; before, it stopped at 200 rows and a past day could show empty. |
| `api.order_detail(order_id)` | whole-transaction viewers ([SECURITY §5](SECURITY_AND_PERMISSIONS.md#5-customer-data-protection-and-order-visibility)) | The full transaction: all groups, items, totals, payments, print status |
| `api.transition_fulfillment(group, to, expected_version, reason?)` | staff | §7.4 |
| `api.cancel_my_order(order_ref)` / `api.cancel_order_by_token(token)` | customer (window) | Built in 0012; staff cancel through `api.transition_fulfillment` with a reason |
| `api.record_counter_payment(order, method, amount)` | staff with `pos.payment.record` (POS) or `orders.fulfill` (division pickup desk) | P1: full amount, method cash (with the cash received and change) or card_present. Phase 6 adds splits and register sessions. |
| `api.sell_at_counter(order, method, received_cents?)` | staff who may place the order and record its payment, on a registered till where one is required | ADR-096: `place_order` then `record_counter_payment` in one transaction; `expected_total_cents` is required; the order's idempotency key covers both. Returns the order as `pos_order` does. |
| `api.set_till_side(device_id, opens_on)` | `devices.manage` at the location, with the authenticator code | ADR-097: the side a till opens on, `order` or `checkout`; tills only, not revoked ones; audited as `device.till_side_changed` |
| `api.save_product(…)`, `api.save_offering(…)`, `api.set_offering_price(…)`, `api.set_offering_availability(offering, outlet, available, until?)` | staff | Catalogue management; audited |
| `api.save_modifier_group(…)`, `api.save_category(…)` | staff | |
| `api.pos_find_customers(location, query)` | staff with `customers.view` at the location, till unlocked | The till's lookup by name, phone or start of an email; at most 8, each with `found_by` (0168, ADR-151) |
| `api.my_access()` | authenticated | The caller's permissions per outlet, for UI gating |
| `api.invite_staff(…)`, `api.reset_staff_password(…)` | via the server with the secret key only, after a `staff.manage` check | Staff accounts (ADR-040) |
| `api.create_device(kind, location, outlet?, name, capabilities)` | staff with `devices.manage`, or `displays.manage` at the outlet for a Kitchen display (0033) | Creates a `pending_pairing` device and returns a one-time pairing code |
| `api.device_pair(code, platform_info)` | anon, strictly rate-limited | Exchanges a pairing code for a device token, signal topic and configuration. The token is shown once. |
| `api.device_heartbeat(status)` | device | Updates `last_seen_at`, versions and printer statuses; returns configuration changes and any upgrade requirement |
| `api.device_rotate_token()` | device | Issues a new token; the previous one stays valid for a grace period |
| `api.revoke_device(device, reason)`, `api.reissue_pairing_code(device)` | staff with `devices.manage`, or `displays.manage` at the outlet for a Kitchen display (0033) | Immediate revocation; re-pairing |
| `api.kds_board(screen)` | KDS device (`kds.view`) or staff (`orders.view` for the outlet) | Board snapshot with `server_now` and `board_version` (hardware doc §7) |
| `api.kds_transition(group, to, expected_version)` | KDS device (`kds.transition`, `kds.complete`) | Calls the same `private.transition_fulfillment`; actor = device |
| `api.bridge_claim_jobs(max)` | bridge (`print.receive`) | Lease-based claim (`FOR UPDATE SKIP LOCKED`) of queued jobs for the bridge's own printers |
| `api.bridge_report_job(job, status, detail)` | bridge | `printing`, `printed`, `failed` (retryable or not). Accepted only from the lease holder. |
| `api.request_print(kind, source, printer?, reason)` / `api.reprint(job, printer?, reason)` | staff with `print.reprint`; KDS device with `kds.reprint` (kitchen tickets of its outlet only) | Creates a manual job (marked REPRINT where applicable); audited |
| `api.save_printer(…)`, `api.save_print_route(…)`, `api.test_print(printer)` | staff with `print.configure` | |

Device functions take the device token from the `x-makola-device-token` request header, never from the URL. They authenticate through `private.require_device(capability)`, which:
1. hashes the token;
2. finds an `active` device by `token_hash` (or by `token_hash_previous` within the grace period);
3. checks the capability;
4. returns the device row, so every query in the function is scoped to the device's location or outlet.

Failures are counted in `private.rate_limits`.

---

## 14. Row Level Security strategy

**Principles**
1. RLS is **enabled on every table** in `public`. A pgTAP test enumerates `pg_class` and fails on any table without RLS.
2. **Set-based helpers, evaluated once per statement** (ADR-036). The v1 pattern `has_permission(key, division_id)` took a column of the row as an argument. Postgres cannot hoist a per-row call into a one-off init plan, so the function ran for every row (review F-20). v2 computes the caller's outlets **once**:

   ```sql
   -- Every (permission, outlet) the caller holds right now (migration 0003).
   -- Expands NULL division/location scopes, applies the MFA rule, the staff session
   -- age cap and the cross-division rule.
   create function private.my_grants()
   returns table (permission_key text, division_location_id uuid, division_id uuid,
                  location_id uuid, all_divisions boolean, all_locations boolean)
   language sql stable security definer set search_path = '' as $$
     select distinct p.key, dl.id, dl.division_id, dl.location_id,
            a.division_id is null, a.location_id is null
     from public.staff_members sm
     join public.staff_role_assignments a on a.staff_member_id = sm.id and a.revoked_at is null
     join public.role_permissions rp on rp.role_id = a.role_id
     join public.permissions p on p.key = rp.permission_key
     join public.division_locations dl
       on (a.division_id is null or dl.division_id = a.division_id)
      and (a.location_id is null or dl.location_id = a.location_id)
     where sm.auth_user_id = (select auth.uid())
       and private.is_staff_jwt()                                  -- ADR-040
       and sm.status = 'active'
       and private.staff_session_is_fresh()                        -- live session family younger than 12 h (§8 of SECURITY; 0010)
       and (not p.requires_mfa or private.staff_mfa_ok())          -- aal2 or a family MFA verification (0010)
       and (not p.cross_division or a.division_id is null);
   $$;

   -- Outlets where the caller holds one permission.
   create function private.my_outlets(p_permission text) returns uuid[] ... as $$
     select coalesce(array_agg(distinct g.division_location_id), '{}')
     from private.my_grants() g where g.permission_key = p_permission;
   $$;
   ```

   `staff_session_is_fresh()` looks up the JWT's `session_id` in `private.staff_sessions` and its family (0010), so a signed-out session (row deleted) or an ended family also loses staff permissions. Since 0010 the function body unions role assignments with individual grants (`private.staff_member_grants`).

   - Policies use `division_location_id = any ((select private.my_outlets('orders.view'))::uuid[])`. The `(select …)` wrapper makes Postgres evaluate it once as an init plan; the `::uuid[]` cast is required, because without it Postgres reads `any ((select …))` as a subquery comparison and rejects `uuid = uuid[]`.
   - `private.has_permission(key, outlet)` remains for single checks inside functions.
   - `private.my_locations(key)` returns the locations where the caller holds the permission. A location-scope permission held through a division-scoped assignment covers the locations where that division operates (a Kitchen manager's `devices.view`). Cross-division permissions come only from assignments without a division, which `my_grants()` already enforces.
   - `private.has_platform_permission(key)` is true only through an assignment covering every division and location (`platform.manage`, platform-level audit rows).
   - `private.staff_member_outlets(staff_member_id)` returns the outlets another staff member works in, for staff and assignment visibility.
   - Because RLS policies run as the caller, `anon` and `authenticated` have `USAGE` on `private` and `EXECUTE` on these helpers only. The schema is still not exposed through the Data API (PostgREST answers `PGRST106` for it).
3. **Writes happen only through `api.*` functions.** Tables grant no INSERT/UPDATE/DELETE to `anon`/`authenticated`, except low-risk customer-owned rows (`customer_addresses`), which have owner-only policies.
4. **Devices have no table access.** They are not database users. They reach data only through device functions, which return minimal projections (hardware doc §5).

| Table group | anon | customer (authenticated, no staff role) | staff |
|---|---|---|---|
| `sellable_items` view, `categories`, `brands`, `products`, `product_variants`, `product_images`, `division_offerings`, `offering_locations`, current `offering_prices`, modifiers | Active, visible rows for outlets with `online_ordering_enabled` | Same | Rows for outlets in `my_outlets('catalogue.view')`, drafts included. The POS reads rows for outlets in `my_outlets('pos.order.create')` with `pos_enabled`. |
| `division_locations` (customer-facing columns through column privileges), hours | Read | Read | Read; internal workflow columns (`auto_accept_*`, `require_payment_before_handover`, `delivery_fee_taxable`) through `api` with `settings.view` (M3.1); write via `api` with `settings.edit` |
| `customers` | — | Own row (`auth_user_id = auth.uid()`) | Holders of `customers.view` in any outlet (customers are platform-wide) |
| `customer_addresses` | — | Own rows, read and write | Read with `customers.view` |
| `orders` (base table) | — (guests use `api.get_order_by_token`) | Own orders | **Only** whole-transaction viewers: `location_id = any(my_locations('orders.view.all'))`. Division staff use `api.division_orders` (review F-21). |
| `fulfillment_groups`, `order_items`, `order_item_modifiers` | — | Groups and items of own orders | `division_location_id = any(my_outlets('orders.view'))` |
| `payments`, `refunds`, `refund_items` | — | Own orders (safe columns via view) | `payments.view` for an outlet of the order |
| `inventory_*` | — | — | `my_outlets('inventory.view')` |
| `devices`, `kds_screens` | — | — | `devices.view` for the location. `token_hash*`, `signal_topic` and `platform_info` are excluded through column privileges. |
| `printers`, `print_routes`, `print_jobs`, `print_job_events` | — | — | `print.view` for the location. `document` is readable only through `api.order_detail` / reprint flows. |
| `staff_members`, `roles`, `staff_role_assignments` | — | — | `staff.view` (rows within the caller's scope) |
| `audit_logs` | — | — | `audit.view` (rows within the caller's scope; platform rows for platform admins) |

### 14.1 Realtime authorization (ADR-038)
- **All realtime payloads are data-free signals**, such as `{"kind":"groups_changed","outlet":"…","v":1234}`. Clients refetch through the authorized paths above. A signal can trigger a refetch but can never add, duplicate or change data on a screen.
- **Staff clients** subscribe to **private** broadcast channels:
  - `outlet:{division_location_id}` (division dashboards, staff-mode KDS);
  - `location:{location_id}` (POS whole-transaction views).

  An RLS policy on `realtime.messages` authorizes each `select` (receive) against `my_outlets('orders.view')` or `my_locations` / `pos.access`. Clients cannot send on these channels.
- **Devices** subscribe to public broadcast topics named `sig:{signal_topic}`. The topic is a 128-bit random secret per device, rotated with the device token and on revocation. Payloads carry no data. The worst a party that learns a topic can do is trigger extra refetches, which are debounced. Supabase Realtime must keep public channels enabled for this; staff topics are never public.
- The order core and transitions send signals with `realtime.send(...)` inside the transaction.

---

## 15. Indexing

| Index | Purpose |
|---|---|
| `division_offerings (division_id, status) where archived_at is null` | Storefront and POS catalogue |
| `offering_locations (division_location_id, is_listed)` | Catalogue per outlet |
| `offering_prices` gist (created by the exclusion constraint) | Current-price lookup |
| `category_assignments (category_id, sort_order)` | Category pages |
| `products using gin (to_tsvector('simple', name \|\| ' ' \|\| coalesce(brand,'')))` | Search (POS, storefront) |
| `product_variants (barcode)` and `(sku)`, unique, where not null, not archived and `codes_held` | Store and POS scanning; codes in use are unique (0090) |
| `orders (order_ref)` unique; `orders (location_id, business_date, daily_number)` unique | Lookup |
| `orders (customer_id, placed_at desc)` | "My orders" |
| `orders (location_id, placed_at desc)`; `orders (location_id, payment_status) where payment_status in ('unpaid','pending')` | Dashboards, POS unpaid list |
| `orders (external_source, external_reference)` unique where not null | Integrations |
| `fulfillment_groups (division_location_id, status, release_at)` | KDS board, division order lists |
| `fulfillment_groups (release_at) where status = 'held'` | Release job |
| `order_items (fulfillment_group_id)`, `(product_id)`, `(prep_station_id)` | Detail, reporting, station filtering |
| `customers (phone_e164)`, `(email_normalized)` | POS lookup, guest matching |
| `payments (order_id)`, unique `(provider, provider_reference)` | |
| `inventory_movements (inventory_location_id, variant_id, created_at)` | The stock history |
| `devices (token_hash)` unique, `devices (token_hash_previous)` | Device authentication |
| `print_jobs (printer_id, status, next_attempt_at) where status in ('queued','claimed','printing')` | Bridge claim |
| `print_jobs (fulfillment_group_id)`, `(order_id)`, `(status, expires_at) where status = 'queued'` | Print status, reprint, expiry |
| `audit_logs (entity_type, entity_id, occurred_at desc)`, `(location_id, division_id, occurred_at desc)` | |
| `notification_outbox (send_after) where status in ('queued','sending')` (0058) | The every-minute email check |
| `private.login_attempts (username, ip_hash, created_at) where succeeded` (0059) | "Has this person signed in from this address lately" |
| Every FK column | Join and delete checks |

---

## 16. How the critical business rules are enforced

| # | Rule | Enforcement |
|---|---|---|
| 1 | One product may belong to multiple divisions | `division_offerings` with `UNIQUE (division_id, product_id)`; no division column on `products` |
| 2 | Independent availability per division | `division_offerings.status` and channel flags per division; `outlet_availability` per outlet (and per size) |
| 3 | Different pricing per division | `offering_prices` keyed by offering (plus optional location override); pgTAP asserts `products` has no price column |
| 4 | Multiple variants | `product_variants`, at least one per product (commit-time trigger); prices per variant |
| 5 | Orders record division | `fulfillment_groups.division_id` / `division_location_id`; `order_items.division_id` snapshot |
| 6 | Orders record channel | `orders.channel`, `origin_app`, `external_source`, `assisted_by_staff_id`, `pos_device_id` with CHECKs |
| 7 | Item snapshots | `order_items` and `order_item_modifiers` snapshot columns, set only by the order core |
| 8 | History stays accurate | Immutability triggers; `offering_price_id` points at a never-updated price row; catalogue archived, not deleted |
| 9 | Kitchen orders independent of Store | Groups per outlet; outlet-scoped RLS; division projections without other divisions' amounts (ADR-036) |
| 10 | Kitchen data separate from the catalogue | `kitchen_offering_settings`, `recipes`, `prep_stations`; a trigger restricts them to Kitchen offerings and outlets |
| 11 | Inventory by location and division | `inventory_locations.division_location_id`; levels per (inventory location, variant) |
| 12 | Unavailability is per division | Availability fields live on `offering_locations` only |
| KDS-1 | The KDS shows Kitchen orders from every channel | `api.kds_board` selects groups by outlet and status, never by channel. The channel is a displayed and filterable attribute. |
| KDS-2 | Only Kitchen items reach the Kitchen | Items belong to one group; group division = Kitchen (trigger) |
| KDS-3 | No duplicates from realtime events | Data-free signals; full snapshot refetch keyed by group id; KDS functions cannot insert orders or groups; transitions use `expected_version` |
| KDS-4 | Unpaid online card orders and future scheduled orders stay out of the queue | `held` status with `hold_reason` and `release_at` (ADR-026) |
| HW-1 | No duplicate automatic print jobs | Unique `print_jobs.dedupe_key`; jobs created in the same transaction as the triggering change |
| HW-2 | No stale automatic printing | `expires_at`; the expiry job marks jobs `expired`; staff may print them manually |
| HW-3 | Printing, payment and fulfillment statuses independent | Separate status columns and histories; print status derived from jobs |
| HW-4 | Print jobs authorized server-side | Jobs are created only by the database (order core, transitions, permission-checked `api.request_print`/`api.reprint`). Bridges can only claim and report jobs for their own printers. |
| — | No universal price; ambiguous context never resolved silently | Cart lines carry `offering_id`; `place_order` validates division ↔ offering ↔ variant (ADR-023) |
| — | Server-side price verification | `place_order` reprices; an `expected_total_cents` mismatch raises `MAKOLA_PRICE_CHANGED` |
| — | No duplicate orders on retry | `private.order_requests` + advisory lock + payload hash; `external_reference` for integrations |

---

## 17. Migration plan (first migrations)

| Order | Migration | Contents |
|---|---|---|
| 1 | `0001_foundation` | Extensions (`pgcrypto`, `btree_gist`, `citext`, `pg_cron`), schemas, default privileges, `touch_updated_at`, `protect_columns`, `audit()` |
| 2 | `0002_business_structure` | locations, divisions, division_locations, hours, prep_stations, platform_settings |
| 3 | `0003_identity_access` | profiles, staff_members, permissions, roles, role_permissions, assignments, `my_outlets`, `my_locations`, `has_permission`, `staff_session_is_fresh`, `my_access` |
| 4 | `0004_catalogue` | products, variants, images, tax categories and rates, offerings, offering_locations, prices, `sellable_items`, categories, modifiers, kitchen settings |
| 5 | `0005_inventory` | inventory locations, levels, movements, `apply_movement` |
| 6 | `0006_customers` | customers, addresses; customer row created at sign-up |
| 7 | `0007_storage` | Buckets `product-images` (public read, staff write by policy), `private-uploads`. Moved ahead of the order migrations on 2026-12-20, because it ships with the catalogue (M1.4), and production `db push` refuses a migration numbered before one already applied |
| 8 | `0008_orders` | Tables only: orders, groups, items, modifiers, events, payments (P1 subset), `notification_outbox` (with `send_after`), `private.order_counters`, `private.order_requests`, `private.secrets`, the mutable-column allowlist, immutability triggers, commit-time totals checks, RLS |
| 9 | `0009_order_core` | Functions: `allocate`, `price_cart`, `quote_cart`, `place_order`, the transition table and `transition_fulfillment`, `release_due_groups` (pg_cron), `refresh_order_status`, `refresh_payment_status`, `record_counter_payment`, `division_orders`, `order_detail`, `get_order_by_token`, realtime signals and the `realtime.messages` policy, **`route_print_jobs` stub (no-op)** |
| 10 | `0010_staff_identity` (M1.8, ADR-047) | `admin.access`, `approvable`, individual grants, workspaces, default workspace, session families, handoffs, approvals; family-aware `staff_session_is_fresh` and MFA check |
| 11 | `0011_devices_kds` (Phase 2) | devices, pairing codes, kds_screens, `device_*`, `kds_*` functions, device realtime policies |
| 12 | `0012_printing` (Phase 3) | printers, print_routes, print_jobs, print_job_events, the real `route_print_jobs`, `bridge_*` functions, lease and expiry jobs |
| seed | `supabase/seed/*.sql` | Location; divisions; outlets (Kitchen: online on, POS on; Store: online off, POS off until Q-14 is answered); weekly hours from the landing page; default prep station; tax rates and stock locations; demo Kitchen catalogue (development and staging only). **Roles and permissions are in migration 0003**, because the seed does not run in production. **Since 2026-12-22 (ADR-081):** `01_business.sql` is one transaction that holds everything a new project needs before anyone can order (location, divisions, outlets, hours, prep station, tax rates, stock locations); production loads only this file, once. `02_catalogue.sql` is the demo menu (development and staging) and `03_dev_staff.sql` is development only. |

**Implemented (2026-12-20):** migrations `0001_foundation.sql`, `0002_business_structure.sql`, `0003_identity_access.sql` and seed `01_business.sql`. `audit_logs` and `private.audit()` live in 0001. The audit actor is derived from the request (device setting, JWT), never passed by the caller. Default privileges: functions created by the migration role are not executable by `PUBLIC`, and new `public` tables grant nothing to `anon`/`authenticated`. Every table states its grants explicitly. This applies to later migrations too: a new extension's functions need explicit grants. pgTAP: `supabase/tests/database/`. `pnpm db:snapshot` writes `supabase/snapshot/schema.sql`.

**Implemented (2026-12-20, M1.4):** `0004_catalogue.sql`, `0005_inventory.sql`, `0006_customers.sql`, `0007_storage.sql` and seed `02_catalogue.sql`. The seed holds placeholder tax rates, a stock location per outlet and a demo catalogue: jollof rice with a protein modifier; water at $1.50 in the Kitchen and $1.00 in the Store; goat meat sold per lb in 0.01 lb steps. With the earlier migrations this makes 159 pgTAP tests in total. See §4.2 for the decisions.

**Implemented (2026-12-20, M1.5):** `0008_orders.sql` and `0009_order_core.sql`. The plan above was revised on that date: payments and the outbox are tables of 0008, and their functions are in 0009, so devices and printing moved up to 0010 and 0011 (then to 0011 and 0012 when ADR-047 took 0010 for staff identity). pgTAP total: 263 tests. `pnpm db:concurrency` runs the parallel-submission check. See §7.9 for the decisions.

**Implemented (2026-12-20, M2.4):** `0012_customer_orders.sql`: `api.pickup_times`, `api.my_orders`, `api.my_order`, `api.cancel_my_order`, `api.cancel_order_by_token`, and `api.get_order_by_token` now returns the shared customer view (`private.customer_order_view`: status per group, ready estimate, items with options, location, `can_cancel`; still no contact email). 31 pgTAP tests (`08_customer_orders.test.sql`); 389 in total. Devices and printing therefore move to later migrations.

**Implemented (2026-12-20/21, M2.5):** `0013_outlet_orders.sql` (`api.outlet_order`, `api.release_group_now`, `api.update_group_pickup`; 32 tests), `0014_collection_deadline.sql` (ADR-052: `division_locations.collection_deadline_minutes`, `private.collect_by`, `private.expire_uncollected` every minute; 17 tests) and `0015_notification_delivery.sql` (ADR-053: `pg_net`, `private.notification_view`, `api.claim_notifications`, `api.complete_notification`, `private.kick_notifications` every minute; 22 tests). 460 pgTAP tests in total. Devices and KDS move to 0016, printing to 0017.

**Implemented (2026-12-21, M2.6, ADR-056):** `0016_devices_kds.sql`: `devices`, `private.device_pairing_codes`, `private.device_pairing_failures`, `kds_screens`; staff functions `api.create_device` (Kitchen displays only), `api.list_devices`, `api.rename_device`, `api.revoke_device`, `api.reissue_pairing_code`, `api.request_device_rotation`, `api.save_kds_screen`, `api.kds_board_staff`; device functions (anon role plus the `x-makola-device-token` header) `api.device_pair`, `api.device_rotate_token`, `api.kds_board`, `api.kds_transition`; `private.require_device`, `private.device_allows`, and `private.has_permission` now answers for a device when one is in the request. `private.signal_group` also signals each screen's `sig:` topic. Revocation keeps `token_hash` so the screen can be told it was revoked. `0017_device_indexes.sql`, `0018_random_code_lint.sql`, `0019_kds_upcoming_window.sql` (Upcoming = scheduled groups releasing within 4 hours). 50 pgTAP tests (`12_devices_kds.test.sql`). Printing moves to the next free migration.

**Implemented (2026-12-21, M2.7, ADR-058):** `0020_pos_register.sql`: `private.pos_terminal` (sets `makola.pos_terminal_id`; `has_permission` stays staff-based), `private.stamp_pos_terminal` on `orders` and `payments`, `private.event_actor` with the till as device; `order_context` and `record_counter_payment` require a till where `locations.require_registered_pos_terminal`; `api.create_device` accepts `pos_terminal` (location only, no outlet); idle lock: `private.staff_sessions.pos_active_at`, `private.pos_idle_minutes()` (10), `private.require_pos_unlocked`, `api.pos_touch`, `api.pos_lock`, `api.pos_unlock` (service role); reads `api.pos_register`, `api.pos_catalogue`, `api.pos_find_customers`, `api.pos_orders`, `api.pos_order`; `api.pos_void_unpaid`. `0021_order_context_volatile.sql`, `0022_pos_catalogue_categories.sql`. Seeds: the Store outlet is POS-enabled; dev supervisor `psuper`. 45 pgTAP tests (`13_pos_register.test.sql`). Printing moves to 0031 or later (0023 to 0030 went to ADR-059 to ADR-062).

**Implemented (2026-12-21, ADR-059):** `0023_kds_screen_setup.sql`: `kds_screens.mode` (`interactive` / `display`), `orientation`, `start_fullscreen`, the `list` value of `kds_layout`; `api.save_kds_screen` takes them (null keeps the value) and sets the device's action capabilities from the mode. `0024_retire_staff_kds_workspace.sql` removes the `admin.kitchen.kds` workspace (registry restated). `0025_kitchen_displays_admin.sql`: Kitchen settings on `division_locations` (`kds_warning_minutes`, `kds_late_minutes`, `kds_scheduled_lead_minutes`) with `api.kitchen_settings` / `api.save_kitchen_settings` (`settings.edit`); `kds_display_groups` and `kds_screens.group_id` with `api.list_kds_groups`, `save_kds_group`, `delete_kds_group`, `move_kds_screens`; `kds_screens.kiosk` with `api.set_kds_kiosk`; `api.delete_device` (never paired only); `kds_hidden_groups` with `api.kitchen_queue`, `hide_kds_group`, `restore_kds_group` (a ticket stays hidden only while its status is unchanged); `private.kds_board` leaves hidden tickets out and reads the Kitchen timing and scheduled window. `0026_kitchen_displays_indexes.sql`: foreign-key indexes. Tests: `12_devices_kds.test.sql` (80).

**Implemented (2026-12-21, ADR-061):** `0028_kitchen_missed_order_alerts.sql`: `division_locations.kds_alert_minutes` (1 to 120, null = off); `kitchen_alert_recipients` (outlet, staff member; RLS on, no policies); `private.kitchen_alert_candidates`; `api.kitchen_settings` adds `alert_minutes`, `recipients` and (for editors only) `candidates` with their email; `api.save_kitchen_settings` takes `p_alert_minutes` and `p_alert_recipients` (the 6-argument version is dropped); `private.alert_missed_orders()` queues `kitchen_missed_order` outbox rows (dedupe `kitchen_missed:<group>:<staff>`), run every minute by the pg_cron job `kitchen_missed_orders`; `private.notification_view` adds the order channel and each group's `released_at` and `alert_minutes`. `0029_withdraw_stale_kitchen_alerts.sql`: `api.claim_notifications` withdraws an alert whose group has left `pending`. Tests: `12_devices_kds.test.sql` (94).

**Implemented (2026-12-21, M2.8, ADR-062):** `0030_manager_approval.sql`: `private.cutoff_approvals(p, key, consume)` checks or uses the request's `cutoff_approvals` (outlet → approval, target `order_request` = idempotency key); `order_options` accepts the key; `resolve_cart` allows an override with the permission or an approval for the outlet; `quote_cart` checks the approvals and `place_order` uses them after its idempotency check, noting the approver on `cutoff_overridden`; `api.pos_void_unpaid(order, reason, approval default null)` answers `MAKOLA_APPROVAL_REQUIRED` when the cashier lacks the permission, uses an approval for the order at one of its outlets and requires the approver to hold the permission wherever the cashier does not, and records the approver in the order event and the audit row. Tests: `13_pos_register.test.sql` (59).

**Fixed (2026-12-21):** `0031_division_orders_newest_first.sql` replaces `api.division_orders` so that, past its limit, it cuts the oldest finished groups rather than the newest: open groups first, then by `placed_at` descending; the result is still returned oldest first. Test: `05_orders.test.sql` (at its limit, the row kept is open).

**Implemented (2026-12-21, ADR-063):** `0032_kitchen_displays_simplified.sql` drops display groups (`kds_display_groups`, `kds_screens.group_id`, `api.list_kds_groups`, `save_kds_group`, `delete_kds_group`, `move_kds_screens`; `api.list_devices` without the group) and moves the chime, scheduled orders and ready minutes to the outlet: `division_locations.kds_sound_on_new`, `kds_show_upcoming`, `kds_ready_visible_minutes` (1 to 120), copied from each outlet's most recently changed live screen. `api.kds_board` takes them from the outlet; `api.kitchen_settings` returns them and `api.save_kitchen_settings` takes them (11 arguments). The matching `kds_screens` columns stay, unused. Tests: `12_devices_kds.test.sql` (91).

**Implemented (2026-12-21, ADR-065):** `0034_size_photos.sql`: `product_images.variant_id` (nullable, cascade; a trigger keeps it to the product's own sizes), `api.add_product_image(…, p_variant_id default null)`, and `sellable_items.variant_image_path` (the size's newest photo); the product's fallback photo skips size photos. Tests: `07_product_images.test.sql` (12).

**Implemented (2026-12-21, ADR-067):** `0036_options_and_extras.sql` (types fixed in `0037`, `0038`): `api.save_modifier_group(p)` (create or update; the options list replaces the group's, left-out options archived; `catalogue.edit`, plus `catalogue.price` for a set or changed extra price), `api.archive_modifier_group(id)` (`catalogue.archive`; takes the group off every dish), `api.delete_modifier_group(id)` (0135, ADR-129: `catalogue.archive`; only while no dish offers it and no order chose it; its options go with it), `api.set_modifier_option_available(id, on)` (`catalogue.availability`). Tests: `16_options_and_extras.test.sql` (13).

**Implemented (2026-12-21, ADR-068):** `0039_categories_admin.sql`: `api.save_category(p)` (create or update; slug made once from the name, never changed; names unique per division), `api.reorder_categories(division, ids)`, `api.archive_category(id)` (takes it off its products), `api.delete_category(id)` (0135, ADR-129: `catalogue.archive`; only while no product, archived ones too, no child category and no promotion names it). Tests: `17_categories_admin.test.sql` (10).

**Implemented (2026-12-21, ADR-064):** `0033_kitchen_manager_displays.sql` adds the outlet permission `displays.manage` (MFA) for `division_manager` and `platform_admin`, and `private.require_display_manager(location, outlet, kind)`: `devices.manage` at the location, or `displays.manage` at the outlet of a `kds_display`. It replaces `require_device_manager` in `create_device`, `rename_device`, `revoke_device`, `reissue_pairing_code`, `request_device_rotation`, `save_kds_screen`, `set_kds_kiosk`, `delete_device`, `hide_kds_group` and `restore_kds_group`, restated unchanged otherwise. Tests: `12_devices_kds.test.sql` (100).

**Implemented (2026-12-21, ADR-066, M3.1):** `0035_outlet_settings.sql` adds the staff API for the outlet settings that exist since 0002 and 0014. `api.outlet_settings(outlet)` (`settings.view` or `orders.view` at the outlet) returns the ordering settings, `paused` / `paused_until` (null while paused until reopened), `open_now`, `taking_orders_now`, the week (`hours`, "HH:MM", midnight as 24:00) and the special days from today, with `can_edit`. Changes need `settings.edit` at the outlet (through `private.require_outlet_settings_editor`) and are audited: `api.save_outlet_ordering(outlet, p)` (exactly ten keys: online ordering, POS, guest checkout, prep minutes, last-order cutoff, cancel window, collection deadline, payment before handover, `allowed_pos_methods` from pickup and counter_handover; a save without a change writes nothing), `api.save_outlet_hours(outlet, hours)` (the week replaced as a whole; `private.hour_ranges` checks each day: in order, no overlaps, at most three, a close of 00:00 is midnight, nothing past midnight), `api.save_special_day(outlet, date, closed, hours, note)` and `api.delete_special_day(outlet, date)` (today to a year ahead), `api.pause_online_ordering(outlet, minutes)` (5 to 720, or null = `infinity`, only while online ordering is on) and `api.resume_online_ordering(outlet)`. Tests: `15_outlet_settings.test.sql` (52).

**Implemented (2026-12-21, ADR-069):** `0040_staff_pause_online.sql` adds the outlet permission `orders.pause_online` (no MFA) for `division_staff`, `division_manager` and `platform_admin`, and `private.require_online_pauser(outlet)` (`orders.pause_online` or `settings.edit`), used by `api.pause_online_ordering` and `api.resume_online_ordering` (restated from 0035 with the new check only). `api.outlet_settings` adds `can_pause`. Tests: `15_outlet_settings.test.sql` (55).

**Implemented (2026-12-21, ADR-073, M3.3):** `0043_staff_management.sql` removes `staff.manage` from `division_manager`, sets the `must_change_password` default to false, and adds the staff API: `api.staff_list(query, status)`, `api.staff_member(id)` (`staff.view` over one of the employee's outlets, or everywhere), `api.staff_options()`, `api.check_new_staff`, `api.create_staff_member` (checks that the auth user is a staff account at `{staff id}@staff-login.*`; inserts `invited` with `must_change_password`), `api.update_staff_name`, `api.assign_staff_role` / `revoke_staff_role`, `api.grant_staff_permission` (reason 1–300, expiry within a year) / `revoke_staff_permission`, `api.begin_staff_password_reset`, `api.set_staff_status` (active, suspended, deactivated; deactivation revokes roles and grants) and `api.staff_password_changed` (service role only). Every change needs platform-wide `staff.manage` with MFA (`private.require_staff_admin`), refuses the caller's own record and protects the last active admin; all are audited. `private.my_grants()` now also requires `not must_change_password`; `api.set_default_workspace` is admin only.

**Implemented (2026-12-21, ADR-074, M3.6):** `0044_online_payments.sql`. Columns: `division_locations.card_payments_enabled` (default false) and `card_payment_minutes` (10–120, default 30); `orders.pay_online` and `paid_online_at`; the online columns on `payments` above. Tables: `payment_events`, `refunds`, `payment_disputes` (RLS on, no grants to `anon` or `authenticated`; read through functions), and the cloud-only `private.card_payment_checks`, `private.refund_attempts`, `private.payments_sweep_state`. Restated: `private.order_options` (`payment`), `private.refresh_payment_status`, `api.place_order` (the card branch: online only, ≥ 50 cents, every outlet's switch on; groups held `awaiting_payment`; a `card_online` payment with `expires_at`; no confirmation email, print or signal until paid), `private.customer_order_view` (`pay_online`, `payment`, `refunded_cents`), `api.division_orders` and `private.kds_board` (an online card order shows once paid), `api.record_counter_payment` (refuses an order waiting for its online payment), `api.outlet_settings`. New, service role only (called from `packages/database/src/admin.ts`): `api.card_payment`, `api.attach_payment_intent`, `api.apply_payment_event`, `api.claim_payment_work`, `api.expire_card_payment`, `api.record_refund_attempt`. New for staff: `api.request_refund` (`payments.refund` at every outlet of the order, a TOTP within 5 minutes, reason 3–300; audited), `api.order_payments`, `api.payments_attention`, `api.save_card_payments` (`settings.edit` + MFA; refuses on without the job's Vault secrets; audited). For everyone: `api.card_payments_offered(division)`. The pg_cron job `payments_sweep`. Tests: `20_online_payments.test.sql` (78). **0130:** `api.payments_status()` for the admin (last webhook, the job: ready, missing or stopped, and On or Off per division), and `private.payment_work_late()`, which `api.payments_attention` uses for `job_stalled`. **0159:** `api.health` also reports the jobs as `late` when `private.payment_work_late()` is true (ADR-143).
**Implemented (2026-12-21, ADR-072, M3.2):** `0042_customers_admin.sql` adds `customer_notes` (customer, body 1–500, author staff member, time; no grant to `anon` or `authenticated`), `api.staff_customers(query, blocked_only, offset)` and `api.staff_customer(id)` (`customers.view` at any outlet; order history and counts only at the caller's `orders.view` outlets), `api.block_customer`, `api.unblock_customer`, `api.add_customer_note`, `api.delete_customer_note` (`customers.manage`, MFA; audited as `customer.blocked`, `customer.unblocked`, `customer.note_added`, `customer.note_deleted`). Guest history (FR-C-43): the trigger `on_auth_user_email_confirmed` on `auth.users` sets `merged_into_id` on guest records with the confirmed email (`private.link_guest_history`, audited as `customer.guest_history_linked`; a block carries over), and `customers_link_guest` joins a later guest record to a confirmed account at once. `private.my_customer_ids()` (the account plus its joined guest records) replaces `my_customer_id()` in `api.my_orders`, `private.my_order_id`, `api.order_detail` and the `orders_read` policy. Blocking: the trigger `orders_reject_blocked` refuses an online order for a blocked customer, the account a guest record joined, or a blocked customer with the order's email; `private.order_context` checks a block only for online orders, so the till serves blocked customers. **0160:** without `customers.manage`, `api.staff_customers` is a search only: 3 characters or more, the first 50 matches, no paging, with `search_only` and `narrow` (ADR-145).

**Implemented (2026-12-21, ADR-070):** `0041_delivery_fees.sql` adds `division_locations.delivery_origin_latitude` / `_longitude` (both or neither), `delivery_fee_tiers` (outlet, `up_to_miles` 0–50 with two decimals, `fee_cents` 0–100000; unique per outlet; readable by everyone, written only by `api.save_delivery_settings`), and `customer_addresses.latitude` / `longitude` / `geocoded_at` (no customer column grant; `private.clear_address_point` clears them when the address changes). `private.delivery_quote(outlet, lat, lng)` returns the straight-line miles and the fee of the first tier that covers them, or refuses (not set up, no map point, outside the area). `private.resolve_cart` (restated) uses it for a delivery group's `delivery_fee_cents`; `division_locations.delivery_fee_cents` is no longer used. `api.save_delivery_settings(outlet, p)` (`settings.edit`, audited) takes the starting point, up to ten tiers, `minimum_cents` and `free_from_cents`; `api.outlet_settings` returns them as `delivery`. Nothing sets `delivery_enabled`. Tests: `15_outlet_settings.test.sql` (69).

**Implemented (2026-12-21, ADR-077, M3.8):** `0049_launch_readiness.sql`: `private.customer_auth_attempts` (kind `sign_in` / `sign_up` / `reset`, SHA-256 hex of the email and of the network address, succeeded, time; no grants; purged after a day by the cron job `purge_customer_auth_attempts`), `private.customer_auth_throttled`, `api.customer_auth_begin` and `api.customer_auth_finish` (service role only); `api.health()` (anon: `{database, jobs}`, `jobs` = `late` when an every-minute cron job has not succeeded for 5 minutes or a queued email is 15 minutes overdue); `api.update_customer_contact(customer, name, phone, email)` (`customers.manage` + MFA; an account's email cannot change; audited as `customer.contact_updated` with the changed field names only); `api.save_auto_accept(outlet, online, pos)` (`settings.edit`; audited); `api.save_kitchen_settings` restated (null auto-accept keeps the current values); `api.save_till_registration(location, required)` (`private.can_edit_location`; audited as `location.till_registration_saved`); `api.outlet_settings` restated with `auto_accept_online`, `auto_accept_pos`, `location_id`, `require_registered_pos_terminal`, `can_edit_location`; `api.device_pair(code, platform_info, expected_kind)` replacing the two-argument version (a code of the other kind returns `wrong_kind` before anything changes). `0050_rate_limits_under_load.sql`: `private.customer_auth_throttled`, `private.login_throttled` and `api.device_pair` take a transaction advisory lock on the key they count (email, username, network address, the pairing pool) before counting, so parallel requests cannot pass the same count. `0051_order_rate_limits.sql`: `private.order_limits` (one row: `online_per_contact_per_hour` 8, `pos_per_cashier_per_10_minutes` 60; no grants), the before-insert trigger `orders_rate_limit` (`private.limit_order_rate`; skipped by the sync apply step) and four partial indexes on `orders` for the counts. Tests: `25_launch_readiness.test.sql` (52, including the access matrix), `26_rate_limits_under_load.test.sql` (17); `pnpm load:rate-limits` covers the parallel case.

**Implemented (2026-12-24, ADR-130):** `0137_guest_orders_server_only.sql`: `anon` loses `EXECUTE` on `api.place_order`; `api.place_guest_order(p, p_client_hash)` (`service_role` only; refuses a signed-in caller and anything but an online order, then runs `api.place_order`); `private.guest_orders (order_id, location_id, client_hash, created_at)` (no grants; kept two days); `private.order_limits` gains `guest_per_address_per_hour` (10) and `guest_per_location_per_10_minutes` (40), counted after the order is placed so a refusal rolls it back. Tests: `71_guest_orders_server_only.test.sql` (20).

**Implemented (2026-12-25, ADR-132):** `0138_division_order_counts.sql`: `api.division_order_counts({since})` (staff with `orders.view`, stable, security definer) counts the parts `api.division_orders` would return, with its scope and its online-payment rule but no row limit: `today`, `online` and `counter` (orders placed since `since`, a mixed order once, cancelled parts left out), `fresh` (pending), `in_progress` (accepted or preparing), `ready` (ready or out for delivery), `unknown` (of those, nobody marked collected) and `late` (not ready yet and past `scheduled_for`, or `accepted_at` / `placed_at` plus `prep_estimate_minutes`). The Dashboard and the bell read their order figures from it. `0139_asset_check_volatile.sql` marks `api.asset_check` volatile like `private.asset_check_for`, which it reads through (a `db lint` warning). Tests: `72_division_order_counts.test.sql` (22).

**Implemented (2026-12-21, ADR-078, M3.4):** `0052_sales_reports.sql`: `private.split_cents(total, weights)` (largest remainder, ties to the earlier weight; no grants); `api.sales_report(outlet, from, to)` (`reports.view` at the outlet; local days in the location's time zone; at most 367 days; `stable`; signed-in users only) returning `outlet`, `summary`, `days`, `items`, `channels`, `payments`, `refunds`, `cashiers`, `prep` and `cancellations`; the partial indexes `fulfillment_groups_completed_report_idx` (outlet, `completed_at`), `fulfillment_groups_cancelled_report_idx` (outlet, `cancelled_at`) and `refunds_settled_report_idx` (`settled_at`, succeeded). Test: `27_sales_reports.test.sql` (56).

**Implemented (2026-12-23, ADR-093):** `0082_sales_report_together.sql`: `private.sales_report_for(outlets[], from, to)` holds the report's body (no grants); `api.sales_report` calls it for one outlet, as before, and the new `api.sales_report_together(outlets[], from, to)` for several (`reports.view` at every one; the same currency and time zone; signed-in users only). Orders are counted distinct, amounts are the exact sum. Items and cancellations carry `division`, refunds `divisions`; `outlet.id` is null for several. Test: `27_sales_reports.test.sql` (76).

**Implemented (2026-12-24, ADR-120):** `0129_sales_hours.sql`: `api.sales_hours_together(outlets[], day)`, the hours of one local day with the same figures as a day of the report, empty hours included (23 or 25 when the clocks change). Same sales and same permission as the report, so the hours add up to their day; an order whose parts were handed over in two hours counts in the first.

**Implemented (2026-12-23, ADR-096):** `0084_sell_at_counter.sql`: `api.sell_at_counter(order, method, received_cents)` (signed-in staff only; channel and app must be `pos`; cash or card_present), and `api.pos_catalogue` recreated with each variant's `barcode`. No table changes. Test: `41_sell_at_counter.test.sql` (24).

**Implemented (2026-12-23, ADR-097):** `0086_till_opens_on.sql`: `devices.opens_on` (`order` by default; `checkout` only for a till), `api.set_till_side`, and `api.list_devices` and `api.pos_register` recreated to return it. pgTAP `42_till_opens_on`.

**Implemented (2026-12-22, ADR-079, M3.5):** `0053_promotions.sql`: the permissions `promotions.view` and `promotions.manage` (MFA) and `private.promotions_allowed`; the cloud tables `offers`, `offer_targets`, `promo_codes`, `promo_banners` and `reward_programs` (one per division, seeded off); the site tables `order_savings` and `reward_ledger` (append-only, with owner rules, ADR-076); `private.best_offer` (on the regular price; a sale keeps the lower price); `private.apply_savings` (codes with advisory locks and plain-words `MAKOLA_CODE_REJECTED` reasons; rewards) and `private.savings_summary`; `sellable_items` recreated with `security_invoker` and the offer columns; `price_cart`, `quote_cart`, `order_options`, `place_order` and `pos_catalogue` updated; triggers that earn points at handover, return them on cancel and reverse them on refunds; `private.expire_reward_points` (cron `41 3 * * *`); the APIs `my_rewards`, `live_banners` (anon), `promotions`, `save_offer`, `save_promo_code`, `save_banner`, `set_promotion_active`, `archive_promotion`, `move_banner`, `save_reward_program`, `customer_rewards` and `adjust_reward_points` (all changes audited); storage policies for `product-images/banners/<division>/`. `0054_promo_code_quote.sql`: a quote made before a guest's email or phone prices a code that is limited per customer; placing the order still checks the customer.

**Implemented (2026-12-22, ADR-080, M3.7):** `0055_stock_addons_audit.sql`: `audit.view` kept only by `platform_admin`; `inventory_levels.low_stock_at` (≥ 0, three decimals); `private.in_stock(mode, inventory_location, variant)` (false for a `tracked` size with nothing on hand) added to `sellable_items.is_available`; `private.stock_item`, `private.lock_level` and `private.stock_quantity` (positive or signed, ≤ 100,000, three decimals); `api.stock_levels(outlet)` and `api.stock_activity(p)` (`inventory.view`; 50 a page); `api.receive_stock` (`inventory.receive`), `api.adjust_stock` (waste or correction with a reason; a `tracked` item never below 0), `api.count_stock` (one `count` movement for the difference) and `api.set_low_stock` (`inventory.adjust`, MFA), each audited (`inventory.received`, `.adjusted`, `.counted`, `.low_stock_set`); `api.place_order` with `related_order_id` only from the till, for an order of the same location that is not cancelled and has a held, pending, accepted or preparing group, linking to the first order of the chain and taking its customer and contact; `addon_to` in `private.kds_ticket`, `private.pos_order_json` (with `addons`) and `api.outlet_order`; `api.audit_log(p)` (`audit.view` with MFA; area, staff member, from and to days in the location's time zone, paging by (occurred_at, id); 50 a page). `0056_audit_sign_in_names.sql`: the log names the staff member on a sign-in or sign-out (written with the actor "system") and the person filter finds it.

**Implemented (2026-12-22, ADR-081, pre-deployment audit):**
- `0057_first_admin.sql`: `api.first_admin_needed()` and `api.create_first_admin(…)`, executable by `service_role` only (§13).
- `0152_adverts.sql` (ADR-136): the cloud-only table `adverts` (pop-up or flyer; landing, kitchen or both; a wide picture and an optional phone picture with their sizes; alt text; a link to a Kitchen dish, a category, a page or an `https` address; dates, switch, archive), one pop-up per page over its dates and three flyers per page (`private.assert_advert_room`), the APIs `adverts`, `save_advert`, `set_advert_active`, `archive_advert` and `live_adverts` (anon), and storage policies for `product-images/adverts/`.
- `0164_landing_page.sql` (ADR-149): the cloud-only table `landing_sections(key, content, version, updated_by, updated_at)`, one row for each saved part (header, hero, categories, favorites, banner, footer, search, layout), RLS on with no direct access; its checks (`private.landing_content`); `api.landing_page` and `api.save_landing_section`; uploads to `product-images/landing/<uuid>.webp` for the admin only. Categories and links to them are kept as `division/slug`, which never changes. `0165_landing_links_stable.sql`: one helper marked stable. `0166_landing_photos.sql`: the top and the banner hold `photos` (up to 5), `transition` and `seconds`; the top also `background` (video or photos). pgTAP `87`.
- `0167_brands.sql` (ADR-150): `brands`, `products.brand_id` and the trigger `products_keep_brand`, a brand for each name already on a product, `api.save_brand`, `api.set_brand_image`, `api.delete_brand`, the `brands/` storage policy. pgTAP `88`.
- `0168_till_customer_search.sql` (ADR-151): `api.pos_find_customers` also finds by the start of an email, takes 4 to 6 digits as the end of a number, says what matched (`found_by`), and finds nobody for like wildcards alone. Nothing else changes.
- `0174_counter_sale_any_hour.sql` (ADR-158): `private.resolve_cart` lets the till sell groceries handed over at the counter at any hour. pgTAP `41`.
- `0171_stock_tablet_kind.sql`, `0172_stock_tablet.sql` (ADR-156): the device kind `stock_tablet` and its capability, two permissions, PINs, counts and their approval, and the tablet's calls (§9). pgTAP `91`.
- `0169_barcodes.sql` (ADR-153): `api.pos_catalogue` also carries each size's product code (`code`, its SKU). It also made `api.set_barcode`, which `0170_drop_set_barcode.sql` takes away: a barcode is saved with its product.
- `0058_predeploy_hardening.sql`: the trigger `divisions_reward_program` (and a backfill; dropped by 0151, ADR-135), so every division has its `reward_programs` row and saving the programme works on a new database; column grants in place of table grants that hide `offering_prices.created_by` (anon, authenticated) and `orders.assisted_by_staff_id`, `order_events.actor_id`, `payments.collected_by_staff_id` (authenticated), because a staff id is half of a staff login address; the job `purge_cron_history`; the index `notification_outbox_pending_idx`.
- `0059_lockout_and_retention.sql`: `private.login_throttled` rewritten with the known-address rule (§6) and its index; `private.purge_old_records()` and its daily job.
- `0060_tax_admin.sql`: `private.tax_location_id()`, `private.require_tax_admin()`, `api.tax_rates_admin()`, `api.set_tax_rate(…)` (§10).
- `0087_import_and_tax_categories.sql`: `tax_categories.archived_at`, the live-name index and the offering trigger; `api.create_tax_category`, `api.rename_tax_category`, `api.delete_tax_category`; `api.tax_rates_admin()` with product counts; `api.import_products`. `0088_import_tracks_stock.sql`: imported products always track stock (ADR-098).
- `0089_save_product_with_prices.sql`, `0090_codes_in_use_and_shared_prices.sql`: `api.save_product_and_offering`; `product_variants.codes_held` with its trigger and the unique indexes over codes in use; `private.save_variants` lets go of old names and codes first (ADR-099, ADR-100). pgTAP `44` and `45`.
- `0091_store_shop_photos.sql`: `categories.image_path`, `private.can_write_category_image` and the `categories/` storage policies, `api.set_category_image`; `product_images.in_gallery`, `private.gallery_limit()`, `api.add_product_photo`, `api.remove_product_photo`. `0092_import_brand.sql`: `api.import_products` reads `brand` (ADR-101). pgTAP `46`.
- `0093_kitchen_auto_progress.sql` (ADR-103): `division_locations.auto_progress`; `fulfillment_groups.announce_at` and `unknown_at` (in `private.mutable_columns`, cleared on a change of status by the trigger `fulfillment_groups_auto_marks`); `private.group_pickup_at`, `private.customer_order_status`, `private.auto_step`, `private.auto_progress` and its cron job; `api.save_auto_progress(outlet, enabled)` (`settings.edit`, Kitchen only, audited `outlet.auto_progress_saved`); `api.resolve_unknown_order(group, 'collected' | 'no_show', version)` (`orders.cancel.after_accept`; audited `order.collected_later` or `order.not_collected`). Restated: `release_due_groups` (accepts at once at such an outlet), `expire_uncollected` (skips it), `queue_order_ready` (waits for `announce_at`), `customer_order_view` and `api.my_orders` (Preparing until `announce_at`), `group_json` (`unknown_at`, `announce_at`), `api.outlet_settings` (`auto_progress`) and `private.kds_board` (scheduled parts to the end of the fourth local day, in place of `kds_scheduled_lead_minutes`; at such an outlet a ready part stays until it is Unknown). `0094_resolve_unknown_cast.sql`: the same function with typed values (lint). `0095_unknown_managers_only.sql`: the trigger refuses a change of status of an Unknown part to Kitchen staff without `orders.cancel.after_accept`, displays and customers; `auto_progress` completes an Unknown part once a till payment is in. `0096_outlet_order_auto.sql`: `api.outlet_order` gives no `collect_by` at such an outlet and returns `auto_progress`. Test: `47_kitchen_auto_progress.test.sql` (46).
- `0061_staff_mfa_reset.sql`: `api.begin_staff_mfa_reset(…)` (§13).
- Seeds: tax rates and stock locations moved from `02_catalogue.sql` to `01_business.sql`.
- Tests: pgTAP `30_first_admin_hardening` (28), `31_lockout_and_retention` (15), `32_tax_admin` (43), `33_staff_mfa_reset` (19); `25_launch_readiness` checks column privileges and lists the new server-only functions.

**Implemented (2026-12-22, ADR-082):**
- `0062_roles_and_needed_access.sql`: `permissions.label` (required), `needs`, `apps`, `admin_only`, `is_live`; `roles.archived_at` and one live role per name; `private.with_needed_permissions`; `api.save_role`, `api.archive_role`, `api.staff_roles` (§13); `private.staff_access_json` ("What they can do", in `api.staff_member`); custom roles in `private.add_staff_role` and invitations; more permissions open `admin.kitchen` and `admin.store`.
- `0063_extra_permission_companions.sql`: `staff_permission_grants.added_with`, `private.staff_holds_at` (outlet by outlet), `private.add_companion_grants`, `api.extra_permission_needs`; revoking takes the companions along; `division_manager` loses `customers.create`.
- `0064_workspace_registry_pages.sql`: the registry block restated. `0065_role_descriptions.sql`: the ready-made roles in plain words. `0066_role_casts.sql`: two explicit casts for `db:lint`.
- Test: pgTAP `34_roles_and_needed_access` (60).

**Implemented (2026-12-22, ADR-083, M5.1):** `0067_customer_order_division.sql`: each order in `api.staff_customer` also carries `division_code`, so Admin links it to the right division's order page. Nothing else changed for the Store in Admin: `api.save_offering`, stock, orders, hours and promotions already work per division.

**Implemented (2026-12-22, ADR-084, M5.2):** `0068_low_stock_left.sql`: `sellable_items` gains `low_stock_left`, how many are left when a tracked item is at or under its low-stock line (`inventory_levels.low_stock_at`, 5 when unset), else null, through `private.low_stock_left(mode, inventory_location_id, variant_id)`. `inventory_levels` itself stays closed to visitors. Test: pgTAP `35_store_site` (11).

**Implemented (2026-12-22, ADR-085, M5.3):** `0069_joint_checkout_origin.sql` adds `landing` to `origin_app` and lets `private.order_context` accept it for online orders; `0070_joint_checkout_orders.sql` lets the `orders` table hold it (`orders_online_origin_check`; a new enum value cannot be used in the migration that adds it). Nothing else in the order core changed. Test: pgTAP `36_joint_checkout` (14).

**Implemented (2026-12-22, ADR-086):** `0071_staff_details.sql`: `staff_members.first_name` and `last_name`, `private.staff_details`, `api.save_staff_details` (replaces `api.update_staff_name`), details in `api.check_new_staff`, `api.create_staff_member` and `api.staff_member`. `0072_staff_details_casts.sql`: two explicit casts for `db:lint`. Test `38_staff_details` (35).

**Implemented (2026-12-22, ADR-087):** `0073_managers_use_the_till.sql`: `division_manager` gains the five `pos.*` permissions and `customers.create`; its description says so.

**Implemented (2026-12-22, ADR-088):** `0074_pos_order_units.sql`: the items of `private.pos_order_json` carry `unit` ("each", "lb").

**Implemented (2026-12-22, ADR-089):** `0075_weighed_stock.sql`: `api.stock_levels` lists variants sold by weight too, and `api.stock_activity` rows carry `unit`.

**Implemented (2026-12-24, ADR-080 addendum):** `0109_page_numbers.sql`: `page` and `total` on `api.audit_log` and `api.stock_activity`, `outlet_ids` on the second, `private.page_of(jsonb)`; `api.staff_customer` returns the last 500 orders instead of 50.

Because the order core calls the `route_print_jobs` stub from the start, printing ships in migration 12 with **no change to the order core's contract** (ADR-030).

## 18. Schema for site ownership and synchronization (ADR-044 to ADR-046; built in 0046)

> **Approved on 2026-12-20; built on 2026-12-21 in `0046_sync_ready_schema.sql` (milestone L2, ADR-076), before K1 production data exists.** The rest of Phase L follows K1. Design and reasoning: [OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md](OFFLINE_FIRST_AND_CLOUD_SYNCHRONIZATION_ARCHITECTURE.md) §5, §8, §9.

| Change | Purpose |
|---|---|
| `sites (id, location_id unique, code, status, min_version, last_contact_at)` and the `site_server` device kind | Site identity (§13.2 of the proposal) |
| `owner_site_id uuid null` on every table that sites can own (orders, groups, items, payments, inventory movements, devices, print jobs, operations records) and `origin` (`cloud` / `site`) | Single-writer ownership |
| `sync.ownership_rules (table_name, rule)` and the `private.assert_owner()` trigger on owned tables | Rejects changes made in a deployment that does not own the row (the replication role excepted) |
| UUIDv7 default for new primary keys | Collision-free ids created at the origin, sortable by time |
| `private.order_counters` partitioned by origin (site 1001–4999, cloud 5001–8999) | Unique `order_ref` without coordination (amends ADR-025) |
| `outlet_availability (division_location_id, offering_id, variant_id, is_available, reason, until)`, site-owned | Moves the 86 toggle out of the cloud-owned `offering_locations` |
| `catalogue_version` on orders | Lets the cloud check site prices against the catalogue the site had |
| `sync.outbox`, `sync.outbox_delivery`, `sync.inbox`, `sync.change_log`, `sync.cursor`, `sync.failures`, `sync.audit` | The synchronization engine (§8 of the proposal). `sync.requests` was never used and is gone since 0173 |
| `stock_allocations` (site-owned) and `allocation_reservations` (cloud-owned) | Online sales of tracked items (ADR-046) |
| `review_flags (entity, entity_id, kind, detail, resolved_by, resolved_at)` | Stale price, revoked permission, oversell and merge reviews |

Rules unchanged: no price, availability or stock column on `products` (ADR-005); immutable order snapshots; append-only ledgers; schema changes only through new migrations. **The same migrations run in the cloud and on every site.** Deployment-specific behaviour is a setting, not a schema fork.

**Implemented (2026-12-21, ADR-076, L2):** `0046_sync_ready_schema.sql`.
- **Ids:** `public.uuid_v7()` is the default of every single-column uuid primary key in `public` and `private`.
- **Deployment:** `private.deployment` (one row; `site_id` null = the cloud), read by `private.deployment_site_id()` and `private.deployment_origin()`. `public.sites (id, location_id unique, code, status, min_version, last_contact_at)`; device kind `site_server`.
- **Ownership:** `sync.ownership_rules` classifies every public table as `site`, `cloud`, `cloud_only` (`notification_outbox`, `payment_events`) or `local` (`inventory_levels`). Each `site` table has `owner_site_id` (FK → sites, null = the cloud), `origin` (`public.record_origin`), both defaulted from the deployment, an index on `owner_site_id`, and the row trigger `<table>_owner` (`private.assert_owner()`). Each `cloud` and `cloud_only` table has the statement trigger `<table>_cloud_owner` (`private.assert_cloud_owner()`). The bypass for the sync apply step is `private.sync_applying()` (`makola.sync_apply = on`, transaction-local). `fulfillment_groups.owner_site_id` is on the mutable-column allowlist (handover).
- **Numbers:** `private.daily_number(origin, k)` and `private.next_daily_number(location, business_date)`; `order_counters (location_id, business_date, origin, issued)`; `locations.first_daily_number` dropped. `api.place_order` (restated) uses them and `uuid_v7()` for the order id.
- **86:** `outlet_availability` (above); `offering_locations.is_available` and `unavailable_until` dropped; `private.offering_available(offering, outlet, variant)`; `sellable_items`, `api.set_offering_availability`, `private.restore_availability()` and `private.resolve_cart` restated.
- **Unused until later milestones:** `orders.catalogue_version`; `stock_allocations (site_id, offering_id, variant_id, quantity, valid_until)` (site), `allocation_reservations (allocation_id, order_item_id, quantity)` (cloud), `review_flags (site_id, entity, entity_id, kind, detail, resolved_by_staff_id, resolved_at, resolution)` (cloud); the `sync` tables `outbox`, `site_sequences`, `outbox_delivery`, `inbox`, `change_log`, `cursor`, `requests`, `failures`, `audit`, with RLS on and all access revoked from `anon` and `authenticated`.
- **Tests:** pgTAP `22_sync_ready` (56) and three rules in `00_schema_rules` (every public table has a rule; every site table has the columns and the row guard; every cloud table has the statement guard).

**Implemented (2026-12-25, ADR-133, L3–L5):** the engine, in migrations 0140–0146.

- **Rules:** `sync.ownership_rules.down` says what a site receives: `all`, `handover` (rows it holds) or `none` (`review_flags`, `payment_disputes`, `bank_deposits`, `allocation_reservations`, `profiles`, `notification_outbox`, `payment_events`, `inventory_levels`). `customers` became a site table with down `all`: a till may create one, and the cloud adopts it. `sites` gained `device_id`, `software_version`, `last_upload_at`, `last_pull_at` and `pulled_pos`.
- **Up:** the trigger `<table>_sync_up` (`sync.capture_up`) writes `sync.outbox` (numbered by `sync.outbox_seq`). `sync.pending_upload` and `sync.record_upload` (with `sync.outbox_delivery`) track delivery. `api.sync_ingest(p)` applies with `sync.apply_row`, checks `sync.ingest_verdict` (0153, ADR-137: the stored row must be the site's, the location named and its own, append-only rows never changed or removed, a row that never changes counted once, emails only to its own orders' contacts; `sync.outbox_verdict`), and runs `sync.after_ingest` (stock levels, oversell flags, display signals, emails). A rejected event can be sent again (0145, `api.site_retry_uploads`).
- **Down:** the trigger `<table>_sync_down` (`sync.capture_down`) writes `sync.change_log` per site (`sync.down_sites`; the cloud's stock movements at a site's stock rooms included since 0143), numbered at pull time by `sync.position`. `api.sync_hello`, `api.sync_pull` and `api.sync_staff_auth` are for the `site_server` device (`private.require_site`). `api.sync_staff_auth` returns `private.staff_auth_rows(location)`: the location's active staff (`private.site_staff_users`), never a holder of `staff.manage`, tokens blanked, verified factors only (0153, ADR-137). The site applies with `sync.apply_entries` and `sync.apply_staff_auth` (replica role only), then `sync.after_apply` (`sync.applied_movements` keeps stock counted once).
- **Requests (0173, ADR-157):** `site_requests (site_id, location_id, division_location_id, kind, order_id, fulfillment_group_id, args, staff_id, permissions)` and `site_request_results (request_id, site_id, ok, error)`: both site tables, never changed, no direct access. A row without an owner is asked of the shop; a shop asks only `pause_online`, `resume_online` and `set_pin`. `sync.run_request` carries one out as the person who asked (`makola.request_id`) and writes the answer. `api.request_shop_change`, `api.site_request`, `api.order_requests`; `api.pause_online_ordering` and `api.resume_online_ordering` ask when called at a shop.
- **Out of touch (0173):** `private.site_out_of_touch()` (72 hours since the last full sync) takes the `requires_mfa` permissions out of `private.my_grants`.
- **Flags (0173):** `sync.after_ingest` adds `stale_price` and `permission_revoked`; `api.site_flags`, `api.resolve_site_flags`.
- **Files (0173):** `sync.picture_paths()`, `sync.files_to_send(limit)` and `sync.sent_files` are the agent's lists. Storage policies: `sync_agent_files_read` (at the shop, by the agent's own key) and `site_files_insert` (online, by the server's device token, for its own location).
- **Side effects run once:** `sync.guard_triggers()` adds `WHEN (NOT private.sync_applying())` to every trigger on a synced table. **Every migration that adds such a trigger ends with `select sync.guard_triggers();`.**
- **Handover:** the deferred constraint triggers `orders_hand_over` and `fulfillment_groups_hand_over` call `sync.hand_over_order`. `orders_site_location` (`sync.check_order_location`) refuses till orders at an active site's location in the cloud, pauses online orders after 2 minutes without contact, and at a site refuses another location (0146).
- **Sites:**
  - `sync.seed_site` (first sync and resync); `api.create_site`, `api.set_site_status` and `api.list_sites` (`devices.manage`; `create_site` also the platform admin, 0160, ADR-145);
  - on the server: `sync.prepare_fresh_site` (keeps the reference rows the migrations made, in `sync.fresh_site_rows`, 0144), `sync.become_site` (counts stock from the ledger, 0143), `sync.agent_state` and `api.site_sync_status`;
  - `private.my_grants` narrows to the site's location on a site (0146).
- **Tests:** pgTAP `73_sync_engine` (49); `22_sync_ready` updated (the sync tables are now 13).

## 19. Assets and maintenance (ADR-108; built in 0097)

> Stage A1 (the register) built on 2026-12-23 in `0097_assets.sql`, A2 (service) on 2026-12-24 in `0098_asset_service.sql`, A3 (room checks, ADR-128) on 2026-12-24 in `0136_room_checks.sql`. The tables for A2 and A3 (room checks) were created in 0097, so 0098 and 0099 add functions, not tables. Specification: [BUSINESS_OPERATIONS_AND_PROCUREMENT_ARCHITECTURE.md §4](BUSINESS_OPERATIONS_AND_PROCUREMENT_ARCHITECTURE.md).

**Enums:** `asset_status` (`in_use`, `in_storage`, `in_repair`, `out_of_service`, `retired`), `asset_condition` (`new`, `good`, `fair`, `poor`), `asset_retirement` (`sold`, `donated`, `scrapped`, `lost`, `stolen`), `maintenance_kind` (`repair`, `service`), `service_interval` (`day`, `week`, `month`, `year`), `asset_check_state` (`open`, `finished`, `given_up`), `asset_file_kind` (`receipt`, `invoice`, `warranty`, `manual`, `photo`, `other`).

**Cloud-owned** (business-wide, switched off and never deleted):
- `places (id, location_id, name, is_active)`: a location's rooms and areas. A name is unique per location, ignoring case.
- `asset_categories (id, name, useful_life_months, residual_percent, is_active)`: eight seeded with useful lives.
- `suppliers` (§9).

**Site-owned** (`owner_site_id`, `origin`, `assert_owner`; `DELETE` refused on every one):
- `assets (id, location_id, tag, name, category_id, quantity, make, model, serial_number, power, status, condition, notes, photo_path, place_id, division_id, assigned_staff_id, supplier_id, bought_on, price_cents, warranty_until, useful_life_months, split_from, retired_on, retired_how, retired_reason, received_cents, version)`.
  - `tag` is `A-0001` onward from `private.asset_tag_seq`, unique, never reused, possibly with gaps.
  - `price_cents` is per piece.
  - `version` is the optimistic lock for edits.
  - The retirement columns are set together, or not at all.
- `asset_moves (id, asset_id, moved_at, moved_by, quantity, from_* and to_* location, place, division and staff, split_to, check_id, note)`: append-only; updates are refused too. The first row is where the asset started. A split writes one row on the old entry, with `split_to` naming the new entry, and one on the new entry.
- `maintenance_plans (id, asset_id, name, every_count, every_unit, next_due, supplier_id, is_active, version)`: A2.
- `maintenance_records (id, asset_id, kind, plan_id, done_on, work, supplier_id, done_by, cost_cents, plan_due_before, plan_due_after, removed_at/by/reason, version)`: A2. Taking a record back restores `plan_due_before`.
- `asset_checks (id, location_id, place_id, state, started_by/at, finished_by/at)`, `asset_check_lines (check_id, asset_id, expected, found, by_hand, found_by, found_at, listed_place_id, moved_here)`, `asset_check_codes (check_id, code, seen_at)` (labels scanned that match no asset) and `asset_check_scans (check_id, scan_key, result)`: A3. A scan sent again after a lost connection counts once: the second send returns the first result, keyed by `scan_key`.
- `asset_files (id, asset_id, maintenance_id, kind, title, storage_path, content_type, bytes, shows_cost, added_by/at, removed_at/by/reason)`: papers in the private bucket `asset-files`. `shows_cost` is set for receipts and invoices.

**Access:** no asset table is granted to `anon` or `authenticated` (they are in pgTAP 25's api-only list). Everything goes through security-definer functions that check `assets.*` permissions at the asset's location:
- **Reads:** `api.asset_setup`, `api.asset_list` (filters, search, sort and pages, all in SQL), `api.asset`, `api.asset_history`, `api.find_asset` (a label or tag).
- **Writes:** `api.save_asset`, `api.move_asset`, `api.retire_asset`, `api.bring_back_asset`, `api.set_asset_photo`, `api.add_asset_file`, `api.remove_asset_file`, `api.save_place`, `api.save_asset_category`, `api.save_supplier`, `api.delete_supplier` (0131). Deletes while unused (0135, ADR-129): `api.delete_asset` (`assets.retire`; never moved, split, serviced, given papers or listed by a room check; its plans go with it), `api.delete_maintenance_plan` (no service under it), `api.delete_place` (no asset ever kept there, no room check), `api.delete_asset_category` (no asset, retired ones too); each refuses with `MAKOLA_IN_USE` and audits. The tables' no-delete triggers (`private.reject_unchecked_delete`) pass only the row named in the transaction-local `makola.delete_checked`; `asset_moves` stays append-only, deleted only with its asset. Exports: `api.note_export` (0132, ADR-126 §3) writes `export.<list>` (rows, filters) after checking the list's own permission; any staff member may call it for the lists they read.
- **Room checks (0136, ADR-128):** reads `api.asset_check(id)` (the check, its lines with where each was listed, the unknown labels, and `can_check` / `can_move`) and `api.asset_checks(location_id)` (open checks, and the last 50 that ended, with counts). Writes `api.start_asset_check(place_id)` (joins the place's open check, or snapshots its assets that are not retired), `api.scan_asset_check({check_id, scan_key, code | asset_id + by_hand})` (one piece per scan; a repeated `scan_key` returns its first answer, even after the end), `api.count_asset_check({check_id, asset_id, found})`, `api.move_into_asset_check({check_id, asset_id, version})` (through `api.move_asset` with `check_id`) and `api.end_asset_check({id, how: finished | given_up})`. Helpers `private.asset_check_for`, `private.asset_check_counts` (listed, found, missing, missing pieces, extra, unknown) and `private.asset_check_head`. Taking part needs `assets.check`, moving in `assets.move`, looking `assets.view`.
- **Service (0098):** `api.save_maintenance_plan`, `api.log_maintenance` (with an optional new status and the asset's version), `api.correct_maintenance`, `api.take_back_maintenance` and `api.maintenance_list` (due, repair, log, plans). Helpers: `private.service_after(day, count, unit)` (the next due day), `private.location_plans(location, words)`, and `private.plan_facts` / `private.maintenance_facts` for the audit log. `api.asset` and `api.asset_list` are restated: the asset gets `records` (its latest ten repairs and services with what correcting one needs) and `records_total`; list rows get make, model, the day bought, the supplier and, with costs, `costs` (price, paid, useful life, estimated value).
- **Plan days:** a service under a plan writes `plan_due_before` and `plan_due_after` when it set the plan's day (only the latest service of a plan does). Correcting its day moves the plan with it. Taking it back puts the plan as if it had never been logged: an interval after the latest service of the plan that still stands, otherwise the day before these services, following `plan_due_before` back past every one taken back.
- **Costs:** without `assets.costs`, every read leaves out prices, values, repair costs and amounts received. The history strips `costs` from audit rows.
- **Value:** `private.asset_value` gives the straight-line estimate in whole months.
- **Storage policies** on `asset-files`:
  - Reading needs `assets.view` at the asset's location, plus `assets.costs` for a paper with `shows_cost`.
  - Uploading needs `assets.edit` for an asset that is not retired.

**Tests:** pgTAP `48_assets_register` (70), `49_asset_service` (54), `00_schema_rules`, `06_staff_identity`, `25_launch_readiness`.

## 20. Finance: deposits (ADR-113; built in 0114)

The admin's only: every function checks `finance.manage` (admin_only, with the authenticator code) through `private.require_finance`.

- **`bank_deposits (id, location_id, method, covers_from, covers_to, deposited_on, amount_cents, reference, note, recorded_by, created_at, voided_at, voided_by, void_reason)`**: money taken to the bank for one way of paying (`cash`, `card_present`, `check`, `direct_pay`, `ebt_snap`) and a run of the location's days. Cloud-owned (statement guard), never deleted; a mistake is voided with a reason. An exclusion constraint (`btree_gist`) keeps two live deposits of one way of paying from sharing a day.
- **Takings** are worked out, never stored: `private.daily_takings(location, from, to)` gives, per local day and way of paying, payments that went through less refunds paid back on those payments; `private.takings` sums a run of days. Index `payments_takings_idx (method, succeeded_at) where status = 'succeeded'`.
- **Reads:** `api.finance_payouts` (per way of paying, what waits and since when; the deposits, newest first, each with what was taken on its days now; filter and pages), `api.deposit_preview` (the takings of chosen days and the deposit in the way, or the days to suggest).
- **Writes:** `api.record_deposit`, `api.void_deposit`; both audited (`finance.deposit_recorded`, `finance.deposit_voided`).

**Tests:** pgTAP `56_bank_deposits` (41), `00_schema_rules`, `25_launch_readiness`.

**Refunds (ADR-114; built in 0119, 0121, 0122).**

- **`refunds`** gains `method` (how the money went back; required exactly when `provider = 'counter'`, one of the five counter ways) and `replaces_refund_id` (unique; the refused Stripe refund a counter refund replaces). `provider` is `stripe` or `counter`; a counter refund is `succeeded` (or `canceled`) and always names who recorded it (`requested_by_staff_id`, whatever its kind). `order_item_removal_id` is unique among refunds not cancelled (plus a plain index for its foreign key).
- **`private.order_due_cents`** leaves out refunds of kind `staff`: a refund staff chose to give is not due again. **`private.daily_takings`** counts a refund against `coalesce(refunds.method, payments.method)`.
- **Reads:** `api.finance_refunds` (the overview, then the refunds filtered by state `attention|open|done|canceled` and way `online|counter`, with pages), `api.counter_refund_order` (an order by reference or number, its counter payments with what each still holds, its online card total and its parts). `private.refund_state`, `private.refund_row`.
- **Writes:** `api.record_counter_refund` (one counter payment; the same way or cash, EBT SNAP only to the card; up to what the payment holds; a reason; the authenticator code), `api.settle_refund` (a refused Stripe refund given back in cash, direct pay or by check; refused while the payment has an open chargeback, 0160, ADR-145), `api.retry_refund` (a Stripe refund not answered, tried again at once). Audited `finance.refund_recorded`, `finance.refund_settled`, `finance.refund_retried`.

**Tests:** pgTAP `57_counter_refunds` (46).

**Transactions (ADR-116; built in 0123).** `api.finance_transactions(p {location_id, from, to, type payment|refund, method, division, staff_id, page, per_page, all})`: payments `succeeded` (not `pay_at_pickup`) at `succeeded_at` and refunds `succeeded` at `settled_at` (on `coalesce(refunds.method, payments.method)`, amount negative) for the location's local days (default today; at most 367); filtered by way, division (an order with a part of it), person (`collected_by_staff_id` / `requested_by_staff_id`); the summary (payments, refunds, net) keeps every filter but the type; rows with order, first part, divisions, channel, local time, who, reason and reference; pages (`private.page_of`) or `all` (the newest 10,000, `truncated`); the location's divisions and everyone who ever took or gave back money there. Index `payments_succeeded_idx (succeeded_at) where status = 'succeeded'`. Nothing stored. **Search (ADR-117, 0125):** `q` matches the movement's reference or reason, the order's number (`#` dropped) or reference, or the person's name, case ignored; `%`, `_` and `\` are removed from it.

**Tests:** pgTAP `59_finance_transactions` (36).

**Overview (ADR-117; built in 0124).** `api.finance_overview(p {location_id})`: `today_summary` and `month_summary` (the summary of `api.finance_transactions` for today and this month), `days` (the last 14 local days: date, net, payments), `methods` (this month by way: taken, given back, net), `waiting` (`api.finance_payouts`' ways), `refunds` (`api.finance_refunds`' overview) and `deposits` (the 5 latest live, with what they were set against). It calls the pages' functions, so it says what they say. Nothing stored.

**Tests:** pgTAP `60_finance_overview` (14).
