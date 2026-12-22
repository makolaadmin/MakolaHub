-- A staff member invited from Admin → Staff no longer gets a customer record (fix,
-- owner request, 2026-12-22).
--
-- The sign-in service inserts the auth user first and sets its app_metadata
-- (account_type 'staff') only afterwards, so the insert triggers saw a customer: each
-- invitation (0043) made a customer row with the staff member's synthetic address
-- {staff_member_id}@staff-login.<root>. A staff account is now recognised by that
-- address as well as by account_type, and a customer row made before the account was
-- marked as staff is removed when the mark arrives. Rows already made are removed.
-- The domain is reserved for staff sign-in (packages/auth staffLoginDomain): no mail is
-- delivered there, so no customer can hold such an address.

create function private.is_staff_auth_user(p_email text, p_app_meta jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_app_meta ->> 'account_type', '') = 'staff'
      or coalesce(split_part(p_email, '@', 2), '') like 'staff-login.%';
$$;

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name',
                                            new.raw_user_meta_data ->> 'full_name', '')), 80), '');
begin
  insert into public.profiles (id, display_name) values (new.id, v_name) on conflict (id) do nothing;

  if not private.is_staff_auth_user(new.email, new.raw_app_meta_data) then
    insert into public.customers (auth_user_id, full_name, email, created_via)
    values (
      new.id,
      v_name,
      case when new.email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then new.email end,
      'online_signup'
    )
    on conflict (auth_user_id) do nothing;
  end if;
  return new;
end;
$$;

create or replace function private.on_customer_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_account uuid;
begin
  if new.email_confirmed_at is null
     or (tg_op = 'UPDATE' and old.email_confirmed_at is not null)
     or private.is_staff_auth_user(new.email, new.raw_app_meta_data) then
    return new;
  end if;
  select c.id into v_account from public.customers c where c.auth_user_id = new.id;
  perform private.link_guest_history(v_account, new.email);
  return new;
end;
$$;

-- When an account becomes staff after it was inserted, its fresh customer row goes.
-- A row with orders or notes is never deleted here: that would be a real customer, and
-- check_customer_auth_user already refuses linking a staff account to one.
create function private.on_auth_user_became_staff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_staff_auth_user(new.email, new.raw_app_meta_data)
     and not private.is_staff_auth_user(old.email, old.raw_app_meta_data) then
    delete from public.customers c
    where c.auth_user_id = new.id
      and not exists (select 1 from public.orders o where o.customer_id = c.id)
      and not exists (select 1 from public.customer_notes n where n.customer_id = c.id)
      and not exists (select 1 from public.customers m where m.merged_into_id = c.id);
  end if;
  return new;
end;
$$;

create trigger on_auth_user_became_staff
after update of raw_app_meta_data, email on auth.users
for each row execute function private.on_auth_user_became_staff();

revoke all on function private.is_staff_auth_user(text, jsonb), private.on_auth_user_became_staff()
  from public, anon, authenticated;

-- The rows earlier invitations made: staff addresses, or accounts that are staff, with
-- nothing attached.
delete from public.customers c
where (coalesce(split_part(c.email::text, '@', 2), '') like 'staff-login.%'
       or exists (select 1 from auth.users u
                  where u.id = c.auth_user_id and private.is_staff_auth_user(u.email, u.raw_app_meta_data)))
  and not exists (select 1 from public.orders o where o.customer_id = c.id)
  and not exists (select 1 from public.customer_notes n where n.customer_id = c.id)
  and not exists (select 1 from public.customers m where m.merged_into_id = c.id);
