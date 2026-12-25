import { expect, type Page } from "@playwright/test";
import { sql } from "./auth-helpers";

/** An invoice lying askew on a dark table, as someone would photograph it. */
export async function invoicePhoto(page: Page, number: string): Promise<Buffer> {
  const paper = await page.context().newPage();
  await paper.setViewportSize({ width: 1280, height: 960 });
  await paper.setContent(`<body style="margin:0;height:960px;background:linear-gradient(120deg,#3a2c22,#251b14);display:grid;place-items:center">
    <div style="width:600px;height:800px;padding:40px;box-sizing:border-box;background:linear-gradient(100deg,#fbfaf6,#cfccc4);transform:rotate(6deg);font:20px/34px Arial;color:#222">
      <div style="font:700 34px/44px Arial">Accra Drinks</div>Invoice ${number}<hr>
      <div>24 × Chilled Sobolo &nbsp; 1.10 &nbsp; 26.40</div><div>2 × Onions, sack &nbsp; 18.00 &nbsp; 36.00</div><hr><b>Total 62.40</b></div></body>`);
  const photo = await paper.screenshot({ type: "jpeg", quality: 90 });
  await paper.close();
  return photo;
}

/** Takes a delivery in on Stock, without an invoice: the supplier is a new one unless it is listed. */
export async function receiveItems(
  page: Page,
  { supplier, items, note }: { supplier: string; items: { name: string; quantity: string }[]; note?: string },
) {
  const panel = page.getByRole("dialog", { name: "Receive items" });
  await expect(async () => {
    await page.getByRole("button", { name: "Receive items" }).click({ timeout: 1_000 });
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await panel.getByRole("combobox", { name: "Supplier" }).selectOption("new");
  await panel.getByRole("textbox", { name: "New supplier" }).fill(supplier);
  await panel.getByText("No invoice came").click();
  const finder = panel.getByRole("combobox", { name: "Add an item" });
  for (const { name, quantity } of items) {
    await finder.fill(name);
    await finder.press("Enter");
    // Chosen by name, its quantity comes next; Enter goes back to the finder.
    await page.keyboard.type(quantity);
    await page.keyboard.press("Enter");
    await expect(finder).toBeFocused();
  }
  if (note) await panel.getByLabel("Note").fill(note);
  await panel.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByText(`Delivery from ${supplier} received.`)).toBeVisible();
  await expect(panel).toHaveCount(0);
}

/**
 * Removes a spec's own deliveries, purchase orders and suppliers, by the start of the supplier's name. They are
 * append-only (triggers), so they go as db:clean-test removes test data: with triggers off.
 * The stock movements stay, without a supplier, unless the spec puts the counts back itself.
 */
export async function removeDeliveries(prefix: string, movements: "keep" | "remove") {
  if (!/^[\w ]{8,}$/.test(prefix)) throw new Error("the start of a test supplier's name");
  const mine = `select id from public.suppliers where name like '${prefix}%'`;
  const theirs = `select id from public.stock_deliveries where supplier_id in (${mine})`;
  await sql(`begin;
    set local session_replication_role = replica;
    delete from storage.objects where bucket_id = 'stock-invoices'
      and name in (select storage_path from public.stock_delivery_files where delivery_id in (${theirs}));
    delete from public.stock_delivery_payments where delivery_id in (${theirs});
    delete from public.stock_delivery_files where delivery_id in (${theirs});
    delete from public.stock_delivery_extras where delivery_id in (${theirs});
    delete from public.stock_delivery_lines where delivery_id in (${theirs});
    ${
      movements === "remove"
        ? `delete from public.inventory_movements where supplier_id in (${mine});`
        : `update public.inventory_movements set supplier_id = null where supplier_id in (${mine});`
    }
    delete from public.stock_deliveries where supplier_id in (${mine});
    delete from public.purchase_order_lines where order_id in
      (select id from public.purchase_orders where supplier_id in (${mine}));
    delete from public.purchase_orders where supplier_id in (${mine});
    delete from public.suppliers where name like '${prefix}%';
    commit;`);
}

/** Makes an item track stock at an outlet; what is returned puts its setting and its counts back. */
export async function trackStock(item: string, outlet: string): Promise<() => Promise<void>> {
  const { id, mode } = (
    await sql(
      `select o.id::text, o.inventory_mode::text as mode from public.division_offerings o
       join public.products p on p.id = o.product_id
       join public.division_locations dl on dl.division_id = o.division_id
       where p.name = $1 and dl.id = $2`,
      [item, outlet],
    )
  ).rows[0] as { id: string; mode: string };
  const levels = `from public.inventory_levels l
       join public.inventory_locations il on il.id = l.inventory_location_id and il.division_location_id = $2
       join public.product_variants v on v.id = l.variant_id
       join public.division_offerings o on o.product_id = v.product_id where o.id = $1`;
  const before = (
    await sql(`select l.inventory_location_id::text as place, l.variant_id::text, l.on_hand::text ${levels}`, [
      id,
      outlet,
    ])
  ).rows as { place: string; variant_id: string; on_hand: string }[];
  await sql("update public.division_offerings set inventory_mode = 'tracked_allow_negative' where id = $1", [id]);
  return async () => {
    await sql("update public.division_offerings set inventory_mode = $2::public.inventory_mode where id = $1", [
      id,
      mode,
    ]);
    if (before.length === 0) {
      await sql(
        `delete from public.inventory_levels where (inventory_location_id, variant_id) in
           (select l.inventory_location_id, l.variant_id ${levels})`,
        [id, outlet],
      );
    }
    for (const l of before) {
      await sql(
        "update public.inventory_levels set on_hand = $3 where inventory_location_id = $1 and variant_id = $2",
        [l.place, l.variant_id, l.on_hand],
      );
    }
  };
}

/**
 * Gives back the stock a spec's own orders took, by the contact's name, with its movements, so the
 * seed's stock never runs out and the database tests count from it. As till-helpers does for a till.
 */
export async function returnSold(...contacts: string[]) {
  if (!contacts.every((c) => /^[\w ]{8,}$/.test(c))) throw new Error("the contact name of a test order");
  await sql(`
    set local session_replication_role = replica;
    with sold as (
      delete from public.inventory_movements m
      using public.order_items i, public.fulfillment_groups g, public.orders o
      where m.order_item_id = i.id and i.fulfillment_group_id = g.id and g.order_id = o.id
        and o.contact_name in (${contacts.map((c) => `'${c}'`).join(", ")})
      returning m.inventory_location_id, m.variant_id, m.quantity),
    net as (select inventory_location_id, variant_id, sum(quantity) as quantity from sold group by 1, 2)
    update public.inventory_levels l set on_hand = l.on_hand - n.quantity
    from net n where l.inventory_location_id = n.inventory_location_id and l.variant_id = n.variant_id;
  `);
}
