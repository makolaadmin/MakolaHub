import type { Metadata } from "next";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { OrderingSettings } from "@/components/admin/settings/OrderingSettings";
import { kitchenOutletSettings } from "@/lib/admin/outlet-settings-server";
import { requireWorkspace } from "@/lib/auth/staff";
import { stripeConfig } from "@/lib/payments/stripe";

export const metadata: Metadata = { title: "Ordering · Makola Admin" };

/** Admin → Ordering (M3.1, ADR-066): pause, channels, timing, payment and handover, card payment (ADR-074). */
export default async function OrderingPage() {
  const { context, instances } = await requireWorkspace("admin.kitchen");
  const settings = await kitchenOutletSettings(context.client, instances);
  // Only whether Stripe is set up, and in which mode: never a key.
  const config = stripeConfig();
  const stripe = config.configured ? config.mode : null;
  return (
    <AdminShell context={context} canvas>
      {settings ? (
        <OrderingSettings settings={settings} stripe={stripe} />
      ) : (
        <Notice tone="warn">The Kitchen&apos;s ordering settings are not available to you.</Notice>
      )}
    </AdminShell>
  );
}
