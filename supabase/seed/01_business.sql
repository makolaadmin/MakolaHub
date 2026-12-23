-- The business: settings, the location, the two divisions and their outlets, opening
-- hours, the prep station, tax rates and stock locations (DATABASE_DESIGN §17).
-- Local development and staging load it as a seed. Production loads this one file
-- once, by hand, at the Kitchen launch (DOMAIN_AND_ENVIRONMENT_SETUP §7); no order can
-- be placed without these rows. Fixed ids keep tests and local links stable. Run
-- twice, it fails on the first row and changes nothing.
begin;

insert into public.platform_settings (brand_name, support_email)
values ('Makola', null);

-- Q-08: street suffix unconfirmed; the landing page's value is used until then.
insert into public.locations (
  id, code, name, address_line1, city, region, postal_code, country,
  timezone, phone_e164, order_prefix, require_registered_pos_terminal
) values (
  '00000000-0000-4000-8000-000000000001', 'houston-bellfort', 'West Bellfort',
  '9051 West Bellfort Ave', 'Houston', 'TX', '77031', 'US',
  'America/Chicago', '+17139954343', 'MK', true
);

insert into public.divisions (id, code, name, short_label, is_active) values
  ('00000000-0000-4000-8000-0000000000d1', 'kitchen', 'Makola Kitchen', 'K', true),
  ('00000000-0000-4000-8000-0000000000d2', 'store',   'Makola Store',   'S', true);

-- Outlets. Kitchen: online on, POS on, pickup at the counter.
-- Store: operating, online off until Phase 5 (ADR-033), POS on (Q-14, answered 2026-12-21: the
-- counter sells Store items from the start), handed over at the counter, or collected later on a
-- phone order (ADR-094).
insert into public.division_locations (
  id, division_id, location_id, online_ordering_enabled, pos_enabled,
  pickup_enabled, delivery_enabled, prep_minutes_min, prep_minutes_max,
  auto_accept_online, auto_accept_pos, allowed_pos_methods
) values
  ('00000000-0000-4000-8000-00000000a0c1', '00000000-0000-4000-8000-0000000000d1',
   '00000000-0000-4000-8000-000000000001', true, true, true, false, 15, 30, false, true, '{pickup}'),
  ('00000000-0000-4000-8000-00000000a0c2', '00000000-0000-4000-8000-0000000000d2',
   '00000000-0000-4000-8000-000000000001', false, true, true, false, 5, 10, false, true, '{pickup,counter_handover}');

-- Store hours from the landing page: Monday to Saturday 9:00–21:00, Sunday 11:00–21:00.
-- The Kitchen uses the same hours until the owner sets its own (M3.1).
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select dl.id, d.weekday, case when d.weekday = 0 then '11:00'::time else '09:00'::time end, '21:00'::time
from public.division_locations dl
cross join generate_series(0, 6) as d(weekday);

-- One default prep station for the Kitchen outlet (K1 uses only this one).
insert into public.prep_stations (division_location_id, code, name, is_default, sort_order)
values ('00000000-0000-4000-8000-00000000a0c1', 'main', 'Main kitchen', true, 0);

-- Tax rates (Q-04, launch gate G-1): 8.25% on prepared food and general merchandise,
-- none on exempt groceries. The owner confirmed 8.25% on prepared food (Houston:
-- Texas 6.25% + city 1% + METRO 1%) on 2026-12-22. The Store's categories stay
-- unconfirmed until the Store opens. Rates are changed and confirmed afterwards in
-- Admin → Location → Business → Sales tax. Without a rate for an item's tax category, orders
-- for it are refused.
insert into public.tax_rates (location_id, tax_category_id, rate_bps, effective, is_confirmed, note)
select '00000000-0000-4000-8000-000000000001', tc.id,
       case tc.code when 'prepared_food' then 825 when 'general_merchandise' then 825 else 0 end,
       tstzrange('2026-01-01', null),
       tc.code = 'prepared_food',
       case when tc.code = 'prepared_food' then 'Confirmed by the owner, 2026-12-22 (Q-04)'
            else 'Placeholder pending confirmation before the Store opens (Q-04)' end
from public.tax_categories tc;

-- One default stock location per outlet.
insert into public.inventory_locations (id, division_location_id, code, name, is_default) values
  ('00000000-0000-4000-8000-0000000001c1', '00000000-0000-4000-8000-00000000a0c1', 'kitchen_store', 'Kitchen stores', true),
  ('00000000-0000-4000-8000-0000000001c2', '00000000-0000-4000-8000-00000000a0c2', 'shelf', 'Store shelf', true);

commit;
