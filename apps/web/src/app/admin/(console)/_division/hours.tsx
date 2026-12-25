import type { DivisionCode } from "@makola/config";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { DivisionSelect } from "@/components/admin/DivisionSelect";
import styles from "@/components/admin/admin.module.css";
import { OpeningHours } from "@/components/admin/settings/OpeningHours";
import { divisionOutletSettings } from "@/lib/admin/outlet-settings-server";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { divisionsForPage } from "@/lib/admin/division-server";
import { requireWorkspace } from "@/lib/auth/staff";

/**
 * Admin → Opening hours (M3.1, ADR-066): the division's opening hours and special days.
 * What the divisions share is under Administration → Settings (ADR-107).
 */
export async function HoursPage({ division }: { division: DivisionCode }) {
  const { context, instances } = await requireWorkspace(`admin.${division}`);
  const [settings, divisions] = await Promise.all([
    divisionOutletSettings(context.client, instances),
    divisionsForPage("settings.view", "orders.view"),
  ]);
  return (
    <AdminShell context={context} canvas>
      {settings ? (
        <OpeningHours divisions={divisions} settings={settings} />
      ) : (
        <div className={styles.productsPage}>
          <header className={styles.productsHead}>
            <h1 className={styles.productsTitle}>Opening hours</h1>
            <DivisionSelect divisions={divisions} page="hours" />
          </header>
          <Notice tone="warn">
            The {DIVISION_WORDS[division].name}&apos;s opening hours are not available to you.
          </Notice>
        </div>
      )}
    </AdminShell>
  );
}
