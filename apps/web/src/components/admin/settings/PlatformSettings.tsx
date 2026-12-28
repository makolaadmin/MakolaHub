"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Select, Switch } from "@makola/ui";
import { useAdminFlash } from "@/components/admin/AdminFlash";
import adminStyles from "@/components/admin/admin.module.css";
import {
  currencyLabel,
  detailsForm,
  detailsPayload,
  zoneLabel,
  type DetailsForm,
  type LocationDetails,
} from "@/lib/admin/location-details";
import { saveLocationDetails } from "@/lib/admin/location-details-actions";
import type { AdminColor } from "@/lib/admin/color";
import { saveAdminColor, saveStockCountApproval, saveTillRegistration } from "@/lib/admin/outlet-settings-actions";
import type { TaxRates } from "@/lib/admin/tax";
import { ColorChoice } from "./ColorChoice";
import { SalesTax } from "./SalesTax";
import { ZelleCode } from "./ZelleCode";
import styles from "./settings.module.css";

/**
 * Admin → Administration → Settings (ADR-107), for the admin only: what the Kitchen and
 * the Store share. The phone and the address are the ones the customer sites, receipts
 * and emails show. Each division's own hours are under Opening hours and its own order rules
 * under Ordering; nothing is on two pages. Sales tax saves in its own dialogs.
 */
export function PlatformSettings({
  outletId,
  details,
  tillsRegistered,
  countsApproved,
  tax,
  color: savedColor,
  zelleCode,
  payments,
}: {
  outletId: string;
  details: LocationDetails;
  tillsRegistered: boolean;
  /** A count from the stock tablet waits for a manager. */
  countsApproved: boolean;
  tax: TaxRates | null;
  color: AdminColor;
  zelleCode: string | null;
  /** How online card payment stands; the server draws it. */
  payments: ReactNode;
}) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  const page = useRef<HTMLDivElement>(null);
  const [base, setBase] = useState(() => detailsForm(details));
  const [form, setForm] = useState(base);
  const [tillBase, setTillBase] = useState(tillsRegistered);
  const [tillOnly, setTillOnly] = useState(tillBase);
  const [approveBase, setApproveBase] = useState(countsApproved);
  const [approve, setApprove] = useState(approveBase);
  const [colorBase, setColorBase] = useState(savedColor);
  const [color, setColor] = useState(colorBase);
  const edit = details.can_edit;
  const detailsDirty = JSON.stringify(form) !== JSON.stringify(base);
  const tillDirty = tillOnly !== tillBase;
  const approveDirty = approve !== approveBase;
  const colorDirty = color !== colorBase;

  // The whole of Admin shows the color being tried; leaving without saving puts the old one back.
  useEffect(() => {
    const frame = page.current?.closest("[data-admin-color]");
    frame?.setAttribute("data-admin-color", color);
    return () => frame?.setAttribute("data-admin-color", colorBase);
  }, [color, colorBase]);

  const field = (key: keyof DetailsForm) => ({
    name: key,
    value: form[key],
    disabled: !edit,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const value = key === "state" ? e.target.value.toUpperCase() : e.target.value;
      setForm((f) => ({ ...f, [key]: value }));
    },
  });

  const save = () => {
    const result = detailsPayload(form, details.time_zones);
    if (detailsDirty && "problem" in result) {
      flash(result.problem, "bad");
      page.current?.querySelector<HTMLElement>(`[name="${result.field}"]`)?.focus();
      return;
    }
    start(async () => {
      if (detailsDirty && "payload" in result) {
        const saved = await saveLocationDetails(outletId, result.payload);
        if (!saved.ok) return flash(saved.error ?? "Something went wrong.", "bad");
        setBase(form);
      }
      if (tillDirty) {
        const saved = await saveTillRegistration(details.location_id, tillOnly);
        if (!saved.ok) return flash(saved.error ?? "Something went wrong.", "bad");
        setTillBase(tillOnly);
      }
      if (approveDirty) {
        const saved = await saveStockCountApproval(details.location_id, approve);
        if (!saved.ok) return flash(saved.error ?? "Something went wrong.", "bad");
        setApproveBase(approve);
      }
      if (colorDirty) {
        const saved = await saveAdminColor(color);
        if (!saved.ok) return flash(saved.error ?? "Something went wrong.", "bad");
        setColorBase(color);
      }
      flash("Settings saved.");
      router.refresh();
    });
  };

  return (
    <div ref={page} className={`${styles.page} ${styles.wide}`}>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Settings</h1>
        {edit ? (
          <div className={adminStyles.headActions}>
            <Button
              variant="primary"
              disabled={!detailsDirty && !tillDirty && !approveDirty && !colorDirty}
              pending={pending}
              onClick={save}
            >
              Save changes
            </Button>
          </div>
        ) : null}
      </header>

      <div className={styles.layout}>
        <div className={styles.main}>
          <section className={styles.card} aria-labelledby="contact-title">
            <div className={styles.cardHead}>
              <h2 id="contact-title">Contact and address</h2>
            </div>
            <div className={styles.block}>
              <div className={styles.pair}>
                <Field label="Phone">
                  <Input type="tel" inputMode="tel" autoComplete="off" {...field("phone")} />
                </Field>
                <Field label="Email">
                  <Input type="email" autoComplete="off" {...field("email")} />
                </Field>
              </div>
              <div className={styles.street}>
                <Field label="Street address">
                  <Input autoComplete="off" maxLength={120} {...field("line1")} />
                </Field>
                <Field label="Suite, unit">
                  <Input autoComplete="off" maxLength={120} {...field("line2")} />
                </Field>
              </div>
              <div className={styles.place}>
                <Field label="City">
                  <Input autoComplete="off" maxLength={80} {...field("city")} />
                </Field>
                <Field label="State">
                  <Input autoComplete="off" maxLength={2} {...field("state")} />
                </Field>
                <Field label="ZIP code">
                  <Input autoComplete="off" inputMode="numeric" maxLength={10} {...field("zip")} />
                </Field>
              </div>
            </div>
          </section>
          {tax ? <SalesTax tax={tax} flash={flash} /> : null}
          {payments}
        </div>

        <aside className={styles.aside} aria-label="Color, region, tills, stock counts and Zelle">
          <ColorChoice value={color} disabled={!edit} onChange={setColor} />
          <section className={styles.card} aria-labelledby="region-title">
            <div className={styles.cardHead}>
              <h2 id="region-title">Region</h2>
            </div>
            <div className={styles.block}>
              <Field label="Time zone">
                <Select {...field("timezone")}>
                  {details.time_zones.map((z) => (
                    <option key={z} value={z}>
                      {zoneLabel(z)}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Currency">
                <Select value={details.currency} disabled>
                  <option value={details.currency}>{currencyLabel(details.currency)}</option>
                </Select>
              </Field>
            </div>
          </section>
          <section className={styles.card} aria-labelledby="tills-title">
            <div className={styles.cardHead}>
              <h2 id="tills-title">Tills</h2>
            </div>
            <div className={styles.block}>
              <Switch
                label="Registered tills only"
                checked={tillOnly}
                disabled={!edit}
                onChange={(e) => setTillOnly(e.target.checked)}
              />
            </div>
          </section>
          <section className={styles.card} aria-labelledby="counts-title">
            <div className={styles.cardHead}>
              <h2 id="counts-title">Stock counts</h2>
            </div>
            <div className={styles.block}>
              <Switch
                label="A manager approves each count"
                checked={approve}
                disabled={!edit}
                onChange={(e) => setApprove(e.target.checked)}
              />
            </div>
          </section>
          <ZelleCode locationId={details.location_id} code={zelleCode} flash={flash} />
        </aside>
      </div>
      {region}
    </div>
  );
}
