"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, Input, Notice, Panel, Select, Textarea } from "@makola/ui";
import {
  centsText,
  CONDITION_LABEL,
  CONDITIONS,
  LIVE_STATUSES,
  parseDollars,
  STATUS_LABEL,
  type Asset,
  type AssetSetup,
} from "@/lib/admin/assets";
import { saveAsset } from "@/lib/admin/asset-actions";
import adminStyles from "../admin.module.css";
import { DateField } from "../DateField";
import { PageHeader } from "../PageHeader";
import styles from "./assets.module.css";

type Problems = Partial<Record<string, string>>;

/**
 * Add an asset or change one (ADR-108), in the product editor's frame: Details, Purchase and
 * Notes on the left; Status and, for a new asset, where it starts on the right. Where an
 * existing asset is changes only by a move, and fewer pieces only by retiring some. The price
 * and the useful life are only for those who see costs; the database keeps them for others.
 */
export function AssetEditor({ setup, asset }: { setup: AssetSetup; asset: Asset | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [problems, setProblems] = useState<Problems>({});
  const [error, setError] = useState<string | null>(null);
  const costs = setup.can.costs;
  const [v, setV] = useState({
    name: asset?.name ?? "",
    categoryId: asset?.categoryId ?? "",
    quantity: String(asset?.quantity ?? 1),
    make: asset?.make ?? "",
    model: asset?.model ?? "",
    serialNumber: asset?.serialNumber ?? "",
    power: asset?.power ?? "",
    status: asset?.status ?? "in_use",
    condition: asset?.condition ?? "",
    notes: asset?.notes ?? "",
    placeId: "",
    divisionId: "",
    staffId: "",
    supplierId: asset?.supplierId ?? "",
    boughtOn: asset?.boughtOn ?? "",
    warrantyUntil: asset?.warrantyUntil ?? "",
    price: centsText(asset?.costs?.priceCents),
    life: asset?.costs?.usefulLifeMonths ? String(asset.costs.usefulLifeMonths) : "",
  });
  const set = (key: keyof typeof v) => (value: string) => {
    setV((old) => ({ ...old, [key]: value }));
    // The problem under a field goes once it is changed.
    const field = key.replace(/Id$/, "");
    if (problems[field]) setProblems((p) => ({ ...p, [field]: undefined }));
  };
  const category = setup.categories.find((c) => c.id === v.categoryId);
  const categories = setup.categories.filter((c) => c.isActive || c.id === asset?.categoryId);
  const suppliers = setup.suppliers.filter((s) => s.isActive || s.id === asset?.supplierId);
  const places = setup.places.filter((p) => p.isActive);
  const back = asset ? `/assets/${asset.id}` : "/assets";

  const save = () => {
    setError(null);
    const quantity = Number(v.quantity.trim());
    const price = costs ? parseDollars(v.price) : null;
    const life = v.life.trim() ? Number(v.life.trim()) : null;
    const found: Problems = {};
    if (!v.name.trim()) found.name = "Give the asset a name";
    if (!v.categoryId) found.category = "Choose a category";
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99_999) found.quantity = "A whole number from 1";
    else if (asset && quantity < asset.quantity)
      found.quantity = `At least ${asset.quantity}: fewer pieces are retired, not typed in`;
    if (price === undefined) found.price = "Like 1200.00";
    if (costs && life !== null && (!Number.isInteger(life) || life < 1 || life > 600))
      found.life = "Months, from 1 to 600";
    if (v.boughtOn && v.boughtOn > setup.location.today) found.boughtOn = "This day has not come yet";
    setProblems(found);
    if (Object.keys(found).length > 0) return;

    start(async () => {
      const result = await saveAsset({
        ...(asset
          ? { id: asset.id, version: asset.version }
          : {
              locationId: setup.location.id,
              placeId: v.placeId || null,
              divisionId: v.divisionId || null,
              staffId: v.staffId || null,
            }),
        name: v.name,
        categoryId: v.categoryId,
        quantity,
        make: v.make,
        model: v.model,
        serialNumber: v.serialNumber,
        power: v.power,
        status: v.status,
        condition: v.condition || null,
        notes: v.notes,
        supplierId: v.supplierId || null,
        boughtOn: v.boughtOn || null,
        warrantyUntil: v.warrantyUntil || null,
        ...(costs ? { priceCents: price ?? null, usefulLifeMonths: life } : {}),
      });
      if (!result.ok) {
        if (result.field) setProblems({ [result.field]: result.error });
        else setError(result.error ?? "Something went wrong.");
        return;
      }
      router.push(`/assets/${result.id}?saved=${asset ? "changed" : "added"}`);
    });
  };

  return (
    <form
      className={`${adminStyles.editorPage} ${styles.detail}`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <PageHeader
        sticky
        title={asset ? `Edit ${asset.name}` : "New asset"}
        actions={
          <>
            <Button type="button" variant="ghost" onClick={() => router.push(back)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving…">
              {asset ? "Save" : "Add asset"}
            </Button>
          </>
        }
      />

      {error ? <Notice tone="bad">{error}</Notice> : null}

      <div className={adminStyles.editor}>
        <div className={adminStyles.column}>
          <Panel className={adminStyles.card} title="Details">
            <div className={styles.fields}>
              <Field label="Name" required error={problems.name}>
                <Input
                  maxLength={120}
                  placeholder="e.g. Double deep fryer"
                  value={v.name}
                  onChange={(e) => set("name")(e.target.value)}
                />
              </Field>
              <div className={styles.pair}>
                <Field label="Category" required error={problems.category}>
                  <Select value={v.categoryId} onChange={(e) => set("categoryId")(e.target.value)}>
                    <option value="" disabled>
                      Choose…
                    </option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Quantity" required error={problems.quantity}>
                  <Input inputMode="numeric" value={v.quantity} onChange={(e) => set("quantity")(e.target.value)} />
                </Field>
              </div>
              <div className={styles.pair}>
                <Field label="Make">
                  <Input
                    maxLength={80}
                    placeholder="Frymaster"
                    value={v.make}
                    onChange={(e) => set("make")(e.target.value)}
                  />
                </Field>
                <Field label="Model">
                  <Input
                    maxLength={80}
                    placeholder="MJ35"
                    value={v.model}
                    onChange={(e) => set("model")(e.target.value)}
                  />
                </Field>
              </div>
              <div className={styles.pair}>
                <Field label="Serial number">
                  <Input
                    maxLength={80}
                    autoComplete="off"
                    value={v.serialNumber}
                    onChange={(e) => set("serialNumber")(e.target.value)}
                  />
                </Field>
                <Field label="Power">
                  <Input
                    maxLength={40}
                    placeholder="Gas, 120 V"
                    value={v.power}
                    onChange={(e) => set("power")(e.target.value)}
                  />
                </Field>
              </div>
            </div>
          </Panel>

          <Panel className={adminStyles.card} title="Purchase">
            <div className={styles.fields}>
              <Field label="Supplier">
                <Select value={v.supplierId} onChange={(e) => set("supplierId")(e.target.value)}>
                  <option value="">None</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className={styles.pair}>
                <Field label="Bought on" error={problems.boughtOn}>
                  <DateField
                    value={v.boughtOn}
                    onChange={set("boughtOn")}
                    max={setup.location.today}
                    today={setup.location.today}
                    aria-label="Bought on"
                  />
                </Field>
                <Field label="Warranty until">
                  <DateField
                    value={v.warrantyUntil}
                    onChange={set("warrantyUntil")}
                    today={setup.location.today}
                    aria-label="Warranty until"
                  />
                </Field>
              </div>
              {costs ? (
                <div className={styles.pair}>
                  <Field label={Number(v.quantity) > 1 ? "Price each" : "Price"} error={problems.price}>
                    <Input
                      inputMode="decimal"
                      autoComplete="off"
                      prefix="$"
                      placeholder="0.00"
                      value={v.price}
                      onChange={(e) => set("price")(e.target.value)}
                    />
                  </Field>
                  <Field label="Useful life, months" error={problems.life}>
                    <Input
                      inputMode="numeric"
                      placeholder={category?.usefulLifeMonths ? String(category.usefulLifeMonths) : undefined}
                      value={v.life}
                      onChange={(e) => set("life")(e.target.value)}
                    />
                  </Field>
                </div>
              ) : null}
            </div>
          </Panel>

          <Panel className={adminStyles.card} title="Notes">
            <Textarea
              aria-label="Notes"
              maxLength={4000}
              rows={4}
              value={v.notes}
              onChange={(e) => set("notes")(e.target.value)}
            />
          </Panel>
        </div>

        <div className={adminStyles.column}>
          <Panel className={adminStyles.card} title="Status">
            <div className={styles.fields}>
              <Select aria-label="Status" value={v.status} onChange={(e) => set("status")(e.target.value)}>
                {LIVE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </Select>
              <Field label="Condition">
                <Select value={v.condition} onChange={(e) => set("condition")(e.target.value)}>
                  <option value="">Not set</option>
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {CONDITION_LABEL[c]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </Panel>

          {asset ? null : (
            <Panel className={adminStyles.card} title="Where">
              <div className={styles.fields}>
                <Field label="Place" error={problems.place}>
                  <Select value={v.placeId} onChange={(e) => set("placeId")(e.target.value)}>
                    <option value="">No place</option>
                    {places.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                {setup.divisions.length > 0 ? (
                  <Field label="Division" error={problems.division}>
                    <Select value={v.divisionId} onChange={(e) => set("divisionId")(e.target.value)}>
                      <option value="">Whole location</option>
                      {setup.divisions.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
                <Field label="Person" error={problems.staff}>
                  <Select value={v.staffId} onChange={(e) => set("staffId")(e.target.value)}>
                    <option value="">Nobody</option>
                    {setup.staff.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </form>
  );
}
