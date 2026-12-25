"use client";

import { useTransition } from "react";
import { exportCustomers } from "@/lib/admin/customer-export-actions";
import { useAdminFlash } from "../AdminFlash";
import { ExportButton } from "../ExportButton";
import { saveCsv } from "../saveCsv";

/** Customers → Export (ADR-126): what the search and filters find, for a manager. */
export function ExportCustomersButton(props: { query: string; blocked: boolean; type: string | null }) {
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  return (
    <>
      <ExportButton
        pending={pending}
        onClick={() =>
          start(async () => {
            const result = await exportCustomers(props);
            if (!result.ok) return flash(result.error, "bad");
            saveCsv(result.csv, result.filename);
          })
        }
      />
      {region}
    </>
  );
}
