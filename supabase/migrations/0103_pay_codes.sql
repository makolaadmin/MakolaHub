-- 0103: The shop's own payment codes (ADR-110): the QR picture its bank gives it for Zelle, shown to
-- the customer on the till's second screen. Whoever can change the picture decides where the money
-- goes, so only the admin can (platform.manage, with two-step verification; not
-- a manager of both divisions either), each change is in the audit log, and the picture is kept here, not in a storage
-- bucket, where a file could be replaced without a trace.
create table public.location_pay_codes (
  location_id uuid not null references public.locations (id),
  -- The words of payments.sent_with (0102).
  app text not null check (app in ('Zelle', 'Cash App', 'Venmo')),
  image bytea not null check (octet_length(image) between 100 and 200000),
  updated_at timestamptz not null default now(),
  updated_by_staff_id uuid not null references public.staff_members (id),
  primary key (location_id, app)
);
comment on table public.location_pay_codes is
  'QR pictures (PNG) a customer scans to pay the shop directly (ADR-110). Read and written only through api.*.';
create index location_pay_codes_staff_idx on public.location_pay_codes (updated_by_staff_id);
alter table public.location_pay_codes enable row level security;
revoke all on public.location_pay_codes from public, anon, authenticated;

-- {"Zelle": "<base64 PNG>"}, for the till and for Admin.
create function api.pay_codes(p_location_id uuid) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.my_staff_id() is null
     or not (coalesce(p_location_id = any (private.my_locations('pos.access')), false)
             or coalesce(p_location_id = any (private.my_locations('platform.manage')), false)) then
    raise exception 'MAKOLA_FORBIDDEN: no till access at this location' using errcode = 'P0001';
  end if;
  return coalesce((select jsonb_object_agg(c.app, translate(encode(c.image, 'base64'), E'\n', ''))
                   from public.location_pay_codes c where c.location_id = p_location_id), '{}'::jsonb);
end;
$$;

-- Saves a code, or takes it away when no picture is given.
create function api.save_pay_code(p_location_id uuid, p_app text, p_image text default null) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_image bytea;
  v_old bytea;
begin
  if not coalesce(p_location_id = any (private.my_locations('platform.manage')), false) then
    raise exception 'MAKOLA_FORBIDDEN: only the admin changes where customers pay' using errcode = 'P0001';
  end if;
  if p_app is null or p_app not in ('Zelle', 'Cash App', 'Venmo') then
    raise exception 'MAKOLA_INVALID_INPUT: choose the app of the code' using errcode = 'P0001';
  end if;
  if length(p_image) > 280000 then
    raise exception 'MAKOLA_INVALID_INPUT: the picture is too large' using errcode = 'P0001';
  end if;
  begin
    v_image := decode(p_image, 'base64');
  exception when others then
    raise exception 'MAKOLA_INVALID_INPUT: that is not a picture' using errcode = 'P0001';
  end;
  -- A PNG, whatever the sender calls it.
  if v_image is not null
     and (octet_length(v_image) not between 100 and 200000 or substring(v_image from 1 for 8) <> '\x89504e470d0a1a0a'::bytea) then
    raise exception 'MAKOLA_INVALID_INPUT: that is not a picture' using errcode = 'P0001';
  end if;

  perform 1 from public.locations where id = p_location_id for update;
  select image into v_old from public.location_pay_codes where location_id = p_location_id and app = p_app;
  if v_old is not distinct from v_image then
    return;
  end if;
  if v_image is null then
    delete from public.location_pay_codes where location_id = p_location_id and app = p_app;
  else
    insert into public.location_pay_codes (location_id, app, image, updated_by_staff_id)
    values (p_location_id, p_app, v_image, private.my_staff_id())
    on conflict (location_id, app) do update
      set image = excluded.image, updated_at = now(), updated_by_staff_id = excluded.updated_by_staff_id;
  end if;
  -- The pictures themselves are not in the log; their fingerprints tell one from another.
  perform private.audit(
    case when v_image is null then 'location.pay_code_removed' else 'location.pay_code_saved' end,
    'location', p_location_id,
    case when v_old is not null then jsonb_build_object('app', p_app, 'picture', left(encode(extensions.digest(v_old, 'sha256'), 'hex'), 16)) end,
    case when v_image is not null then jsonb_build_object('app', p_app, 'picture', left(encode(extensions.digest(v_image, 'sha256'), 'hex'), 16)) end,
    null, p_location_id);
end;
$$;

revoke all on function api.pay_codes(uuid) from public, anon;
revoke all on function api.save_pay_code(uuid, text, text) from public, anon;
grant execute on function api.pay_codes(uuid) to authenticated;
grant execute on function api.save_pay_code(uuid, text, text) to authenticated;
