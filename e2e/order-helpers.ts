import { randomUUID } from "node:crypto";
import { sql } from "./auth-helpers";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Cancels the parts of this run's orders that are still open, the way staff cancel one: through
 * the order transition, as the seeded admin, so stock comes back with its movements and a run
 * does not leave the Dashboard's figures climbing (ADR-132). `where` picks the run's orders, on
 * `o` (public.orders) and `d` (the till that took it, public.devices; null online).
 *
 * The admin's session exists only inside the one transaction. A part paid online by card is left
 * alone: cancelling it would queue a refund to the card provider. A part that cannot be cancelled
 * fails the call, and the whole cancellation with it, rather than being skipped without a word.
 * Returns how many parts were cancelled.
 */
export async function cancelOpenOrders(where: string, values: unknown[] = []): Promise<number> {
  const { rows } = await sql(
    `select g.id from public.fulfillment_groups g
     join public.orders o on o.id = g.order_id
     left join public.devices d on d.id = o.pos_device_id
     where g.status not in ('completed', 'cancelled') and (${where})
       and not exists (select 1 from public.payments p
                       where p.order_id = o.id and p.method = 'card_online' and p.status = 'succeeded')`,
    values,
  );
  const ids = rows.map((r: { id: string }) => r.id);
  if (ids.length === 0) return 0;
  if (!ids.every((v) => UUID.test(v))) throw new Error("unexpected order part id");
  const session = randomUUID();
  // One string, so it runs as one transaction (and the session never outlives it).
  await sql(`
    insert into auth.sessions (id, user_id, created_at, updated_at)
    select '${session}', s.auth_user_id, now(), now() from public.staff_members s where s.username = 'admin';
    with f as (insert into private.staff_session_families (staff_member_id, started_at)
               select id, now() from public.staff_members where username = 'admin' returning id)
    insert into private.staff_sessions (session_id, family_id, app) select '${session}', f.id, 'admin' from f;
    select set_config('request.headers', '{}', true), set_config('makola.device_id', '', true),
           set_config('request.jwt.claims', jsonb_build_object('sub', s.auth_user_id, 'role', 'authenticated',
             'session_id', '${session}', 'aal', 'aal2', 'app_metadata', '{"account_type":"staff"}'::jsonb)::text, true)
    from public.staff_members s where s.username = 'admin';
    do $$
    declare
      v_id uuid;
      v_failed text := '';
    begin
      foreach v_id in array '{${ids.join(",")}}'::uuid[] loop
        begin
          perform private.transition_fulfillment(v_id, 'cancelled',
            (select g.version from public.fulfillment_groups g where g.id = v_id), 'End of an end-to-end test run');
        exception when others then
          v_failed := v_failed || ' ' || v_id || ': ' || sqlerrm || ';';
        end;
      end loop;
      if v_failed <> '' then
        raise exception 'could not cancel test order parts:%', v_failed;
      end if;
    end $$;
    create temp table t_family on commit drop as
      select family_id from private.staff_sessions where session_id = '${session}';
    delete from private.staff_sessions where session_id = '${session}';
    delete from private.staff_session_families where id in (select family_id from t_family);
    delete from auth.sessions where id = '${session}';
  `);
  return ids.length;
}

/**
 * Puts a just-placed order back to waiting for staff, as when Admin does not accept online orders by
 * itself: a customer can cancel only until then. Only this order changes, never the outlet's setting,
 * which tests running side by side share. Reload the page after it.
 */
export async function notYetAccepted(ref: string): Promise<void> {
  await sql(
    `update public.fulfillment_groups g set status = 'pending', accepted_at = null, version = g.version + 1
     from public.orders o where o.id = g.order_id and o.order_ref = $1 and g.status = 'accepted'`,
    [ref],
  );
}
