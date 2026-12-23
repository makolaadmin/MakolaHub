"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Plus, X } from "lucide-react";
import { Button, Field, IconButton, Input, Notice, Panel, Select, Switch, Textarea } from "@makola/ui";
import type { DivisionCode } from "@makola/config";
import { DIVISION_WORDS, type Show } from "@/lib/admin/division";
import { productsPath } from "@/lib/admin/product-paths";
import { ruleLabel } from "@/lib/admin/option-rules";
import type { AdminOptionGroup } from "@/lib/admin/options";
import type { AdminAccess, AdminCategory, AdminProduct, InventoryMode, TaxCategory } from "@/lib/admin/catalogue";
import { saveProduct, type ProductFormState } from "@/lib/admin/catalogue-actions";
import { PageHeader } from "./PageHeader";
import styles from "./admin.module.css";

type EditableStatus = "active" | "draft" | "hidden";

interface SizeRow {
  key: number;
  id: string;
  name: string;
  price: string;
  /** The size's own photo: stored, or a local preview of a new file (0034). */
  photo: string | null;
  /** Store packs only (M5.1). */
  sku: string;
  barcode: string;
  /** What the price is for: "pack", or "lb" for loose weight sold at the counter (ADR-089). */
  per: string;
}

const NEW_SIZE = { id: "", name: "", price: "", photo: null, sku: "", barcode: "", per: "pack" };

const toPrice = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2));

/**
 * Create or edit a product (FR-M-01, FR-M-02, FR-M-07). One form, one Save. The Kitchen
 * sells sizes of a dish, with a prep time and options; the Store sells packs, each with
 * its own SKU and barcode (M5.1, ADR-083).
 */
export function ProductEditor({
  division,
  divisions,
  show,
  product,
  categories,
  taxCategories,
  defaultTaxId,
  access,
  optionGroups,
  attachedGroupIds,
}: {
  /** Whose product it is. */
  division: DivisionCode;
  /** The divisions the person sees: with both, the header says whose product this is. */
  divisions: readonly DivisionCode[];
  /** The list's Kitchen / Store choice, to go back to. */
  show: Show;
  product: AdminProduct | null;
  categories: AdminCategory[];
  taxCategories: TaxCategory[];
  defaultTaxId: string;
  access: AdminAccess;
  optionGroups: AdminOptionGroup[];
  attachedGroupIds: string[];
}) {
  const router = useRouter();
  const words = DIVISION_WORDS[division];
  const store = division === "store";
  const [state, action, pending] = useActionState<ProductFormState, FormData>(saveProduct, {});
  const [status, setStatus] = useState<EditableStatus>(
    product && product.status !== "archived" ? product.status : "active",
  );
  const [sizes, setSizes] = useState<SizeRow[]>(() =>
    product?.variants.length
      ? product.variants.map((v, i) => ({
          key: i,
          id: v.id,
          name: v.name,
          price: toPrice(v.priceCents),
          photo: v.imageUrl,
          sku: v.sku ?? "",
          barcode: v.barcode ?? "",
          per: v.soldBy === "unit" ? "pack" : v.unit,
        }))
      : [{ ...NEW_SIZE, key: 0, name: "Regular" }],
  );
  const [inventoryMode, setInventoryMode] = useState<InventoryMode>(
    // Groceries are counted; most dishes are made to order.
    product?.inventoryMode ?? (store ? "tracked" : "untracked"),
  );
  const [preview, setPreview] = useState<string | null>(product?.imageUrl ?? null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [groupIds, setGroupIds] = useState<string[]>(attachedGroupIds);

  const readOnly = !access.canEdit;
  const multiple = sizes.length > 1;
  const nextKey = () => Math.max(...sizes.map((s) => s.key)) + 1;
  const title = product ? product.name : "New product";
  const setSize = (key: number, change: Partial<SizeRow>) =>
    setSizes((rows) => rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  // The Store names its one pack too ("5 lb bag"); a dish's one size needs no name.
  const named = multiple || store;
  const label = (index: number, text: string) =>
    index === 0 ? text : <span className={store ? styles.packLabel : "sr-only"}>{text}</span>;

  return (
    <form
      className={styles.editorPage}
      action={action}
      noValidate
      onSubmit={(event) => {
        // Sent by hand: React clears a form after its action, which would lose what was
        // typed whenever the save is refused (a barcode already in use, a missing price).
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <PageHeader
        sticky
        title={title}
        actions={
          <>
            <Button type="button" variant="ghost" onClick={() => router.push(productsPath(show))}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving" disabled={readOnly}>
              {product ? "Save" : "Create product"}
            </Button>
          </>
        }
      >
        {divisions.length > 1 ? (
          <p className={styles.productsCount}>
            {words.name} {words.item}
          </p>
        ) : null}
      </PageHeader>

      {state.error ? (
        <p className={`${styles.flash} ${styles.flashError}`} role="alert">
          {state.error}
        </p>
      ) : null}
      {!access.canPrice && !readOnly ? (
        <Notice tone="warn">Prices need two-step verification. Sign in again to set them.</Notice>
      ) : null}

      {product ? <input type="hidden" name="offeringId" value={product.offeringId} /> : null}
      <input type="hidden" name="division" value={division} />
      <input type="hidden" name="show" value={show} />
      <input type="hidden" name="status" value={status} />

      <fieldset disabled={readOnly} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        <div className={styles.editor}>
          <div className={styles.column}>
            <Panel className={styles.card} title="Details">
              <div className={styles.fields}>
                <Field label="Name" required error={state.fields?.name}>
                  <Input name="name" defaultValue={product?.name ?? ""} maxLength={120} autoComplete="off" required />
                </Field>
                <Field label="Description" optional>
                  <Textarea name="description" defaultValue={product?.description ?? ""} maxLength={500} rows={3} />
                </Field>
              </div>
            </Panel>

            <Panel
              className={styles.card}
              title={store ? "Packs" : "Price"}
              actions={
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  icon={<Plus aria-hidden="true" />}
                  onClick={() =>
                    setSizes((rows) => [
                      ...rows.map((r) => (rows.length === 1 && r.name === "Regular" ? { ...r, name: "" } : r)),
                      { ...NEW_SIZE, key: nextKey() },
                    ])
                  }
                >
                  Add {words.size}
                </Button>
              }
            >
              <div className={styles.sizes} data-packs={store || undefined}>
                {sizes.map((size, index) => (
                  <div
                    key={size.key}
                    className={styles.sizeRow}
                    data-single={!multiple || undefined}
                    data-pack={store || undefined}
                  >
                    <input type="hidden" name="sizeId" value={size.id} />
                    {multiple ? (
                      // A photo for this size (0034), optional: without one it shows the product's photo.
                      <label
                        className={styles.sizePhoto}
                        data-has-image={size.photo ? true : undefined}
                        title={size.photo ? `Replace this ${words.size}'s photo` : `Add a photo for this ${words.size}`}
                      >
                        {size.photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={size.photo} alt="" />
                        ) : (
                          <ImagePlus aria-hidden="true" />
                        )}
                        <input
                          type="file"
                          name="sizePhoto"
                          accept="image/jpeg,image/png,image/webp"
                          aria-label={`Photo for ${size.name || `this ${words.size}`}`}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            if (file.size > 4 * 1024 * 1024) {
                              e.target.value = "";
                              setPhotoError("Photos can be up to 4 MB.");
                              return;
                            }
                            setPhotoError(null);
                            const url = URL.createObjectURL(file);
                            setSize(size.key, { photo: url });
                          }}
                        />
                      </label>
                    ) : null}
                    {named ? (
                      <Field
                        className={store ? styles.packName : undefined}
                        label={label(index, store ? "Pack" : "Size")}
                      >
                        <Input
                          name="sizeName"
                          value={!multiple && size.name === "Regular" ? "" : size.name}
                          placeholder={
                            store ? (index === 0 ? "5 lb bag" : "10 lb bag") : index === 0 ? "Regular" : "Large"
                          }
                          maxLength={80}
                          onChange={(e) => setSize(size.key, { name: e.target.value })}
                        />
                      </Field>
                    ) : (
                      <input type="hidden" name="sizeName" value={size.name || "Regular"} />
                    )}
                    <Field className={store ? styles.packPrice : undefined} label={label(named ? index : 1, "Price")}>
                      <Input
                        name="sizePrice"
                        prefix="$"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={size.price}
                        readOnly={!access.canPrice}
                        onChange={(e) => setSize(size.key, { price: e.target.value })}
                      />
                    </Field>
                    {store ? (
                      <>
                        <input type="hidden" name="sizePer" value={size.per} />
                        <Field className={styles.packPer} label={label(index, "Per")}>
                          <Select
                            value={size.per}
                            // Its stock is counted in this, so it stays once saved: remove the row and add another.
                            disabled={Boolean(size.id)}
                            title={
                              size.id
                                ? "Set when it was created. To change it, remove it and add a new one."
                                : undefined
                            }
                            onChange={(e) => {
                              const per = e.target.value;
                              const unnamed = !size.name || size.name === "Regular" || size.name === "Per lb";
                              setSize(size.key, { per, ...(unnamed ? { name: per === "lb" ? "Per lb" : "" } : {}) });
                            }}
                          >
                            <option value="pack">pack</option>
                            <option value={size.per === "pack" ? "lb" : size.per}>
                              {size.per === "pack" ? "lb" : size.per}
                            </option>
                          </Select>
                        </Field>
                        <Field className={styles.packBarcode} label={label(index, "Barcode")}>
                          <Input
                            name="sizeBarcode"
                            placeholder="Barcode"
                            inputMode="numeric"
                            autoComplete="off"
                            value={size.barcode}
                            maxLength={20}
                            onChange={(e) => setSize(size.key, { barcode: e.target.value })}
                            // A scanner types the code and presses Enter: that must not save the form.
                            onKeyDown={(e) => {
                              if (e.key === "Enter") e.preventDefault();
                            }}
                          />
                        </Field>
                        <Field className={styles.packSku} label={label(index, "SKU")}>
                          <Input
                            name="sizeSku"
                            placeholder="SKU"
                            autoComplete="off"
                            value={size.sku}
                            maxLength={64}
                            onChange={(e) => setSize(size.key, { sku: e.target.value })}
                          />
                        </Field>
                      </>
                    ) : null}
                    {multiple ? (
                      <IconButton
                        label={`Remove ${size.name || words.size}`}
                        icon={<X aria-hidden="true" />}
                        onClick={() => setSizes((rows) => rows.filter((r) => r.key !== size.key))}
                      />
                    ) : null}
                  </div>
                ))}
                {state.fields?.sizes ? (
                  <p className={styles.fieldError} role="alert">
                    {state.fields.sizes}
                  </p>
                ) : null}
                {sizes.some((s) => s.per !== "pack") ? (
                  <p className={styles.stockHint}>
                    Sold by weight at the till only: the cashier types the weight. Online needs a fixed pack.
                  </p>
                ) : null}
              </div>
            </Panel>

            <Panel className={styles.card} title="Organize">
              <div className={`${styles.fields} ${styles.organize}`} data-pair={store || undefined}>
                <Field label="Category">
                  <Select name="categoryId" defaultValue={product?.categoryIds[0] ?? ""}>
                    <option value="">None</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                {store ? null : (
                  <Field label="Prep time (min)" optional>
                    <Input
                      name="prepMinutes"
                      inputMode="numeric"
                      defaultValue={product?.prepMinutes ?? ""}
                      maxLength={3}
                    />
                  </Field>
                )}
                <Field label="Tax">
                  <Select name="taxCategoryId" defaultValue={product?.taxCategoryId ?? defaultTaxId}>
                    {taxCategories.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </Panel>

            {/* Options & extras (ADR-067): the groups this dish offers, in the order shown. */}
            {store ? null : (
              <Panel
                className={styles.card}
                title="Options & extras"
                actions={
                  <Link className={styles.cardLink} href="/kitchen/options">
                    Manage groups
                  </Link>
                }
              >
                <input type="hidden" name="optionGroupsShown" value="1" />
                {groupIds.map((id) => (
                  <input key={id} type="hidden" name="optionGroupId" value={id} />
                ))}
                {optionGroups.length === 0 ? (
                  <p className={styles.optionEmpty}>
                    No option groups yet. Create Protein, Extras or Sauces under Manage groups, then tick them here.
                  </p>
                ) : (
                  <ul className={styles.optionPick}>
                    {[
                      ...groupIds.map((id) => optionGroups.find((g) => g.id === id)).filter((g) => g !== undefined),
                      ...optionGroups.filter((g) => !groupIds.includes(g.id)),
                    ].map((g) => {
                      const on = groupIds.includes(g.id);
                      return (
                        <li key={g.id}>
                          <label className={styles.optionPickRow} data-on={on || undefined}>
                            <input
                              type="checkbox"
                              className={styles.check}
                              checked={on}
                              onChange={() =>
                                setGroupIds((ids) => (on ? ids.filter((x) => x !== g.id) : [...ids, g.id]))
                              }
                            />
                            <span className={styles.optionPickText}>
                              <span className={styles.optionPickName}>{g.name}</span>
                              <span className={styles.optionPickMeta}>
                                {ruleLabel(g.minSelect, g.maxSelect)} · {g.options.map((o) => o.name).join(", ")}
                              </span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>
            )}
          </div>

          <div className={styles.column}>
            <Panel className={styles.card} title="Photo">
              <label
                className={styles.photo}
                data-has-image={preview ? true : undefined}
                onDragOver={(e) => e.currentTarget.setAttribute("data-drag", "")}
                onDragLeave={(e) => e.currentTarget.removeAttribute("data-drag")}
                onDrop={(e) => e.currentTarget.removeAttribute("data-drag")}
              >
                {preview ? (
                  <>
                    {/* A local preview (blob URL) or the stored photo. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={preview} alt="" />
                    <span className={styles.photoChange}>
                      <ImagePlus aria-hidden="true" />
                      Replace photo
                    </span>
                  </>
                ) : (
                  <span className={styles.photoPrompt}>
                    <span className={styles.photoIcon}>
                      <ImagePlus aria-hidden="true" />
                    </span>
                    <span className={styles.photoTitle}>Add a photo</span>
                    <span className={styles.photoHint}>Drop it here or click · JPG, PNG, WebP · 4 MB</span>
                  </span>
                )}
                <input
                  type="file"
                  name="photo"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Photo"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    // The server checks again; this saves a long upload that would be refused.
                    if (file.size > 4 * 1024 * 1024) {
                      e.target.value = "";
                      setPhotoError("Photos can be up to 4 MB.");
                      return;
                    }
                    setPhotoError(null);
                    setPreview(URL.createObjectURL(file));
                  }}
                />
              </label>
              {photoError || state.fields?.photo ? (
                <p className={styles.fieldError} role="alert">
                  {photoError ?? state.fields?.photo}
                </p>
              ) : null}
            </Panel>

            <Panel className={styles.card} title="Status">
              {/* A regular dropdown, as in the products table (owner request, 2026-12-21). */}
              <Select
                className={styles.plainSelect}
                aria-label="Status"
                value={status}
                onChange={(event) => setStatus(event.target.value as EditableStatus)}
              >
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="hidden">Hidden</option>
              </Select>
            </Panel>

            <Panel className={styles.card} title="Stock">
              {/* Stock (M3.7, ADR-080): most dishes are made to order and untracked. */}
              <Select
                className={styles.plainSelect}
                name="inventoryMode"
                aria-label="Stock"
                aria-describedby="stock-hint"
                value={inventoryMode}
                onChange={(event) => setInventoryMode(event.target.value as InventoryMode)}
              >
                <option value="untracked">Don&apos;t track stock</option>
                <option value="tracked">Track · sold out at zero</option>
                <option value="tracked_allow_negative">Track · keep selling at zero</option>
              </Select>
              <p id="stock-hint" className={styles.stockHint}>
                {inventoryMode === "untracked"
                  ? store
                    ? "Always shows as available."
                    : "For dishes made to order."
                  : inventoryMode === "tracked"
                    ? "Shows Sold out online and at the till when none are left. Count it in Inventory → Stock levels."
                    : "Keeps selling when the count reaches zero and flags it in Stock levels."}
              </p>
            </Panel>

            <Panel className={styles.card} title="Sold on">
              <div className={`${styles.switches} ${styles.plainSwitches}`}>
                <Switch
                  name="online"
                  label={store ? "Online store" : "Online menu"}
                  defaultChecked={product?.availableOnline ?? true}
                />
                <Switch name="pos" label="POS" defaultChecked={product?.availablePos ?? true} />
                <Switch name="featured" label="Featured" defaultChecked={product?.isFeatured ?? false} />
              </div>
            </Panel>
          </div>
        </div>
      </fieldset>
    </form>
  );
}
