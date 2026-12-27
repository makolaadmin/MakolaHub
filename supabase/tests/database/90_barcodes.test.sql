-- Product codes at the till (0169, ADR-153).
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

select is(position('''code'', v.sku' in pg_get_functiondef('api.pos_catalogue(uuid)'::regprocedure)) > 0, true,
          'the till''s list carries each size''s product code');
select hasnt_function('api'::name, 'set_barcode'::name, 'a barcode is saved with its product, nowhere else (0170)');

select * from finish();
rollback;
