import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { browserUrl } from "@makola/database";
import { toDeliveries, toDelivery, type Delivery, type DeliveryPage } from "./deliveries";

type Client = StaffContext["client"];
type Loaded<T> = { ok: true; value: T } | { ok: false };

export const INVOICE_BUCKET = "stock-invoices";
const LINK_SECONDS = 600;

/** api.deliveries: one supplier's, at the person's own outlets, newest first. */
export async function loadDeliveries(
  client: Client,
  input: { supplierId: string; toPay: boolean; page: number },
): Promise<Loaded<DeliveryPage>> {
  const { data, error } = await client.rpc("deliveries", {
    p: { supplier_id: input.supplierId, to_pay: input.toPay, page: input.page },
  });
  if (error) return { ok: false };
  return { ok: true, value: toDeliveries(data as Record<string, unknown>) };
}

/** api.delivery, with a short link to each page of its invoice (storage's read policy decides). */
export async function loadDelivery(
  client: Client,
  id: string,
): Promise<Loaded<{ delivery: Delivery; links: Record<string, string> }>> {
  const { data, error } = await client.rpc("delivery", { p_id: id });
  if (error) return { ok: false };
  const delivery = toDelivery(data as Record<string, unknown>);
  const signed = delivery.files.length
    ? await client.storage.from(INVOICE_BUCKET).createSignedUrls([...delivery.files], LINK_SECONDS)
    : { data: [] };
  const links = Object.fromEntries(
    (signed.data ?? []).flatMap((d) =>
      d.signedUrl && d.path && !d.error ? [[d.path, browserUrl(d.signedUrl)] as const] : [],
    ),
  );
  return { ok: true, value: { delivery, links } };
}
