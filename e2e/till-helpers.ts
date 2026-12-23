import { expect, type Page } from "@playwright/test";
import { signInStaff, sql } from "./auth-helpers";
import { origin } from "./env";

/** What the till's suites share: a paired device, a signed-in cashier, and giving back what was sold. */

export const id = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, "0")}`;

/** A device of the location with a fresh pairing code. */
export async function deviceCode(kind: "pos_terminal" | "kds_display", name: string): Promise<string> {
  const outlet = kind === "kds_display" ? id("a0c1") : null;
  const { rows } = await sql(
    `with d as (
       insert into public.devices (kind, location_id, division_location_id, name, capabilities)
       values ($1::public.device_kind, $2, $3, $4,
               case when $1 = 'pos_terminal' then '{pos.station}'::public.device_capability[]
                    else '{kds.view,kds.transition}'::public.device_capability[] end)
       returning id),
     s as (insert into public.kds_screens (division_location_id, name, device_id)
           select $3, $4, id from d where $1 = 'kds_display')
     select private.issue_pairing_code(id) ->> 'pairing_code' as code from d`,
    [kind, id("1"), outlet, name],
  );
  return rows[0].code;
}

export async function openRegister(page: Page, username: string) {
  await signInStaff(page, "pos", username);
  await expect(page).not.toHaveURL(/\/sign-in/);
  await page.goto(`${origin("pos")}/`);
  await expect(page.getByRole("heading", { name: "All items" })).toBeVisible();
}

/**
 * Gives back the stock this run's till sold, with its movements, so later stock checks and the
 * database tests count from the seed. The same way as `pnpm db:clean-test`: history is immutable,
 * so its triggers are off for this one transaction. One string, so it runs as one transaction.
 */
export const returnStock = (stamp: string) =>
  sql(`
    set local session_replication_role = replica;
    with sold as (
      delete from public.inventory_movements m
      using public.order_items i, public.fulfillment_groups g, public.orders o, public.devices d
      where m.order_item_id = i.id and i.fulfillment_group_id = g.id and g.order_id = o.id and o.pos_device_id = d.id and d.name = 'Till ${stamp}'
      returning m.inventory_location_id, m.variant_id, m.quantity),
    net as (select inventory_location_id, variant_id, sum(quantity) as quantity from sold group by 1, 2)
    update public.inventory_levels l set on_hand = l.on_hand - n.quantity
    from net n where l.inventory_location_id = n.inventory_location_id and l.variant_id = n.variant_id;
  `);

/** Admin → Devices lists what is in use: this run's devices are not. */
export const revokeDevices = (stamp: string) =>
  sql(
    `with mine as (select id from public.devices where name like '% ' || $1 and status <> 'revoked'),
          codes as (delete from private.device_pairing_codes where device_id in (select id from mine))
     update public.devices
     set status = 'revoked', revoked_at = now(), revoke_reason = 'Test device', token_hash_previous = null,
         previous_valid_until = null, signal_topic = private.random_topic()
     where id in (select id from mine)`,
    [stamp],
  );
