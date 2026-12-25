-- 0131: deleting a supplier that was never used (ADR-126).
--
-- A supplier added by mistake (a typo, a duplicate) could only be switched off, so it stayed in the
-- list for good. A supplier no row points at has no history to keep, so it may now be deleted.
-- A supplier any delivery, stock change, purchase order, asset, maintenance plan or service record
-- names still cannot be deleted: it is switched off instead, as before.
--
-- The no-delete trigger stays on public.suppliers. It now lets one row through when api.delete_supplier
-- has checked it and marked it in a transaction-local setting; every other delete is still refused.

create function private.reject_supplier_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('makola.delete_supplier', true) = old.id::text then
    return old;
  end if;
  raise exception 'MAKOLA_IMMUTABLE: % rows are never deleted (retire, stop or take back instead)', tg_table_name
    using errcode = 'P0001';
end;
$$;
revoke all on function private.reject_supplier_delete() from public, anon, authenticated;

drop trigger suppliers_no_delete on public.suppliers;
create trigger suppliers_no_delete before delete on public.suppliers
  for each row execute function private.reject_supplier_delete();

create function api.delete_supplier(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := private.juuid(p, 'id');
  v public.suppliers;
begin
  perform private.assert_keys(p, array['id'], 'deleting a supplier');
  if not private.can_edit_suppliers() then
    raise exception 'MAKOLA_FORBIDDEN: this needs assets.edit or inventory.receive' using errcode = 'P0001';
  end if;
  if v_id is null then
    raise exception 'MAKOLA_INVALID_INPUT: id: name the supplier' using errcode = 'P0001';
  end if;
  select * into v from public.suppliers where id = v_id for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: there is no such supplier' using errcode = 'P0001';
  end if;
  -- The row lock above keeps a new delivery or order from naming the supplier while this runs:
  -- their foreign keys take a share lock on it.
  if exists (select 1 from public.stock_deliveries where supplier_id = v_id)
     or exists (select 1 from public.purchase_orders where supplier_id = v_id)
     or exists (select 1 from public.inventory_movements where supplier_id = v_id)
     or exists (select 1 from public.assets where supplier_id = v_id)
     or exists (select 1 from public.maintenance_plans where supplier_id = v_id)
     or exists (select 1 from public.maintenance_records where supplier_id = v_id) then
    raise exception 'MAKOLA_IN_USE: this supplier has deliveries, orders or items, so it is kept; switch it off instead'
      using errcode = 'P0001';
  end if;
  perform set_config('makola.delete_supplier', v_id::text, true);
  delete from public.suppliers where id = v_id;
  perform set_config('makola.delete_supplier', '', true);
  perform private.audit('supplier.deleted', 'supplier', v.id, to_jsonb(v) - 'updated_at', null, null, null);
  return jsonb_build_object('id', v.id, 'name', v.name);
end;
$$;
revoke all on function api.delete_supplier(jsonb) from public, anon;
grant execute on function api.delete_supplier(jsonb) to authenticated;
