-- Business structure for local development (DATABASE_DESIGN §17).
-- Production receives the same rows once, at M1.9, after Q-08 (address) and
-- Q-14 (Store on the POS at P1) are answered. Fixed ids keep tests and local
-- links stable across resets.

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
-- counter sells Store items from the start), handed over at the counter.
insert into public.division_locations (
  id, division_id, location_id, online_ordering_enabled, pos_enabled,
  pickup_enabled, delivery_enabled, prep_minutes_min, prep_minutes_max,
  auto_accept_online, auto_accept_pos, allowed_pos_methods
) values
  ('00000000-0000-4000-8000-00000000a0c1', '00000000-0000-4000-8000-0000000000d1',
   '00000000-0000-4000-8000-000000000001', true, true, true, false, 15, 30, false, true, '{pickup}'),
  ('00000000-0000-4000-8000-00000000a0c2', '00000000-0000-4000-8000-0000000000d2',
   '00000000-0000-4000-8000-000000000001', false, true, true, false, 5, 10, false, true, '{counter_handover}');

-- Store hours from the landing page: Monday to Saturday 9:00–21:00, Sunday 11:00–21:00.
-- The Kitchen uses the same hours until the owner sets its own (M3.1).
insert into public.division_location_hours (division_location_id, weekday, opens_at, closes_at)
select dl.id, d.weekday, case when d.weekday = 0 then '11:00'::time else '09:00'::time end, '21:00'::time
from public.division_locations dl
cross join generate_series(0, 6) as d(weekday);

-- One default prep station for the Kitchen outlet (K1 uses only this one).
insert into public.prep_stations (division_location_id, code, name, is_default, sort_order)
values ('00000000-0000-4000-8000-00000000a0c1', 'main', 'Main kitchen', true, 0);
