-- 0132: every Export is written to the audit log (ADR-126 §3, closes R-138).
--
-- A list taken away as a file (a customer list holds names, emails and phone numbers) left no
-- trace of who took it or when. The app now calls api.note_export before it hands over any file:
-- which list, how many rows and the filters it used. The caller must be able to read that list
-- (the same permission its page needs), so nobody can write entries for lists they cannot see.
-- An entry that cannot be written stops the export.

create function api.note_export(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_list text := private.jtext(p, 'list', 20);
  v_rows integer := private.jint(p, 'rows');
  v_filters jsonb := coalesce(p -> 'filters', '{}'::jsonb);
  v_allowed boolean;
begin
  perform private.assert_keys(p, array['list', 'rows', 'filters'], 'an export');
  if private.my_staff_id() is null then
    raise exception 'MAKOLA_FORBIDDEN: exports are for staff' using errcode = 'P0001';
  end if;
  if v_rows is null or v_rows < 0 or v_rows > 1000000 then
    raise exception 'MAKOLA_INVALID_INPUT: rows: give the number of rows' using errcode = 'P0001';
  end if;
  -- A small object of plain values: the filters as the page shows them.
  if jsonb_typeof(v_filters) <> 'object' or length(v_filters::text) > 2000
     or exists (select 1 from jsonb_each(v_filters) f where jsonb_typeof(f.value) in ('object', 'array')) then
    raise exception 'MAKOLA_INVALID_INPUT: filters: a few plain values' using errcode = 'P0001';
  end if;
  v_allowed := case v_list
    when 'products' then cardinality(private.my_outlets('catalogue.view')) > 0
    when 'stock' then cardinality(private.my_outlets('inventory.view')) > 0
    when 'customers' then cardinality(private.my_outlets('customers.manage')) > 0
    when 'orders' then cardinality(private.my_outlets('orders.view')) > 0
    when 'assets' then cardinality(private.my_locations('assets.view')) > 0
    when 'transactions' then private.has_platform_permission('finance.manage')
    when 'reports' then cardinality(private.my_outlets('reports.view')) > 0
  end;
  if v_allowed is null then
    raise exception 'MAKOLA_INVALID_INPUT: list: there is no such list' using errcode = 'P0001';
  end if;
  if not v_allowed then
    raise exception 'MAKOLA_FORBIDDEN: this list is not yours to export' using errcode = 'P0001';
  end if;
  perform private.audit('export.' || v_list, 'export', null, null,
                        jsonb_build_object('rows', v_rows, 'filters', v_filters), null, null);
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function api.note_export(jsonb) from public, anon;
grant execute on function api.note_export(jsonb) to authenticated;
