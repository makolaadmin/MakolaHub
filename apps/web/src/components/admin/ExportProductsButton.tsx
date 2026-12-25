"use client";

import { useTransition } from "react";
import { exportProducts } from "@/lib/admin/product-export-actions";
import { useAdminFlash } from "./AdminFlash";
import { ExportButton } from "./ExportButton";
import { saveCsv } from "./saveCsv";

/** Products → Export (ADR-126): every product of the divisions shown, with each one's price. */
export function ExportProductsButton() {
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  return (
    <>
      <ExportButton
        pending={pending}
        onClick={() =>
          start(async () => {
            const result = await exportProducts();
            if (!result.ok) return flash(result.error, "bad");
            saveCsv(result.csv, result.filename);
          })
        }
      />
      {region}
    </>
  );
}
