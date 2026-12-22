"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Plus, X } from "lucide-react";
import { Button, Field, IconButton, Input, Notice, Panel, Select, Switch, Textarea } from "@makola/ui";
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
}

const toPrice = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2));

/** Create or edit a Kitchen product (FR-M-01, FR-M-02, FR-M-07). One form, one Save. */
export function ProductEditor({
  product,
  categories,
  taxCategories,
  defaultTaxId,
  access,
  optionGroups,
  attachedGroupIds,
}: {
  product: AdminProduct | null;
  categories: AdminCategory[];
  taxCategories: TaxCategory[];
  defaultTaxId: string;
  access: AdminAccess;
  optionGroups: AdminOptionGroup[];
  attachedGroupIds: string[];
}) {
  const router = useRouter();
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
        }))
      : [{ key: 0, id: "", name: "Regular", price: "", photo: null }],
  );
  const [inventoryMode, setInventoryMode] = useState<InventoryMode>(product?.inventoryMode ?? "untracked");
  const [preview, setPreview] = useState<string | null>(product?.imageUrl ?? null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [groupIds, setGroupIds] = useState<string[]>(attachedGroupIds);

  const readOnly = !access.canEdit;
  const multiple = sizes.length > 1;
  const nextKey = () => Math.max(...sizes.map((s) => s.key)) + 1;
  const title = product ? product.name : "New product";

  return (
    <form className={styles.editorPage} action={action} noValidate>
      <PageHeader
        sticky
        title={title}
        actions={
          <>
            <Button type="button" variant="ghost" onClick={() => router.push("/kitchen/products")}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" pending={pending} pendingLabel="Saving" disabled={readOnly}>
              {product ? "Save" : "Create product"}
            </Button>
          </>
        }
      />

      {state.error ? (
        <p className={`${styles.flash} ${styles.flashError}`} role="alert">
          {state.error}
        </p>
      ) : null}
      {!access.canPrice && !readOnly ? (
        <Notice tone="warn">Prices need two-step verification. Sign in again to set them.</Notice>
      ) : null}

      {product ? <input type="hidden" name="offeringId" value={product.offeringId} /> : null}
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
              title="Price"
              actions={
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  icon={<Plus aria-hidden="true" />}
                  onClick={() =>
                    setSizes((rows) => [
                      ...rows.map((r) => (rows.length === 1 && r.name === "Regular" ? { ...r, name: "" } : r)),
                      { key: nextKey(), id: "", name: "", price: "", photo: null },
                    ])
                  }
                >
                  Add size
                </Button>
              }
            >
              <div className={styles.sizes}>
                {sizes.map((size, index) => (
                  <div key={size.key} className={styles.sizeRow} data-single={!multiple || undefined}>
                    <input type="hidden" name="sizeId" value={size.id} />
                    {multiple ? (
                      // A photo for this size (0034), optional: without one it shows the product's photo.
                      <label
                        className={styles.sizePhoto}
                        data-has-image={size.photo ? true : undefined}
                        title={size.photo ? "Replace this size's photo" : "Add a photo for this size"}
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
                          aria-label={`Photo for ${size.name || "this size"}`}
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
                            setSizes((rows) => rows.map((r) => (r.key === size.key ? { ...r, photo: url } : r)));
                          }}
                        />
                      </label>
                    ) : null}
                    {multiple ? (
                      <Field label={index === 0 ? "Size" : <span className="sr-only">Size</span>}>
                        <Input
                          name="sizeName"
                          value={size.name}
                          placeholder={index === 0 ? "Regular" : "Large"}
                          maxLength={80}
                          onChange={(e) =>
                            setSizes((rows) =>
                              rows.map((r) => (r.key === size.key ? { ...r, name: e.target.value } : r)),
                            )
                          }
                        />
                      </Field>
                    ) : (
                      <input type="hidden" name="sizeName" value={size.name || "Regular"} />
                    )}
                    <Field label={multiple && index === 0 ? "Price" : <span className="sr-only">Price</span>}>
                      <Input
                        name="sizePrice"
                        prefix="$"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={size.price}
                        readOnly={!access.canPrice}
                        onChange={(e) =>
                          setSizes((rows) =>
                            rows.map((r) => (r.key === size.key ? { ...r, price: e.target.value } : r)),
                          )
                        }
                      />
                    </Field>
                    {multiple ? (
                      <IconButton
                        label={`Remove ${size.name || "size"}`}
                        icon={<X aria-hidden="true" />}
                        onClick={() => setSizes((rows) => rows.filter((r) => r.key !== size.key))}
                      />
                    ) : null}
                  </div>
                ))}
                {state.fields?.sizes ? <p className={styles.fieldError}>{state.fields.sizes}</p> : null}
              </div>
            </Panel>

            <Panel className={styles.card} title="Organize">
              <div className={`${styles.fields} ${styles.organize}`}>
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
                <Field label="Prep time (min)" optional>
                  <Input
                    name="prepMinutes"
                    inputMode="numeric"
                    defaultValue={product?.prepMinutes ?? ""}
                    maxLength={3}
                  />
                </Field>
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
                            onChange={() => setGroupIds((ids) => (on ? ids.filter((x) => x !== g.id) : [...ids, g.id]))}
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
                  ? "For dishes made to order."
                  : inventoryMode === "tracked"
                    ? "Shows Sold out online and at the till when none are left. Count it in Inventory → Stock levels."
                    : "Keeps selling when the count reaches zero and flags it in Stock levels."}
              </p>
            </Panel>

            <Panel className={styles.card} title="Sold on">
              <div className={`${styles.switches} ${styles.plainSwitches}`}>
                <Switch name="online" label="Online menu" defaultChecked={product?.availableOnline ?? true} />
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
