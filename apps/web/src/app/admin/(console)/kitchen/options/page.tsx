import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { OptionsManager } from "@/components/admin/OptionsManager";
import { getAccess } from "@/lib/admin/catalogue";
import { listOptionGroups } from "@/lib/admin/options";
import { requireWorkspace } from "@/lib/auth/staff";
import styles from "@/components/admin/admin.module.css";

export const metadata: Metadata = { title: "Options & extras · Makola Admin" };

/** Options & extras (ADR-067): the Kitchen's choice groups, in the products page's frame. */
export default async function OptionsPage() {
  const { context, instances } = await requireWorkspace("admin.kitchen", { permission: "catalogue.view" });
  const divisionId = instances[0]!.division_id!;
  const [groups, access] = await Promise.all([
    listOptionGroups(context.client, divisionId),
    getAccess(context.client, divisionId),
  ]);
  return (
    <AdminShell context={context} canvas>
      <div className={styles.productsPage}>
        <OptionsManager groups={groups} access={access} />
      </div>
    </AdminShell>
  );
}
