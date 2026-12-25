"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, ShoppingBasket, Upload, UtensilsCrossed } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Button, Menu } from "@makola/ui";
import { DIVISION_WORDS, showOf } from "@/lib/admin/division";
import { newProductPath } from "@/lib/admin/product-paths";
import { useAdminFlash } from "./AdminFlash";
import { ProductImport } from "./ProductImport";
import styles from "./admin.module.css";

const ICONS = { kitchen: <UtensilsCrossed size={18} />, store: <ShoppingBasket size={18} /> };

/**
 * New product. The Kitchen's form and the Store's differ, so with both listed it asks whose
 * product it is; with one chosen in the filter it goes straight to that form (ADR-093).
 */
export function NewProductButton({
  editable,
  divisions,
}: {
  /** The divisions the person may add products to. */
  editable: readonly DivisionCode[];
  divisions: readonly DivisionCode[];
}) {
  const router = useRouter();
  const show = showOf(useSearchParams().get("show"), divisions);
  const chosen = show === "all" ? editable : editable.filter((d) => d === show);
  const only = chosen.length === 1 ? chosen[0] : editable.length === 1 ? editable[0] : undefined;
  if (only) {
    return (
      <Button
        variant="primary"
        icon={<Plus aria-hidden="true" />}
        onClick={() => router.push(newProductPath(only, show))}
      >
        New product
      </Button>
    );
  }
  return (
    <Menu
      label="New product"
      className={styles.newMenu}
      trigger={
        <>
          <Plus aria-hidden="true" /> New product
        </>
      }
      items={editable.map((d) => ({
        label: `${DIVISION_WORDS[d].name} ${DIVISION_WORDS[d].item}`,
        icon: ICONS[d],
        onSelect: () => router.push(newProductPath(d, show)),
      }))}
    />
  );
}

/** Import Store products from a spreadsheet, in a side panel (ADR-098); not while the list shows the Kitchen only. */
export function ImportProductsButton({ divisions }: { divisions: readonly DivisionCode[] }) {
  const show = showOf(useSearchParams().get("show"), divisions);
  const [open, setOpen] = useState(false);
  const { flash, region } = useAdminFlash();
  return (
    <>
      {show === "kitchen" ? null : (
        <Button icon={<Upload aria-hidden="true" />} onClick={() => setOpen(true)}>
          Import
        </Button>
      )}
      {open ? (
        <ProductImport
          onClose={() => setOpen(false)}
          onDone={(message) => {
            setOpen(false);
            flash(message);
          }}
        />
      ) : null}
      {region}
    </>
  );
}
