-- Finance → Payouts (ADR-113): the money that reaches the bank, set against what the till took.
--
-- Owner decisions (2026-12-24):
--   * Payouts means money into the bank: cash and checks taken to the bank, the card machine's
--     settlements, direct payments, and EBT. Each deposit covers a run of the location's days
--     for one way of paying, and is set against what the till took that way on those days, so
--     a short deposit shows. Stripe payouts join later, read from Stripe, once card payment
--     online is switched on (Q-02).
--   * Finance is for the admin only: finance.manage is admin_only, needs the authenticator
--     code, and is checked by every function here.
--
-- Deposits are records only: no money moves. A wrong one is voided with a reason, never
-- changed or deleted, so the history stays true. Supplier payments are inventory.pay's
-- (ADR-112) and are not recorded here.

-- ---------------------------------------------------------------------------
-- 1. The permission
-- ---------------------------------------------------------------------------
insert into public.permissions (key, module, label, description, scope, is_sensitive, requires_mfa, needs, apps,
                                admin_only)
values ('finance.manage', 'finance', 'Manage finance',
        'See takings, refunds and deposits of every division, and record deposits and counter refunds',
        'outlet', true, true, '{platform.manage}', '{admin.access}', true);

insert into public.role_permissions (role_id, permission_key)
select r.id, 'finance.manage' from public.roles r where r.key = 'platform_admin' and r.is_system;

-- ---------------------------------------------------------------------------
-- 2. Deposits
-- ---------------------------------------------------------------------------
create extension if not exists btree_gist with schema extensions;

create table public.bank_deposits (
  id uuid primary key default public.uuid_v7(),
  location_id uuid not null references public.locations (id),
  -- The way of paying the money was taken in. Online card payments reach the bank as Stripe
  -- payouts, which are read from Stripe instead.
  method public.payment_method not null
    check (method in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap')),
  -- The location's days whose takings this deposit holds, both included.
  covers_from date not null,
  covers_to date not null,
  deposited_on date not null,
  amount_cents bigint not null check (amount_cents between 1 and 99999999999),
  -- The bank slip, batch or settlement number.
  reference text check (reference = btrim(reference) and char_length(reference) between 1 and 40),
  note text check (note = btrim(note) and char_length(note) between 1 and 300),
  recorded_by uuid not null references public.staff_members (id),
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.staff_members (id),
  void_reason text check (void_reason = btrim(void_reason) and char_length(void_reason) between 3 and 300),
  constraint bank_deposits_days_check check (covers_from <= covers_to and deposited_on >= covers_from),
  constraint bank_deposits_void_check check (
    (voided_at is null) = (voided_by is null) and (voided_at is null) = (void_reason is null)),
  -- A day's takings of one way of paying are in one deposit at most, or they would count twice.
  constraint bank_deposits_no_overlap exclude using gist (
    location_id with =, method with =, daterange(covers_from, covers_to, '[]') with &&
  ) where (voided_at is null)
);
comment on table public.bank_deposits is
  'Money taken to the bank, per way of paying and run of days (ADR-113). Read through api.* only, by finance.manage.';

create index bank_deposits_location_idx on public.bank_deposits (location_id, deposited_on desc);
create index bank_deposits_recorded_by_idx on public.bank_deposits (recorded_by);
create index bank_deposits_voided_by_idx on public.bank_deposits (voided_by);

-- What the till took, by day and way of paying.
create index payments_takings_idx on public.payments (method, succeeded_at) where status = 'succeeded';

alter table public.bank_deposits enable row level security;

insert into sync.ownership_rules (table_name, rule, note) values
  ('bank_deposits', 'cloud', 'Recorded in Admin by the admin (ADR-113)');

create trigger bank_deposits_cloud_owner before insert or update or delete on public.bank_deposits
  for each statement execute function private.assert_cloud_owner();
create trigger bank_deposits_no_delete before delete on public.bank_deposits
  for each row execute function private.reject_change();

-- ---------------------------------------------------------------------------
-- 3. Takings
-- ---------------------------------------------------------------------------
-- Who may see and record finance: the admin, with the authenticator code (my_grants keeps
-- MFA permissions to aal2 sessions). Returns the caller's staff id.
create function private.require_finance()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_platform_permission('finance.manage') then
    raise exception 'MAKOLA_FORBIDDEN: finance is for the admin, signed in with the authenticator code'
      using errcode = 'P0001';
  end if;
  return private.my_staff_id();
end;
$$;
revoke all on function private.require_finance() from public, anon, authenticated;

-- What the till took at a location, per local day and way of paying: payments that went
-- through, less refunds paid back the same way, each on its own local day. p_from and p_to
-- may be null for no bound.
create function private.daily_takings(p_location uuid, p_from date, p_to date)
returns table (day date, method public.payment_method, cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with tz as (select l.timezone from public.locations l where l.id = p_location),
  moves as (
    select (p.succeeded_at at time zone tz.timezone)::date as day, p.method, p.amount_cents as cents
    from public.payments p
    join public.orders o on o.id = p.order_id
    cross join tz
    where o.location_id = p_location and p.status = 'succeeded'
      and p.method in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap')
    union all
    select (r.settled_at at time zone tz.timezone)::date, p.method, -r.amount_cents
    from public.refunds r
    join public.payments p on p.id = r.payment_id
    join public.orders o on o.id = r.order_id
    cross join tz
    where o.location_id = p_location and r.status = 'succeeded'
      and p.method in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap')
  )
  select m.day, m.method, sum(m.cents)::bigint
  from moves m
  where (p_from is null or m.day >= p_from) and (p_to is null or m.day <= p_to)
  group by m.day, m.method;
$$;
revoke all on function private.daily_takings(uuid, date, date) from public, anon, authenticated;

create function private.takings(p_location uuid, p_method public.payment_method, p_from date, p_to date)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(t.cents), 0)::bigint
  from private.daily_takings(p_location, p_from, p_to) t
  where t.method = p_method;
$$;
revoke all on function private.takings(uuid, public.payment_method, date, date) from public, anon, authenticated;

-- The location a finance call is about: the one asked for, else the only (or first) active one.
create function private.finance_location(p_location uuid)
returns public.locations
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.locations;
begin
  if p_location is null then
    select * into v from public.locations l where l.is_active order by l.created_at, l.id limit 1;
  else
    select * into v from public.locations l where l.id = p_location;
  end if;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: there is no such location' using errcode = 'P0001';
  end if;
  return v;
end;
$$;
revoke all on function private.finance_location(uuid) from public, anon, authenticated;

create function private.deposit_facts(p public.bank_deposits)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'method', p.method, 'covers_from', p.covers_from, 'covers_to', p.covers_to,
    'deposited_on', p.deposited_on, 'amount_cents', p.amount_cents, 'reference', p.reference, 'note', p.note));
$$;
revoke all on function private.deposit_facts(public.bank_deposits) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Reading
-- ---------------------------------------------------------------------------
-- The Payouts page: per way of paying, what is waiting to go to the bank (takings on days no
-- live deposit covers) and from when; then the deposits, newest first, each with what the
-- till took on its days now (so a later refund shows).
create function api.finance_payouts(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_loc public.locations;
  v_method text := private.jtext(p, 'method', 20);
  v_page integer := greatest(coalesce(private.jint(p, 'page'), 1), 1)::integer;
  v_per integer := least(greatest(coalesce(private.jint(p, 'per_page'), 25), 1), 100)::integer;
  v_today date;
  v_methods jsonb;
  v_deposits jsonb;
  v_total integer;
begin
  perform private.assert_keys(p, array['location_id', 'method', 'page', 'per_page'], 'payouts');
  perform private.require_finance();
  v_loc := private.finance_location(private.juuid(p, 'location_id'));
  v_today := private.location_today(v_loc.id);
  if v_method is not null and v_method not in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap') then
    raise exception 'MAKOLA_INVALID_INPUT: method: choose a way of paying' using errcode = 'P0001';
  end if;

  with days as (
    select t.day, t.method, t.cents,
           exists (select 1 from public.bank_deposits d
                   where d.location_id = v_loc.id and d.method = t.method and d.voided_at is null
                     and t.day between d.covers_from and d.covers_to) as covered
    from private.daily_takings(v_loc.id, null, null) t
  ),
  per as (
    select m.method,
           coalesce(sum(d.cents) filter (where not d.covered), 0) as waiting_cents,
           min(d.day) filter (where not d.covered and d.cents <> 0) as waiting_from,
           (select max(b.covers_to) from public.bank_deposits b
            where b.location_id = v_loc.id and b.method = m.method and b.voided_at is null) as covered_to,
           (select coalesce(sum(b.amount_cents), 0) from public.bank_deposits b
            where b.location_id = v_loc.id and b.method = m.method and b.voided_at is null
              and b.deposited_on >= date_trunc('month', v_today)::date) as month_cents
    from (select distinct x.method from days x
          union select b.method from public.bank_deposits b where b.location_id = v_loc.id) m
    left join days d on d.method = m.method
    group by m.method
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'method', per.method, 'waiting_cents', per.waiting_cents, 'waiting_from', per.waiting_from,
           'covered_to', per.covered_to, 'month_cents', per.month_cents)
         order by array_position(array['cash', 'card_present', 'check', 'direct_pay', 'ebt_snap'], per.method::text)),
         '[]'::jsonb)
  into v_methods
  from per;

  select count(*) into v_total
  from public.bank_deposits d
  where d.location_id = v_loc.id and (v_method is null or d.method::text = v_method);

  select coalesce(jsonb_agg(x.row order by x.deposited_on desc, x.created_at desc), '[]'::jsonb)
  into v_deposits
  from (
    select d.deposited_on, d.created_at, jsonb_build_object(
      'id', d.id, 'method', d.method, 'covers_from', d.covers_from, 'covers_to', d.covers_to,
      'deposited_on', d.deposited_on, 'amount_cents', d.amount_cents,
      'expected_cents', private.takings(v_loc.id, d.method, d.covers_from, d.covers_to),
      'reference', d.reference, 'note', d.note, 'created_at', d.created_at,
      'recorded_by', rb.display_name, 'voided_at', d.voided_at, 'voided_by', vb.display_name,
      'void_reason', d.void_reason) as row
    from public.bank_deposits d
    join public.staff_members rb on rb.id = d.recorded_by
    left join public.staff_members vb on vb.id = d.voided_by
    where d.location_id = v_loc.id and (v_method is null or d.method::text = v_method)
    order by d.deposited_on desc, d.created_at desc
    limit v_per offset (v_page - 1) * v_per
  ) x;

  return jsonb_build_object(
    'location', jsonb_build_object('id', v_loc.id, 'name', v_loc.name, 'today', v_today),
    'locations', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name) order by l.name), '[]'::jsonb)
                  from public.locations l where l.is_active),
    'methods', v_methods,
    'deposits', v_deposits,
    'total', v_total);
end;
$$;
revoke all on function api.finance_payouts(jsonb) from public, anon;
grant execute on function api.finance_payouts(jsonb) to authenticated;

-- For the Record deposit panel: what the till took on the chosen days, and the deposit that
-- already covers any of them. Without days it suggests them: from the first day no deposit
-- covers, to yesterday (today when that is the first).
create function api.deposit_preview(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_loc public.locations;
  v_method text := private.jtext(p, 'method', 20);
  v_from date := private.jdate(p, 'covers_from');
  v_to date := private.jdate(p, 'covers_to');
  v_today date;
  v_clash public.bank_deposits;
begin
  perform private.assert_keys(p, array['location_id', 'method', 'covers_from', 'covers_to'], 'a deposit');
  perform private.require_finance();
  v_loc := private.finance_location(private.juuid(p, 'location_id'));
  v_today := private.location_today(v_loc.id);
  if v_method is null or v_method not in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap') then
    raise exception 'MAKOLA_INVALID_INPUT: method: choose a way of paying' using errcode = 'P0001';
  end if;

  if v_from is null then
    select min(t.day) into v_from
    from private.daily_takings(v_loc.id, null, v_today) t
    where t.method::text = v_method and t.cents <> 0
      and not exists (select 1 from public.bank_deposits d
                      where d.location_id = v_loc.id and d.method = t.method and d.voided_at is null
                        and t.day between d.covers_from and d.covers_to);
    v_from := coalesce(v_from, v_today);
  end if;
  if v_to is null then
    v_to := greatest(v_from, v_today - 1);
  end if;

  if v_from <= v_to then
    select * into v_clash from public.bank_deposits d
    where d.location_id = v_loc.id and d.method::text = v_method and d.voided_at is null
      and daterange(d.covers_from, d.covers_to, '[]') && daterange(v_from, v_to, '[]')
    order by d.covers_from
    limit 1;
  end if;

  return jsonb_build_object(
    'covers_from', v_from,
    'covers_to', v_to,
    'today', v_today,
    'expected_cents', case when v_from <= v_to
                           then private.takings(v_loc.id, v_method::public.payment_method, v_from, v_to) end,
    'clash', case when v_clash.id is not null then jsonb_build_object(
               'deposited_on', v_clash.deposited_on, 'covers_from', v_clash.covers_from,
               'covers_to', v_clash.covers_to) end);
end;
$$;
revoke all on function api.deposit_preview(jsonb) from public, anon;
grant execute on function api.deposit_preview(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Writing
-- ---------------------------------------------------------------------------
create function api.record_deposit(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
  v_loc public.locations;
  v_method text := private.jtext(p, 'method', 20);
  v_from date := private.jdate(p, 'covers_from');
  v_to date := private.jdate(p, 'covers_to');
  v_on date := private.jdate(p, 'deposited_on');
  v_amount bigint := private.jint(p, 'amount_cents');
  v_reference text := private.jtext(p, 'reference', 40);
  v_note text := private.jtext(p, 'note', 300);
  v_today date;
  v_clash public.bank_deposits;
  v public.bank_deposits;
begin
  perform private.assert_keys(p, array['location_id', 'method', 'covers_from', 'covers_to', 'deposited_on',
                                       'amount_cents', 'reference', 'note'], 'a deposit');
  v_staff := private.require_finance();
  v_loc := private.finance_location(private.juuid(p, 'location_id'));
  v_today := private.location_today(v_loc.id);

  if v_method is null or v_method not in ('cash', 'card_present', 'check', 'direct_pay', 'ebt_snap') then
    raise exception 'MAKOLA_INVALID_INPUT: method: choose a way of paying' using errcode = 'P0001';
  end if;
  if v_from is null then
    raise exception 'MAKOLA_INVALID_INPUT: covers_from: choose the first day it covers' using errcode = 'P0001';
  end if;
  if v_to is null then
    raise exception 'MAKOLA_INVALID_INPUT: covers_to: choose the last day it covers' using errcode = 'P0001';
  end if;
  if v_to < v_from then
    raise exception 'MAKOLA_INVALID_INPUT: covers_to: the last day comes after the first' using errcode = 'P0001';
  end if;
  if v_to > v_today then
    raise exception 'MAKOLA_INVALID_INPUT: covers_to: it cannot cover days still to come' using errcode = 'P0001';
  end if;
  if v_from < v_today - 3650 then
    raise exception 'MAKOLA_INVALID_INPUT: covers_from: choose a day within the last ten years' using errcode = 'P0001';
  end if;
  if v_on is null then
    raise exception 'MAKOLA_INVALID_INPUT: deposited_on: say when it went to the bank' using errcode = 'P0001';
  end if;
  if v_on < v_from or v_on > v_today then
    raise exception 'MAKOLA_INVALID_INPUT: deposited_on: between the first day it covers and today' using errcode = 'P0001';
  end if;
  if v_amount is null or v_amount not between 1 and 99999999999 then
    raise exception 'MAKOLA_INVALID_INPUT: amount_cents: enter the amount deposited' using errcode = 'P0001';
  end if;

  -- One deposit per day and way of paying; the constraint holds it even under a race.
  perform pg_advisory_xact_lock(hashtextextended('bank_deposits:' || v_loc.id || ':' || v_method, 0));
  select * into v_clash from public.bank_deposits d
  where d.location_id = v_loc.id and d.method::text = v_method and d.voided_at is null
    and daterange(d.covers_from, d.covers_to, '[]') && daterange(v_from, v_to, '[]')
  order by d.covers_from
  limit 1;
  if found then
    raise exception 'MAKOLA_CONFLICT: covers_from: the deposit of % already covers %',
      to_char(v_clash.deposited_on, 'FMMon FMDD, YYYY'),
      case when v_clash.covers_from = v_clash.covers_to then to_char(v_clash.covers_from, 'FMMon FMDD')
           else to_char(v_clash.covers_from, 'FMMon FMDD') || ' to ' || to_char(v_clash.covers_to, 'FMMon FMDD') end
      using errcode = 'P0001';
  end if;

  insert into public.bank_deposits (location_id, method, covers_from, covers_to, deposited_on, amount_cents,
                                    reference, note, recorded_by)
  values (v_loc.id, v_method::public.payment_method, v_from, v_to, v_on, v_amount, v_reference, v_note, v_staff)
  returning * into v;

  perform private.audit('finance.deposit_recorded', 'bank_deposit', v.id, null,
                        private.deposit_facts(v) || jsonb_build_object(
                          'expected_cents', private.takings(v_loc.id, v.method, v_from, v_to)),
                        null, v_loc.id);
  return jsonb_build_object('id', v.id);
end;
$$;
revoke all on function api.record_deposit(jsonb) from public, anon;
grant execute on function api.record_deposit(jsonb) to authenticated;

create function api.void_deposit(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid;
  v_reason text := private.jtext(p, 'reason', 300);
  v public.bank_deposits;
begin
  perform private.assert_keys(p, array['id', 'reason'], 'a void');
  v_staff := private.require_finance();
  select * into v from public.bank_deposits d where d.id = private.juuid(p, 'id') for update;
  if not found then
    raise exception 'MAKOLA_NOT_FOUND: there is no such deposit' using errcode = 'P0001';
  end if;
  if v.voided_at is not null then
    raise exception 'MAKOLA_STALE: this deposit is already voided' using errcode = 'P0001';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'MAKOLA_INVALID_INPUT: reason: say why it is voided' using errcode = 'P0001';
  end if;

  update public.bank_deposits
  set voided_at = now(), voided_by = v_staff, void_reason = v_reason
  where id = v.id;

  perform private.audit('finance.deposit_voided', 'bank_deposit', v.id, private.deposit_facts(v),
                        jsonb_build_object('reason', v_reason), null, v.location_id);
  return jsonb_build_object('id', v.id);
end;
$$;
revoke all on function api.void_deposit(jsonb) from public, anon;
grant execute on function api.void_deposit(jsonb) to authenticated;
