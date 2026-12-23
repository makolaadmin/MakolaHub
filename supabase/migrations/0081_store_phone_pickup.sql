-- Phone orders may include Store items, collected with the rest (owner, 2026-12-22; ADR-094).
-- The Store's till setting gains pickup beside the handover at the counter. A walk-in sale still
-- hands Store items over at once: the till chooses the method by the order type, and the database
-- already refuses a counter handover on a phone order. On a fresh database the seed says the same.
-- An outlet that changed the setting in Admin so that it no longer hands over is left alone.
update public.division_locations dl
set allowed_pos_methods = '{pickup,counter_handover}'
from public.divisions d
where d.id = dl.division_id and d.code = 'store' and dl.allowed_pos_methods = '{counter_handover}';
