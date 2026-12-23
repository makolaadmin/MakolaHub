import type { DivisionCode } from "@makola/config";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { OrderingSettings } from "@/components/admin/settings/OrderingSettings";
import { divisionOutletSettings } from "@/lib/admin/outlet-settings-server";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { requireWorkspace } from "@/lib/auth/staff";
import { stripeConfig } from "@/lib/payments/stripe";

/** Admin → Ordering (M3.1, ADR-066): pause, channels, timing, payment and handover, card payment (ADR-074). */
export async function OrderingPage({ division }: { division: DivisionCode }) {
  const { context, instances } = await requireWorkspace(`admin.${division}`);
  const settings = await divisionOutletSettings(context.client, instances);
  // Only whether Stripe is set up, and in which mode: never a key.
  const config = stripeConfig();
  const stripe = config.configured ? config.mode : null;
  return (
    <AdminShell context={context} canvas>
      {settings ? (
        <OrderingSettings settings={settings} stripe={stripe} />
      ) : (
        <Notice tone="warn">
          The {DIVISION_WORDS[division].name}&apos;s ordering settings are not available to you.
        </Notice>
      )}
    </AdminShell>
  );
}
