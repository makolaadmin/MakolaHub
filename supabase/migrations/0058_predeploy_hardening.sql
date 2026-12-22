-- Pre-deployment audit (2026-12-22): four fixes found by applying every migration to
-- an empty database and reading the access matrix as an anonymous visitor.

-- ---------------------------------------------------------------------------
-- 1. Every division has its rewards programme row
-- ---------------------------------------------------------------------------
-- 0053 created the rows from the divisions that existed when it ran. On a new
-- database the divisions arrive later (the business rows), so there were none:
-- api.save_reward_program then changed nothing, and no points were ever earned.
create function private.create_reward_program()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.reward_programs (division_id) values (new.id) on conflict (division_id) do nothing;
  return new;
end;
$$;
revoke all on function private.create_reward_program() from public, anon, authenticated;

create trigger divisions_reward_program after insert on public.divisions
  for each row execute function private.create_reward_program();

insert into public.reward_programs (division_id)
select id from public.divisions
on conflict (division_id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Staff ids are not readable through the Data API
-- ---------------------------------------------------------------------------
-- A staff member's sign-in address is {staff_member_id}@staff-login.<root>
-- (SECURITY §2.1), so the id is half of a credential: with it, passwords can be
-- guessed against the Auth API directly, past the staff sign-in throttle.
-- offering_prices.created_by showed a manager's id to every visitor, and a customer
-- saw the ids of the staff who handled their own orders. The app reads none of
-- these columns through the Data API (prices come from sellable_items and the admin
-- embeds; orders from api functions), so the table grants become column grants
-- without them. A column added to one of these four tables later needs its own grant.
do $$
declare
  t record;
  v_columns text;
begin
  for t in
    select * from (values
      ('offering_prices', 'created_by', 'anon, authenticated'),
      ('orders', 'assisted_by_staff_id', 'authenticated'),
      ('order_events', 'actor_id', 'authenticated'),
      ('payments', 'collected_by_staff_id', 'authenticated')
    ) as x(table_name, hidden_column, roles)
  loop
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_columns
    from pg_catalog.pg_attribute a
    where a.attrelid = ('public.' || t.table_name)::regclass
      and a.attnum > 0 and not a.attisdropped and a.attname <> t.hidden_column;
    execute format('revoke select on public.%I from anon, authenticated', t.table_name);
    execute format('grant select (%s) on public.%I to %s', v_columns, t.table_name, t.roles);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. The job history is trimmed
-- ---------------------------------------------------------------------------
-- pg_cron keeps a row for every run: about 7,500 a day with the every-minute jobs,
-- for ever. api.health reads the last five minutes of it on every uptime check. (No
-- index is added: on a hosted project the table belongs to the platform, not to us.)

select cron.schedule('purge_cron_history', '7 4 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);

-- ---------------------------------------------------------------------------
-- 4. The every-minute email check uses an index
-- ---------------------------------------------------------------------------
-- private.kick_notifications and api.claim_notifications look for rows that are
-- queued or sending; the existing partial index covers only queued.
create index notification_outbox_pending_idx on public.notification_outbox (send_after)
  where status in ('queued', 'sending');
