-- 0001 foundation (DATABASE_DESIGN §1, §2, §12, §17)
-- Extensions, schemas, default privileges and the shared trigger and audit helpers.

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------
create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- ---------------------------------------------------------------------------
-- Schemas
--   public  : domain tables, RLS on every table
--   api     : RPCs exposed through the Data API, EXECUTE granted per function
--   private : helpers and internal tables, never exposed
-- ---------------------------------------------------------------------------
create schema if not exists api;
create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

revoke all on schema api from public;
grant usage on schema api to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Default privileges for objects created by the migration role.
-- Functions: nobody may execute a new function until it is granted explicitly.
-- (Global defaults must be revoked globally: per-schema defaults only add.)
-- Tables in public: no automatic grants to anon/authenticated; every table
-- grants exactly what its RLS design needs (DATABASE_DESIGN §14, rule 3).
-- ---------------------------------------------------------------------------
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Trigger helpers
-- ---------------------------------------------------------------------------

-- Keeps updated_at current. Attach as BEFORE UPDATE ... FOR EACH ROW.
create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Rejects a change to any column named in the trigger arguments.
-- Attach as BEFORE UPDATE ... FOR EACH ROW EXECUTE FUNCTION private.protect_columns('col_a', 'col_b').
-- It applies to every role, service_role included.
create function private.protect_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_col text;
begin
  foreach v_col in array tg_argv loop
    if v_old -> v_col is distinct from v_new -> v_col then
      raise exception 'MAKOLA_IMMUTABLE: %.% cannot be changed', tg_table_name, v_col
        using errcode = 'P0001';
    end if;
  end loop;
  return new;
end;
$$;

-- Rejects UPDATE and DELETE on append-only tables.
create function private.reject_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'MAKOLA_IMMUTABLE: % is append-only', tg_table_name using errcode = 'P0001';
end;
$$;

-- ---------------------------------------------------------------------------
-- Audit log (append-only). Written only through private.audit().
-- ---------------------------------------------------------------------------
create type public.audit_actor_kind as enum ('staff', 'customer', 'device', 'system');

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default now(),
  actor_kind public.audit_actor_kind not null,
  actor_id uuid,
  device_id uuid,
  division_id uuid,
  location_id uuid,
  action text not null check (action ~ '^[a-z_]+(\.[a-z_]+)+$' and char_length(action) <= 80),
  entity_type text not null check (char_length(entity_type) between 1 and 60),
  entity_id uuid,
  before jsonb,
  after jsonb,
  request_id text check (char_length(request_id) <= 120),
  ip_hash text check (char_length(ip_hash) = 64)
);

comment on table public.audit_logs is
  'Append-only audit trail (DATABASE_DESIGN §12). Written by private.audit(); read with audit.view.';

create index audit_logs_occurred_at_idx on public.audit_logs (occurred_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_location_idx on public.audit_logs (location_id, occurred_at desc);
create index audit_logs_division_idx on public.audit_logs (division_id, occurred_at desc);

alter table public.audit_logs enable row level security;

create trigger audit_logs_append_only
  before update or delete on public.audit_logs
  for each row execute function private.reject_change();

-- Request context set by PostgREST (missing outside an HTTP request).
create function private.request_header(p_name text)
returns text
language sql
stable
set search_path = ''
as $$
  select nullif(current_setting('request.headers', true), '')::json ->> lower(p_name);
$$;

-- Records one audit row. Called from api.* mutations inside their transaction.
-- The actor is derived from the request, never passed by the caller:
--   device  : private.require_device() sets makola.device_id (Phase 2)
--   staff / customer : the JWT's sub and app_metadata.account_type
--   system  : no JWT (cron, migrations, server jobs)
create function private.audit(
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_before jsonb default null,
  p_after jsonb default null,
  p_division_id uuid default null,
  p_location_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_device uuid := nullif(current_setting('makola.device_id', true), '')::uuid;
  v_uid uuid := auth.uid();
  v_kind public.audit_actor_kind;
  v_ip text := btrim(split_part(coalesce(private.request_header('x-forwarded-for'), ''), ',', 1));
begin
  v_kind := case
    when v_device is not null then 'device'
    when v_uid is null then 'system'
    when auth.jwt() -> 'app_metadata' ->> 'account_type' = 'staff' then 'staff'
    else 'customer'
  end::public.audit_actor_kind;

  insert into public.audit_logs (
    actor_kind, actor_id, device_id, division_id, location_id,
    action, entity_type, entity_id, before, after, request_id, ip_hash
  ) values (
    v_kind,
    case when v_kind = 'device' then v_device else v_uid end,
    v_device, p_division_id, p_location_id,
    p_action, p_entity_type, p_entity_id, p_before, p_after,
    left(private.request_header('x-request-id'), 120),
    case when v_ip <> '' then encode(extensions.digest(v_ip, 'sha256'), 'hex') end
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function private.audit(text, text, uuid, jsonb, jsonb, uuid, uuid) from public;
