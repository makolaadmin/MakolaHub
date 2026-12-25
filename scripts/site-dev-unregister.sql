-- Development only (scripts/site-dev.mjs unregister): removes the test location that
-- site-dev-register.sql made, its site, and every row at it (orders included), so the
-- main database is back to the seeded business (pgTAP 01 counts one location).
-- Runs as the database owner in replica mode: no triggers, so no audit and no
-- foreign-key checks; it deletes by column name across every table. Never run in
-- staging or production.
\set ON_ERROR_STOP on
begin;
set local session_replication_role = replica;

do $$
declare
  v_dst uuid := '00000000-0000-4000-8000-0000000005e1';
  v_site uuid := (select id from public.sites where location_id = v_dst);
  v_ids uuid[];
  v_col text;
  v_n bigint;
  r record;
  -- Each column, and the rows of the parent table whose ids it points at.
  v_keys text[][] := array[
    ['location_id', 'public.locations'],
    ['division_location_id', 'public.division_locations'],
    ['inventory_location_id', 'public.inventory_locations'],
    ['order_id', 'public.orders'],
    ['fulfillment_group_id', 'public.fulfillment_groups'],
    ['order_item_id', 'public.order_items'],
    ['payment_id', 'public.payments'],
    ['device_id', 'public.devices'],
    ['site_id', 'public.sites'],
    ['owner_site_id', 'public.sites']];
begin
  if not exists (select 1 from public.locations where id = v_dst) then
    raise notice 'site-dev: no test location';
    return;
  end if;
  create temp table doomed (tbl text, id uuid, primary key (tbl, id)) on commit drop;
  insert into doomed values ('public.locations', v_dst);
  if v_site is not null then
    insert into doomed values ('public.sites', v_site);
  end if;

  -- Collect every row that points at something doomed, until nothing new turns up.
  loop
    v_n := (select count(*) from doomed);
    for i in 1 .. array_length(v_keys, 1) loop
      v_col := v_keys[i][1];
      select array_agg(id) into v_ids from doomed where tbl = v_keys[i][2];
      continue when v_ids is null;
      for r in
        select c.table_schema, c.table_name, exists (
                 select 1 from information_schema.columns k
                 where k.table_schema = c.table_schema and k.table_name = c.table_name and k.column_name = 'id'
                   and k.data_type = 'uuid') as has_id
        from information_schema.columns c
        join information_schema.tables t
          on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
        where c.table_schema in ('public', 'sync', 'private') and c.column_name = v_col and c.data_type = 'uuid'
      loop
        if r.has_id then
          execute format(
            'insert into doomed select %L, id from %I.%I where %I = any ($1) on conflict do nothing',
            r.table_schema || '.' || r.table_name, r.table_schema, r.table_name, v_col) using v_ids;
        end if;
      end loop;
    end loop;
    exit when (select count(*) from doomed) = v_n;
  end loop;

  -- Delete rows that point at doomed rows (tables without their own id included), then the rows.
  for i in 1 .. array_length(v_keys, 1) loop
    v_col := v_keys[i][1];
    select array_agg(id) into v_ids from doomed where tbl = v_keys[i][2];
    continue when v_ids is null;
    for r in
      select c.table_schema, c.table_name from information_schema.columns c
      join information_schema.tables t
        on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
      where c.table_schema in ('public', 'sync', 'private') and c.column_name = v_col and c.data_type = 'uuid'
    loop
      execute format('delete from %I.%I where %I = any ($1)', r.table_schema, r.table_name, v_col) using v_ids;
    end loop;
  end loop;
  for r in select tbl, array_agg(id) as ids from doomed group by tbl loop
    execute format('delete from %s where id = any ($1)', r.tbl) using r.ids;
  end loop;
  delete from private.device_pairing_codes where device_id not in (select id from public.devices);
  raise notice 'site-dev: removed the test location (% rows found)', (select count(*) from doomed);
end;
$$;

commit;
