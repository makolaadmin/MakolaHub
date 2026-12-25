-- The color of Makola Admin (ADR-118): one of eight, chosen by the admin in Settings and the
-- same for all staff. The customer sites and the till keep the brand's red. The colors
-- themselves are in packages/ui/src/tokens/admin.css; here is only the choice.
alter table public.platform_settings
  add column admin_color text not null default 'red'
  constraint platform_settings_admin_color_check
  check (admin_color in ('red', 'orange', 'green', 'teal', 'blue', 'purple', 'pink', 'charcoal'));

create function api.save_admin_color(p_color text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old text;
begin
  if cardinality(private.my_locations('platform.manage')) = 0 then
    raise exception 'MAKOLA_FORBIDDEN: only the admin changes the color' using errcode = 'P0001';
  end if;
  if p_color is null or p_color not in ('red', 'orange', 'green', 'teal', 'blue', 'purple', 'pink', 'charcoal') then
    raise exception 'MAKOLA_INVALID_INPUT: choose one of the colors' using errcode = 'P0001';
  end if;
  select admin_color into v_old from public.platform_settings for update;
  if v_old is null then
    raise exception 'MAKOLA_NOT_FOUND: the settings are missing' using errcode = 'P0001';
  end if;
  if v_old = p_color then
    return;
  end if;
  update public.platform_settings set admin_color = p_color where id;
  perform private.audit('platform.color_changed', 'platform_settings', null,
                        jsonb_build_object('color', v_old), jsonb_build_object('color', p_color), null, null);
end;
$$;

revoke all on function api.save_admin_color(text) from public, anon;
grant execute on function api.save_admin_color(text) to authenticated;
