-- Refund integrity (0154; ADR-138; audit MAK-006, MAK-018): a refund Stripe refused
-- keeps its amount until it is given back another way, so it is never paid twice
-- and Stripe's later success still applies; a goodwill refund of one part never
-- swallows the automatic refund of another, whichever comes first, and is never
-- paid again when its own part is cancelled; a cancelled refund never turns failed.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create function pg_temp.id(p text) returns uuid language sql immutable as $$
  select ('00000000-0000-4000-8000-' || lpad(p, 12, '0'))::uuid;
$$;

create temp table t_users (name text primary key, auth_id uuid not null, staff_id uuid, session_id uuid not null);
create function pg_temp.add_user(p_name text) returns void language plpgsql as $$
declare
  v_auth uuid := gen_random_uuid();
  v_staff uuid;
  v_session uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
  values (v_auth, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          't77-' || p_name || '@test.invalid', '{"account_type":"staff"}'::jsonb, now(), now());
  insert into auth.sessions (id, user_id, created_at, updated_at) values (v_session, v_auth, now(), now());
  insert into public.staff_members (auth_user_id, username, display_name, status)
  values (v_auth, 't77-' || p_name, initcap(p_name), 'active') returning id into v_staff;
  with f as (insert into private.staff_session_families (staff_member_id, started_at) values (v_staff, now())
             returning id)
  insert into private.staff_sessions (session_id, family_id, app) select v_session, f.id, 'admin' from f;
  insert into t_users values (p_name, v_auth, v_staff, v_session);
end $$;
create function pg_temp.as_boss() returns void language sql as $$
  select set_config('makola.device_id', '', true), set_config('request.headers', '{}', true),
         set_config('request.jwt.claims', jsonb_build_object(
           'sub', u.auth_id, 'role', 'authenticated', 'session_id', u.session_id, 'aal', 'aal2',
           'amr', jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)),
           'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
  from t_users u where u.name = 'boss';
$$;
select pg_temp.add_user('boss');
insert into public.staff_role_assignments (staff_member_id, role_id, division_id, location_id)
select u.staff_id, r.id, null, null from t_users u, public.roles r where u.name = 'boss' and r.key = 'platform_admin';

-- Orders 1–6 at location 1, each paid online by card. A Kitchen part "a" and a
-- Store part "b"; the amounts per order are below.
set local session_replication_role = replica;
create temp table t_orders (n int primary key, paid bigint, a bigint, b bigint);
insert into t_orders values (1, 5000, 1200, 3800), (2, 2000, 1000, 1000), (3, 5000, 1000, 4000),
                            (4, 5000, 1000, 4000), (5, 5000, 1000, 4000), (6, 5000, 1000, 4000);
insert into public.orders (id, order_ref, location_id, business_date, daily_number, display_number, public_token_hash,
                           channel, origin_app, status, payment_status, subtotal_cents, total_cents, placed_at)
select pg_temp.id('7700' || n), 'TR-770000-' || n, pg_temp.id('1'), current_date, 7700 + n, (7700 + n)::text,
       extensions.gen_random_bytes(32), 'online', 'kitchen', 'placed', 'paid', paid, paid, now()
from t_orders;
insert into public.fulfillment_groups (id, order_id, division_location_id, division_id, label, method, status,
                                       release_at, subtotal_cents, total_cents)
select pg_temp.id('771' || n || p.k), pg_temp.id('7700' || n), p.dl, p.division, p.label, 'pickup', 'pending', now(),
       case p.k when 1 then a else b end, case p.k when 1 then a else b end
from t_orders,
     (values (1, pg_temp.id('a0c1'), pg_temp.id('d1'), 'Kitchen'), (2, pg_temp.id('a0c2'), pg_temp.id('d2'), 'Store'))
       p(k, dl, division, label);
insert into public.payments (id, order_id, method, status, amount_cents, provider, provider_reference, expires_at,
                             succeeded_at)
select pg_temp.id('7720' || n), pg_temp.id('7700' || n), 'card_online', 'succeeded', paid, 'stripe', 'pi_t77_' || n,
       now(), now()
from t_orders;
set local session_replication_role = origin;

create function pg_temp.grp(p_order int, p_part int) returns uuid language sql immutable as $$
  select pg_temp.id('771' || p_order || p_part);
$$;
-- A part is cancelled (the status only; refund_excess is what is under test).
create function pg_temp.cancel(p_order int, p_part int) returns bigint language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.fulfillment_groups set status = 'cancelled', cancelled_at = now() where id = pg_temp.grp(p_order, p_part);
  set local session_replication_role = origin;
  return private.refund_excess(pg_temp.id('7700' || p_order), pg_temp.grp(p_order, p_part), null, 'Part cancelled');
end $$;
create function pg_temp.refunded(p_order int) returns bigint language sql stable as $$
  select coalesce(sum(amount_cents), 0)::bigint from public.refunds
  where order_id = pg_temp.id('7700' || p_order) and status in ('requested', 'sent', 'succeeded');
$$;
create function pg_temp.refund_of(p_group uuid) returns uuid language sql stable as $$
  select id from public.refunds where fulfillment_group_id = p_group and kind = 'order_change' order by created_at limit 1;
$$;

-- ── MAK-006: refused, then the order changes, then given back at the counter ─
select is(pg_temp.cancel(1, 1), 1200::bigint, 'cancelling part a refunds its $12.00');
select api.record_refund_attempt(pg_temp.refund_of(pg_temp.grp(1, 1)),
                                 '{"ok":false,"final":true,"error":"Card closed"}');
select is((select status::text from public.refunds where id = pg_temp.refund_of(pg_temp.grp(1, 1))), 'failed',
          'Stripe refuses it for good');
select is(pg_temp.cancel(1, 2), 3800::bigint,
          'cancelling part b then refunds only b''s $38.00: the refused $12.00 is not queued again');
select pg_temp.as_boss();
select lives_ok($$ select api.settle_refund(jsonb_build_object('id', pg_temp.refund_of(pg_temp.grp(1, 1)), 'method', 'cash')) $$,
                'the refused $12.00 is given back in cash');
reset role;
select set_config('request.jwt.claims', '', true);
select is(private.refund_committed(pg_temp.id('77201')), 5000::bigint, 'the refunds come to the payment, not more');
select api.record_refund_attempt(pg_temp.refund_of(pg_temp.grp(1, 2)),
                                 '{"ok":true,"status":"succeeded","amount":3800,"provider_reference":"re_t77_1"}');
select lives_ok($$ set constraints all immediate $$, 'and Stripe''s success for the $38.00 still applies');
select is((select sum(amount_cents)::bigint from public.refunds where order_id = pg_temp.id('77001') and status = 'succeeded'),
          5000::bigint, '$50.00 back in all, once');

-- A refund that would take a payment past what it holds is never settled.
set local session_replication_role = replica;
insert into public.refunds (id, payment_id, order_id, kind, status, amount_cents, reason, provider, sent_at, settled_at)
values (pg_temp.id('7731'), pg_temp.id('77202'), pg_temp.id('77002'), 'order_change', 'succeeded', 1500, 'Old', 'stripe',
        now(), now()),
       (pg_temp.id('7732'), pg_temp.id('77202'), pg_temp.id('77002'), 'order_change', 'failed', 1000, 'Old', 'stripe',
        now(), null);
set local session_replication_role = origin;
select pg_temp.as_boss();
select throws_like($$ select api.settle_refund(jsonb_build_object('id', pg_temp.id('7732'), 'method', 'cash')) $$,
                   '%already given back%', 'settling a refused refund that no longer fits the payment is refused');
reset role;
select set_config('request.jwt.claims', '', true);

-- ── MAK-018: a goodwill refund and a cancelled part, in either order ──────────
set local session_replication_role = replica;
update public.fulfillment_groups set status = 'completed' where id in (pg_temp.grp(3, 2), pg_temp.grp(4, 2));
insert into public.refunds (payment_id, order_id, kind, status, amount_cents, reason, provider, requested_by_staff_id,
                            fulfillment_group_id)
values (pg_temp.id('77203'), pg_temp.id('77003'), 'staff', 'requested', 4000, 'Goodwill', 'stripe',
        (select staff_id from t_users where name = 'boss'), pg_temp.grp(3, 2));
set local session_replication_role = origin;
select is(pg_temp.cancel(3, 1), 1000::bigint,
          'after a goodwill refund of the collected part b, cancelling part a still refunds a''s $10.00');
select is(pg_temp.refunded(3), 5000::bigint, '$50.00 back in all');
select is(pg_temp.cancel(4, 1), 1000::bigint, 'the other way round, cancelling part a first refunds $10.00');
select pg_temp.as_boss();
select is((api.request_refund(pg_temp.id('77004'), 'Goodwill', pg_temp.grp(4, 2)) ->> 'amount_cents')::bigint, 4000::bigint,
          'and the goodwill refund of part b is its $40.00');
reset role;
select set_config('request.jwt.claims', '', true);
select is(pg_temp.refunded(4), 5000::bigint, '$50.00 back in all, the same either way');

-- A goodwill refund of a part that is then cancelled is not paid again.
set local session_replication_role = replica;
insert into public.refunds (payment_id, order_id, kind, status, amount_cents, reason, provider, requested_by_staff_id,
                            fulfillment_group_id)
values (pg_temp.id('77205'), pg_temp.id('77005'), 'staff', 'requested', 1000, 'Goodwill', 'stripe',
        (select staff_id from t_users where name = 'boss'), pg_temp.grp(5, 1));
set local session_replication_role = origin;
select is(pg_temp.cancel(5, 1), 0::bigint, 'a part already refunded as goodwill is not refunded again when cancelled');
select is(pg_temp.refunded(5), 1000::bigint, 'so it comes back once');

-- ── A cancelled refund stays cancelled ───────────────────────────────────────
set local session_replication_role = replica;
insert into public.refunds (id, payment_id, order_id, kind, status, amount_cents, reason, provider, failure_message)
values (pg_temp.id('7761'), pg_temp.id('77206'), pg_temp.id('77006'), 'order_change', 'canceled', 1000, 'Part cancelled',
        'stripe', 'Covered by a refund made at Stripe'),
       (pg_temp.id('7762'), pg_temp.id('77206'), pg_temp.id('77006'), 'order_change', 'canceled', 500, 'Item out',
        'stripe', 'Covered by a refund made at Stripe');
set local session_replication_role = origin;
select is((api.record_refund_attempt(pg_temp.id('7761'), '{"ok":false,"final":true,"error":"charge_already_refunded"}'))
            ->> 'status', 'canceled',
          'the sweep''s final refusal does not turn a cancelled refund into a failed one (it could be settled again)');
select api.record_refund_attempt(pg_temp.id('7762'), '{"ok":true,"status":"failed","amount":500}');
select is((select status::text || ' / ' || failure_message from public.refunds where id = pg_temp.id('7762')),
          'canceled / Covered by a refund made at Stripe', 'nor does Stripe''s answer that it failed');

select * from finish();
rollback;
