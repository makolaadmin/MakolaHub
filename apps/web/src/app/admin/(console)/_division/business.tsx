import type { DivisionCode } from "@makola/config";
import { Notice } from "@makola/ui";
import { AdminShell } from "@/components/admin/AdminShell";
import { OpeningHours } from "@/components/admin/settings/OpeningHours";
import { getLocationDetails } from "@/lib/admin/location-details-server";
import { divisionOutletSettings } from "@/lib/admin/outlet-settings-server";
import { getTaxRates } from "@/lib/admin/tax-server";
import { DIVISION_WORDS } from "@/lib/admin/division";
import { requireWorkspace } from "@/lib/auth/staff";

/**
 * Admin → Business (M3.1, ADR-066, ADR-075): the division's opening hours and
 * special days, with the location's contact, address and time zone beside them.
 * The admin also gets the location's sales tax rates (0060); the database refuses anyone else.
 */
export async function BusinessPage({ division }: { division: DivisionCode }) {
  const { context, instances } = await requireWorkspace(`admin.${division}`);
  const settings = await divisionOutletSettings(context.client, instances);
  const [details, tax] = settings
    ? await Promise.all([
        getLocationDetails(context.client, settings.division_location_id),
        getTaxRates(context.client),
      ])
    : [null, null];
  return (
    <AdminShell context={context} canvas>
      {settings ? (
        <OpeningHours settings={settings} details={details} tax={tax} />
      ) : (
        <Notice tone="warn">
          The {DIVISION_WORDS[division].name}&apos;s business details are not available to you.
        </Notice>
      )}
    </AdminShell>
  );
}
