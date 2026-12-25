-- 0142: what the site's sync agent last did (ADR-133): its last good round, its
-- last error, and the staff accounts' hash it applied. The site's staff apps read
-- it for the sync light; it never leaves the site.
create table sync.agent_state (
  key text primary key check (key ~ '^[a-z_]{1,40}$'),
  value text check (char_length(value) <= 500),
  updated_at timestamptz not null default now()
);
alter table sync.agent_state enable row level security;
revoke all on sync.agent_state from public, anon, authenticated;

-- As in 0140, plus the agent's own notes. The light: green when the last good
-- round is under 2 minutes old and nothing waits longer, amber while catching
-- up, red when the cloud has not been reached for 2 minutes (OFFLINE_FIRST §8.7).
create or replace function api.site_sync_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with s as (
    select
      (select count(*) from sync.outbox o left join sync.outbox_delivery d on d.event_id = o.event_id
       where d.acked_at is null and coalesce(d.result, '') <> 'rejected') as waiting,
      (select min(o.occurred_at) from sync.outbox o left join sync.outbox_delivery d on d.event_id = o.event_id
       where d.acked_at is null and coalesce(d.result, '') <> 'rejected') as oldest_waiting_at,
      (select updated_at from sync.cursor where source = 'cloud') as last_pull_at,
      (select max(acked_at) from sync.outbox_delivery) as last_upload_at,
      (select count(*) from sync.failures where resolved_at is null) as failures,
      (select value::timestamptz from sync.agent_state where key = 'last_success_at') as last_success_at,
      (select value from sync.agent_state where key = 'last_error') as last_error,
      (select value::timestamptz from sync.agent_state where key = 'last_error_at') as last_error_at
  )
  select case when private.deployment_site_id() is null then null else jsonb_build_object(
    'site_id', private.deployment_site_id(),
    'state', case
      when s.last_success_at is null or s.last_success_at < now() - interval '2 minutes' then 'offline'
      when s.oldest_waiting_at < now() - interval '2 minutes' or s.failures > 0 then 'catching_up'
      else 'synced' end,
    'waiting', s.waiting, 'oldest_waiting_at', s.oldest_waiting_at, 'last_pull_at', s.last_pull_at,
    'last_upload_at', s.last_upload_at, 'failures', s.failures, 'last_success_at', s.last_success_at,
    'last_error', case when s.last_error_at > coalesce(s.last_success_at, '-infinity') then s.last_error end,
    'last_error_at', s.last_error_at) end
  from s
  where private.is_staff_jwt() or auth.uid() is null;
$$;
