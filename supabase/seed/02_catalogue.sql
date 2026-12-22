-- Tax rates, inventory locations and a small demo catalogue for development
-- (DATABASE_DESIGN §17). Production gets tax rates and inventory locations at M1.9;
-- the demo catalogue is never loaded there.
begin;

-- Placeholder tax rates (Q-04): unconfirmed until the accountant signs off.
insert into public.tax_rates (location_id, tax_category_id, rate_bps, effective, is_confirmed, note)
select '00000000-0000-4000-8000-000000000001', tc.id,
       case tc.code when 'prepared_food' then 825 when 'general_merchandise' then 825 else 0 end,
       tstzrange('2026-01-01', null), false, 'Placeholder pending accountant confirmation (Q-04)'
from public.tax_categories tc;

-- One default stock location per outlet.
insert into public.inventory_locations (id, division_location_id, code, name, is_default) values
  ('00000000-0000-4000-8000-0000000001c1', '00000000-0000-4000-8000-00000000a0c1', 'kitchen_store', 'Kitchen stores', true),
  ('00000000-0000-4000-8000-0000000001c2', '00000000-0000-4000-8000-00000000a0c2', 'shelf', 'Store shelf', true);

-- ---------------------------------------------------------------------------
-- Demo catalogue
-- ---------------------------------------------------------------------------
insert into public.products (id, slug, name, description, kind, created_by_division_id) values
  ('00000000-0000-4000-8000-0000000b0001', 'jollof-rice', 'Jollof Rice',
   'Smoky tomato rice cooked the West African way.', 'prepared_food', '00000000-0000-4000-8000-0000000000d1'),
  ('00000000-0000-4000-8000-0000000b0002', 'bottled-water', 'Bottled Water',
   'Still water, 500 ml.', 'beverage', '00000000-0000-4000-8000-0000000000d1'),
  ('00000000-0000-4000-8000-0000000b0003', 'goat-meat', 'Goat Meat',
   'Fresh goat meat, cut to order.', 'fresh_produce', '00000000-0000-4000-8000-0000000000d2');

insert into public.product_variants (id, product_id, name, sold_by, unit_of_measure, quantity_step, is_default, sort_order) values
  ('00000000-0000-4000-8000-0000000c0011', '00000000-0000-4000-8000-0000000b0001', 'Regular', 'unit', 'each', 1, true, 0),
  ('00000000-0000-4000-8000-0000000c0012', '00000000-0000-4000-8000-0000000b0001', 'Large', 'unit', 'each', 1, false, 1),
  ('00000000-0000-4000-8000-0000000c0021', '00000000-0000-4000-8000-0000000b0002', 'Regular', 'unit', 'each', 1, true, 0),
  ('00000000-0000-4000-8000-0000000c0031', '00000000-0000-4000-8000-0000000b0003', 'Per lb', 'weight', 'lb', 0.01, true, 0);

insert into public.division_offerings (id, division_id, product_id, status, tax_category_id, inventory_mode, available_online, available_pos)
select v.id, v.division_id, v.product_id, 'active', tc.id, v.mode::public.inventory_mode, true, true
from (values
  ('00000000-0000-4000-8000-0000000d0001'::uuid, '00000000-0000-4000-8000-0000000000d1'::uuid,
   '00000000-0000-4000-8000-0000000b0001'::uuid, 'prepared_food', 'untracked'),
  ('00000000-0000-4000-8000-0000000d0002', '00000000-0000-4000-8000-0000000000d1',
   '00000000-0000-4000-8000-0000000b0002', 'prepared_food', 'untracked'),
  ('00000000-0000-4000-8000-0000000d0003', '00000000-0000-4000-8000-0000000000d2',
   '00000000-0000-4000-8000-0000000b0002', 'grocery_exempt', 'tracked'),
  ('00000000-0000-4000-8000-0000000d0004', '00000000-0000-4000-8000-0000000000d2',
   '00000000-0000-4000-8000-0000000b0003', 'grocery_exempt', 'tracked')
) as v(id, division_id, product_id, tax_code, mode)
join public.tax_categories tc on tc.code = v.tax_code;

-- The same water costs $1.50 at the Kitchen and $1.00 at the Store (ADR-005).
insert into public.offering_prices (offering_id, variant_id, price_cents, effective) values
  ('00000000-0000-4000-8000-0000000d0001', '00000000-0000-4000-8000-0000000c0011', 1299, tstzrange('2026-01-01', null)),
  ('00000000-0000-4000-8000-0000000d0001', '00000000-0000-4000-8000-0000000c0012', 1599, tstzrange('2026-01-01', null)),
  ('00000000-0000-4000-8000-0000000d0002', '00000000-0000-4000-8000-0000000c0021', 150, tstzrange('2026-01-01', null)),
  ('00000000-0000-4000-8000-0000000d0003', '00000000-0000-4000-8000-0000000c0021', 100, tstzrange('2026-01-01', null)),
  ('00000000-0000-4000-8000-0000000d0004', '00000000-0000-4000-8000-0000000c0031', 899, tstzrange('2026-01-01', null));

insert into public.kitchen_offering_settings (offering_id, prep_minutes, kitchen_name, requires_preparation) values
  ('00000000-0000-4000-8000-0000000d0001', 12, 'JOLLOF', true),
  ('00000000-0000-4000-8000-0000000d0002', null, 'WATER', false);

insert into public.categories (id, division_id, slug, name, sort_order) values
  ('00000000-0000-4000-8000-0000000e0001', '00000000-0000-4000-8000-0000000000d1', 'rice-dishes', 'Rice dishes', 0),
  ('00000000-0000-4000-8000-0000000e0002', '00000000-0000-4000-8000-0000000000d1', 'drinks', 'Drinks', 1),
  ('00000000-0000-4000-8000-0000000e0003', '00000000-0000-4000-8000-0000000000d2', 'meat-fish', 'Meat & fish', 0),
  ('00000000-0000-4000-8000-0000000e0004', '00000000-0000-4000-8000-0000000000d2', 'drinks', 'Drinks', 1);

insert into public.category_assignments (category_id, offering_id) values
  ('00000000-0000-4000-8000-0000000e0001', '00000000-0000-4000-8000-0000000d0001'),
  ('00000000-0000-4000-8000-0000000e0002', '00000000-0000-4000-8000-0000000d0002'),
  ('00000000-0000-4000-8000-0000000e0003', '00000000-0000-4000-8000-0000000d0004'),
  ('00000000-0000-4000-8000-0000000e0004', '00000000-0000-4000-8000-0000000d0003');

insert into public.modifier_groups (id, division_id, name, selection, min_select, max_select) values
  ('00000000-0000-4000-8000-0000000f0001', '00000000-0000-4000-8000-0000000000d1', 'Protein', 'single', 1, 1);
insert into public.modifier_options (group_id, name, kitchen_name, price_delta_cents, is_default, sort_order) values
  ('00000000-0000-4000-8000-0000000f0001', 'Chicken', 'CHKN', 0, true, 0),
  ('00000000-0000-4000-8000-0000000f0001', 'Beef', 'BEEF', 100, false, 1),
  ('00000000-0000-4000-8000-0000000f0001', 'Fish', 'FISH', 200, false, 2);
insert into public.offering_modifier_groups (offering_id, group_id) values
  ('00000000-0000-4000-8000-0000000d0001', '00000000-0000-4000-8000-0000000f0001');

-- Opening stock for the Store's tracked items.
select private.apply_movement('00000000-0000-4000-8000-0000000001c2', '00000000-0000-4000-8000-0000000c0021', 48, 'receipt');
select private.apply_movement('00000000-0000-4000-8000-0000000001c2', '00000000-0000-4000-8000-0000000c0031', 20.5, 'receipt');

-- ---------------------------------------------------------------------------
-- Demo storefront (ADR-049): more dishes and groceries with photos, so the
-- landing page and the product pages have something to show. The photo files
-- are uploaded to the product-images bucket from seed/images (config.jsonc).
-- ---------------------------------------------------------------------------
insert into public.products (id, slug, name, description, kind, created_by_division_id) values
  ('00000000-0000-4000-8000-0000000b0004', 'fried-rice', 'Fried Rice',
   'Nigerian-style fried rice with mixed vegetables, served with fried plantain.', 'prepared_food', '00000000-0000-4000-8000-0000000000d1'),
  ('00000000-0000-4000-8000-0000000b0005', 'coconut-rice', 'Coconut Rice',
   'Rice simmered in coconut milk, with peppered stew and plantain.', 'prepared_food', '00000000-0000-4000-8000-0000000000d1'),
  ('00000000-0000-4000-8000-0000000b0006', 'beef-stew', 'Beef Stew',
   'Slow-cooked beef in a rich tomato and pepper stew.', 'prepared_food', '00000000-0000-4000-8000-0000000000d1'),
  ('00000000-0000-4000-8000-0000000b0007', 'suya', 'Beef Suya',
   'Grilled beef skewers in a smoky peanut-pepper spice, with onions and peppers.', 'prepared_food', '00000000-0000-4000-8000-0000000000d1'),
  ('00000000-0000-4000-8000-0000000b0008', 'tom-brown', 'Evasda Tom Brown',
   'Roasted grain porridge mix, 500 g.', 'packaged_good', '00000000-0000-4000-8000-0000000000d2'),
  ('00000000-0000-4000-8000-0000000b0009', 'sweet-plantain-strips', 'Goya Sweet Plantain Strips',
   'Crunchy sweet plantain strips, 5 oz.', 'packaged_good', '00000000-0000-4000-8000-0000000000d2'),
  ('00000000-0000-4000-8000-0000000b000a', 'chin-chin', 'Peace Chin Chin',
   'Crunchy West African fried dough snack.', 'packaged_good', '00000000-0000-4000-8000-0000000000d2'),
  ('00000000-0000-4000-8000-0000000b000b', 'roasted-peanuts', 'African Blends Roasted Peanuts',
   'Lightly salted roasted peanuts.', 'packaged_good', '00000000-0000-4000-8000-0000000000d2');

insert into public.product_variants (id, product_id, name, sold_by, unit_of_measure, quantity_step, is_default, sort_order)
select ('00000000-0000-4000-8000-0000000c0' || v.n || '1')::uuid, ('00000000-0000-4000-8000-0000000b000' || v.p)::uuid,
       'Regular', 'unit', 'each', 1, true, 0
from (values ('04', '4'), ('05', '5'), ('06', '6'), ('07', '7'), ('08', '8'), ('09', '9'), ('0a', 'a'), ('0b', 'b')) as v(n, p);

insert into public.division_offerings (id, division_id, product_id, status, tax_category_id, inventory_mode, available_online, available_pos, is_featured, sort_order)
select ('00000000-0000-4000-8000-0000000d00' || v.n)::uuid, v.division_id::uuid, ('00000000-0000-4000-8000-0000000b000' || v.p)::uuid,
       'active', tc.id, v.mode::public.inventory_mode, true, true, v.featured, v.sort_order
from (values
  ('05', '4', '00000000-0000-4000-8000-0000000000d1', 'prepared_food', 'untracked', true, 1),
  ('06', '5', '00000000-0000-4000-8000-0000000000d1', 'prepared_food', 'untracked', false, 2),
  ('07', '6', '00000000-0000-4000-8000-0000000000d1', 'prepared_food', 'untracked', false, 3),
  ('08', '7', '00000000-0000-4000-8000-0000000000d1', 'prepared_food', 'untracked', true, 4),
  ('09', '8', '00000000-0000-4000-8000-0000000000d2', 'grocery_exempt', 'tracked', true, 1),
  ('0a', '9', '00000000-0000-4000-8000-0000000000d2', 'grocery_exempt', 'tracked', true, 2),
  ('0b', 'a', '00000000-0000-4000-8000-0000000000d2', 'grocery_exempt', 'tracked', false, 3),
  ('0c', 'b', '00000000-0000-4000-8000-0000000000d2', 'grocery_exempt', 'tracked', false, 4)
) as v(n, p, division_id, tax_code, mode, featured, sort_order)
join public.tax_categories tc on tc.code = v.tax_code;

update public.division_offerings set is_featured = true, sort_order = 0
where id = '00000000-0000-4000-8000-0000000d0001';

insert into public.offering_prices (offering_id, variant_id, price_cents, effective)
select ('00000000-0000-4000-8000-0000000d00' || v.o)::uuid, ('00000000-0000-4000-8000-0000000c0' || v.n || '1')::uuid,
       v.cents, tstzrange('2026-01-01', null)
from (values ('05', '04', 1299), ('06', '05', 1299), ('07', '06', 1499), ('08', '07', 1099),
             ('09', '08', 649), ('0a', '09', 249), ('0b', '0a', 399), ('0c', '0b', 449)) as v(o, n, cents);

insert into public.kitchen_offering_settings (offering_id, prep_minutes, kitchen_name, requires_preparation) values
  ('00000000-0000-4000-8000-0000000d0005', 12, 'FRIED RICE', true),
  ('00000000-0000-4000-8000-0000000d0006', 12, 'COCONUT', true),
  ('00000000-0000-4000-8000-0000000d0007', 10, 'STEW', true),
  ('00000000-0000-4000-8000-0000000d0008', 15, 'SUYA', true);

insert into public.categories (id, division_id, slug, name, sort_order) values
  ('00000000-0000-4000-8000-0000000e0005', '00000000-0000-4000-8000-0000000000d1', 'grills-stews', 'Grills & stews', 2),
  ('00000000-0000-4000-8000-0000000e0006', '00000000-0000-4000-8000-0000000000d2', 'pantry', 'African pantry', 2),
  ('00000000-0000-4000-8000-0000000e0007', '00000000-0000-4000-8000-0000000000d2', 'snacks', 'Snacks', 3);

insert into public.category_assignments (category_id, offering_id) values
  ('00000000-0000-4000-8000-0000000e0001', '00000000-0000-4000-8000-0000000d0005'),
  ('00000000-0000-4000-8000-0000000e0001', '00000000-0000-4000-8000-0000000d0006'),
  ('00000000-0000-4000-8000-0000000e0005', '00000000-0000-4000-8000-0000000d0007'),
  ('00000000-0000-4000-8000-0000000e0005', '00000000-0000-4000-8000-0000000d0008'),
  ('00000000-0000-4000-8000-0000000e0006', '00000000-0000-4000-8000-0000000d0009'),
  ('00000000-0000-4000-8000-0000000e0007', '00000000-0000-4000-8000-0000000d000a'),
  ('00000000-0000-4000-8000-0000000e0007', '00000000-0000-4000-8000-0000000d000b'),
  ('00000000-0000-4000-8000-0000000e0006', '00000000-0000-4000-8000-0000000d000c');

-- Photos: 900×900 WebP files in seed/images/product-images/products/{product_id}/.
insert into public.product_images (id, product_id, storage_path, alt_text, width, height)
select ('00000000-0000-4000-8000-0000000a100' || v.p)::uuid, ('00000000-0000-4000-8000-0000000b000' || v.p)::uuid,
       'products/00000000-0000-4000-8000-0000000b000' || v.p || '/00000000-0000-4000-8000-0000000a100' || v.p || '.webp',
       v.alt, 900, 900
from (values
  ('1', 'Jollof rice with peppered chicken and fried plantain'),
  ('4', 'Fried rice with stew and fried plantain'),
  ('5', 'Coconut rice with stew and fried plantain'),
  ('6', 'A bowl of beef stew'),
  ('7', 'Beef suya with sliced onions and peppers'),
  ('8', 'Two bags of Evasda Tom Brown'),
  ('9', 'A bag of Goya sweet plantain strips'),
  ('a', 'A bag of Peace chin chin'),
  ('b', 'Two bottles of African Blends roasted peanuts')
) as v(p, alt);

select private.apply_movement('00000000-0000-4000-8000-0000000001c2', ('00000000-0000-4000-8000-0000000c0' || n || '1')::uuid, 24, 'receipt')
from unnest(array['08', '09', '0a', '0b']) as n;

-- The Kitchen menu as the owner runs it (ADR-049): one category per dish family,
-- each with a Lucide icon name shown in the sidebar and on tiles without a photo.
update public.categories set slug = 'jollof-rice', name = 'Jollof Rice', icon = 'cooking-pot', sort_order = 0
where id = '00000000-0000-4000-8000-0000000e0001';
update public.categories set slug = 'beef', name = 'Beef', icon = 'beef', sort_order = 4
where id = '00000000-0000-4000-8000-0000000e0005';
update public.categories set icon = 'cup-soda', sort_order = 9
where id = '00000000-0000-4000-8000-0000000e0002';
insert into public.categories (id, division_id, slug, name, icon, sort_order)
select ('00000000-0000-4000-8000-0000000e00' || v.n)::uuid, '00000000-0000-4000-8000-0000000000d1', v.slug, v.name, v.icon, v.sort_order
from (values
  ('08', 'fried-rice', 'Fried Rice', 'cooking-pot', 1),
  ('09', 'waakye', 'Waakye', 'bean', 2),
  ('0a', 'chicken', 'Chicken', 'drumstick', 3),
  ('0b', 'goat-meat', 'Goat Meat', 'ham', 5),
  ('0c', 'fish', 'Fish', 'fish', 6),
  ('0d', 'soups', 'Soups', 'soup', 7),
  ('0e', 'sides', 'Sides', 'salad', 8),
  ('0f', 'family-meals', 'Family Meals', 'users', 10)
) as v(n, slug, name, icon, sort_order);

-- Fried and coconut rice move to Fried Rice; suya and beef stew stay under Beef.
update public.category_assignments set category_id = '00000000-0000-4000-8000-0000000e0008'
where category_id = '00000000-0000-4000-8000-0000000e0001'
  and offering_id in ('00000000-0000-4000-8000-0000000d0005', '00000000-0000-4000-8000-0000000d0006');

-- Dishes without photos yet: tiles show the category icon instead.
insert into public.products (id, slug, name, description, kind, created_by_division_id)
select ('00000000-0000-4000-8000-0000000b00' || v.n)::uuid, v.slug, v.name, v.description, 'prepared_food', '00000000-0000-4000-8000-0000000000d1'
from (values
  ('0c', 'jollof-rice-chicken', 'Jollof Rice + Chicken', 'Jollof rice with fried chicken and plantain.'),
  ('0d', 'fried-rice-chicken', 'Fried Rice + Chicken', 'Fried rice with fried chicken and plantain.'),
  ('0e', 'waakye-special', 'Waakye Special', 'Rice and beans with shito, gari, spaghetti, egg and fish.'),
  ('0f', 'beef-stew-rice', 'Beef Stew + Rice', 'Beef stew served with white rice.'),
  ('10', 'grilled-tilapia-jollof', 'Grilled Tilapia + Jollof', 'Whole grilled tilapia with jollof rice.'),
  ('11', 'pepper-chicken', 'Pepper Chicken', 'Fried chicken tossed in spicy pepper sauce.'),
  ('12', 'goat-meat-stew', 'Goat Meat Stew', 'Tender goat meat in tomato and pepper stew.'),
  ('13', 'goat-light-soup', 'Goat Light Soup', 'Spicy Ghanaian light soup with goat meat.'),
  ('14', 'sweet-fried-plantain', 'Sweet Fried Plantain', 'Ripe plantain, fried golden.'),
  ('15', 'chilled-sobolo', 'Chilled Sobolo', 'Hibiscus drink with ginger and spices.'),
  ('16', 'family-feast', 'Family Feast for 4', 'Jollof, fried rice, chicken, beef and plantain for four.')
) as v(n, slug, name, description);

insert into public.product_variants (id, product_id, name, sold_by, unit_of_measure, quantity_step, is_default, sort_order)
select ('00000000-0000-4000-8000-0000000c0' || v.n || '1')::uuid, ('00000000-0000-4000-8000-0000000b00' || v.n)::uuid,
       'Regular', 'unit', 'each', 1, true, 0
from unnest(array['0c', '0d', '0e', '0f', '10', '11', '12', '13', '14', '15', '16']) as v(n);

insert into public.division_offerings (id, division_id, product_id, status, tax_category_id, inventory_mode, available_online, available_pos, is_featured, sort_order)
select ('00000000-0000-4000-8000-0000000d00' || v.o)::uuid, '00000000-0000-4000-8000-0000000000d1'::uuid, ('00000000-0000-4000-8000-0000000b00' || v.n)::uuid,
       'active', tc.id, 'untracked', true, true, v.featured, v.sort_order
from (values
  ('0d', '0c', true, 10), ('0e', '0d', true, 11), ('0f', '0e', true, 12), ('10', '0f', true, 13),
  ('11', '10', true, 14), ('12', '11', false, 20), ('13', '12', false, 21), ('14', '13', false, 22),
  ('15', '14', false, 23), ('16', '15', false, 24), ('17', '16', false, 25)
) as v(o, n, featured, sort_order)
join public.tax_categories tc on tc.code = 'prepared_food';

insert into public.offering_prices (offering_id, variant_id, price_cents, effective)
select ('00000000-0000-4000-8000-0000000d00' || v.o)::uuid, ('00000000-0000-4000-8000-0000000c0' || v.n || '1')::uuid,
       v.cents, tstzrange('2026-01-01', null)
from (values ('0d', '0c', 1699), ('0e', '0d', 1599), ('0f', '0e', 1850), ('10', '0f', 1750), ('11', '10', 2199),
             ('12', '11', 1499), ('13', '12', 1999), ('14', '13', 1650), ('15', '14', 550), ('16', '15', 450),
             ('17', '16', 5999)) as v(o, n, cents);

insert into public.kitchen_offering_settings (offering_id, prep_minutes, kitchen_name, requires_preparation)
select ('00000000-0000-4000-8000-0000000d00' || v.o)::uuid, v.prep, v.ticket, v.prep is not null
from (values ('0d', 12, 'JOLLOF+CHKN'), ('0e', 12, 'FRIED+CHKN'), ('0f', 12, 'WAAKYE'), ('10', 10, 'STEW+RICE'),
             ('11', 20, 'TILAPIA'), ('12', 12, 'PEPPER CHKN'), ('13', 12, 'GOAT STEW'), ('14', 12, 'LIGHT SOUP'),
             ('15', 8, 'PLANTAIN'), ('16', null, 'SOBOLO'), ('17', 25, 'FAMILY')) as v(o, prep, ticket);

insert into public.category_assignments (category_id, offering_id)
select ('00000000-0000-4000-8000-0000000e00' || v.c)::uuid, ('00000000-0000-4000-8000-0000000d00' || v.o)::uuid
from (values ('01', '0d'), ('08', '0e'), ('09', '0f'), ('05', '10'), ('0c', '11'), ('0a', '12'), ('0b', '13'),
             ('0d', '14'), ('0e', '15'), ('02', '16'), ('0f', '17')) as v(c, o);

-- Demo only (ADR-049): the Store's catalogue is visible online so the landing page
-- and the store product pages can be built and tested. Production keeps the Store
-- offline until Phase 5 (ADR-033); online checkout does not exist yet anywhere.
update public.division_locations set online_ordering_enabled = true
where id = '00000000-0000-4000-8000-00000000a0c2';

commit;
