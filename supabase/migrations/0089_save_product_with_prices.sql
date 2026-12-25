-- ADR-099: a product and its prices are saved in one transaction.
-- The editor called api.save_product and then api.save_offering. A size added to a product on sale
-- was committed by the first call without its price, so the commit-time check (an active offering
-- has a price for every size) always refused it, whatever price was typed.

create function api.save_product_and_offering(p_product jsonb, p_offering jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
begin
  if private.juuid(p_offering, 'id') is null or not exists (
    select 1 from public.division_offerings o
    where o.id = private.juuid(p_offering, 'id') and o.product_id = private.juuid(p_product, 'id')
  ) then
    raise exception 'MAKOLA_INVALID_INPUT: that is not this product''s offering' using errcode = 'P0001';
  end if;
  -- Each checks its own permission, exactly as when it is called alone.
  perform api.save_product(p_product);
  return api.save_offering(p_offering);
end;
$$;

comment on function api.save_product_and_offering(jsonb, jsonb) is
  'Saves an existing product and one division''s offering of it together, so a new size arrives with its price (ADR-099).';

revoke all on function api.save_product_and_offering(jsonb, jsonb) from public, anon;
grant execute on function api.save_product_and_offering(jsonb, jsonb) to authenticated;
