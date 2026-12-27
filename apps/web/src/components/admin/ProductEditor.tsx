"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Plus, X } from "lucide-react";
import { Button, Field, IconButton, Input, Notice, Panel, Select, Switch, Textarea } from "@makola/ui";
import type { DivisionCode } from "@makola/config";
import { DIVISION_WORDS, type Show } from "@/lib/admin/division";
import { productsPath } from "@/lib/admin/product-paths";
import type { AdminOptionGroup } from "@/lib/admin/options";
import type { AdminAccess, AdminCategory, AdminProduct, InventoryMode, TaxCategory } from "@/lib/admin/catalogue";
import { saveProduct, type ProductFormState } from "@/lib/admin/catalogue-actions";
import { soundRefused, useScanner } from "@/components/staff/useScanner";
import { byBarcode } from "@/lib/barcode";
import { useAdminFlash } from "./AdminFlash";
import { BrandField } from "./BrandField";
import { fitPhotos, PICTURE_UNREADABLE } from "@/lib/admin/shrink-photo";
import { MorePhotos } from "./MorePhotos";
import { PageHeader } from "./PageHeader";
import styles from "./admin.module.css";

type EditableStatus = "active" | "draft" | "hidden";

interface SizeRow {
  key: number;
  id: string;
  name: string;
  price: string;
  /** Its price in the other division, when that one sells it too (ADR-100). */
  otherPrice: string;
  /** The size's own photo: stored, or a local preview of a new file (0034). */
  photo: string | null;
  /** The product code (PLU) and the barcode, for either division (ADR-153). */
  sku: string;
  barcode: string;
  /** What the price is for: "pack", or "lb" for loose weight sold at the counter (ADR-089). */
  per: string;
  /** Kitchen sizes only (ADR-146): pieces in one, or empty. */
  pieces: string;
}

const NEW_SIZE = {
  id: "",
  name: "",
  price: "",
  otherPrice: "",
  photo: null,
  sku: "",
  barcode: "",
  per: "pack",
  pieces: "",
};

/** Names nobody typed: a product sold in one size only, or loose by the lb. */
const isUnnamed = (name: string) => !name || name === "Regular" || name === "Per lb";

const toPrice = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2));

/**
 * Create or edit a product (FR-M-01, FR-M-02, FR-M-07). One form, one Save. The Kitchen
 * sells sizes of a dish, with a prep time and options; the Store sells products, in named packs
 * only when someone adds them (M5.1, ADR-083). Both may have a barcode and a product code.
 */
export function ProductEditor({
  division,
  divisions,
  show,
  product,
  alsoIn = null,
  categories,
  brands,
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
  /** The other division when it sells this too and the person prices both: a new size needs its price there. */
  alsoIn?: { division: DivisionCode; prices: Readonly<Record<string, number>> } | null;
  categories: AdminCategory[];
  /** The Store's brands, for its Brand box; none for a dish. */
  brands: readonly string[];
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
          otherPrice: toPrice(alsoIn?.prices[v.id] ?? null),
          photo: v.imageUrl,
          sku: v.sku ?? "",
          barcode: v.barcode ?? "",
          per: v.soldBy === "unit" ? "pack" : v.unit,
          pieces: v.pieces === null ? "" : String(v.pieces),
        }))
      : [{ ...NEW_SIZE, key: 0, name: "Regular" }],
  );
  const [inventoryMode, setInventoryMode] = useState<InventoryMode>(
    // Groceries are counted; most dishes are made to order.
    product?.inventoryMode ?? (store ? "tracked" : "untracked"),
  );
  const [preview, setPreview] = useState<string | null>(product?.imageUrl ?? null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  /** The photos are being made smaller, before the save itself: a second press must not send another. */
  const [shrinking, setShrinking] = useState(false);
  const preparing = useRef(false);
  const [groupIds, setGroupIds] = useState<string[]>(attachedGroupIds);

  // A refused save pops up where the person is looking, and goes to the field it is about.
  const { flash, region } = useAdminFlash();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const field = (["name", "sizes", "photo"] as const).find((key) => state.fields?.[key]);
    const message = state.error ?? (field && state.fields?.[field]);
    if (!message) return;
    flash(message, "bad");
    if (!field) return;
    const sizeInput = /barcode/i.test(message)
      ? "sizeBarcode"
      : /product code/i.test(message)
        ? "sizeSku"
        : /(Kitchen|Store) price/.test(message)
          ? "sizeOtherPrice"
          : /^Pieces/.test(message)
            ? "sizePieces"
            : "sizePrice";
    const input = field === "sizes" ? (/name/i.test(message) ? "sizeName" : sizeInput) : field;
    const boxes = [...(form.current?.querySelectorAll<HTMLInputElement>(`input[name="${input}"]`) ?? [])];
    // A code may stay empty; a name or a price is what is missing.
    const empty = /Barcode|Sku|Pieces/.test(input) ? undefined : boxes.find((box) => !box.value.trim());
    (empty ?? boxes[0])?.focus();
  }, [state, flash]);

  const readOnly = !access.canEdit;
  const multiple = sizes.length > 1;
  const otherName = alsoIn && sizes.some((s) => !s.id) ? DIVISION_WORDS[alsoIn.division].name : null;
  const byWeight = sizes.some((s) => s.per !== "pack");
  // Nothing has been counted yet, so a tracked product is sold out until it is.
  const uncounted = inventoryMode === "tracked" && (product?.inventoryMode ?? "untracked") === "untracked";
  const nextKey = () => Math.max(...sizes.map((s) => s.key)) + 1;
  const title = product ? product.name : "New product";
  const setSize = (key: number, change: Partial<SizeRow>) =>
    setSizes((rows) => rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  // One price needs no name. The Store may name its one pack too ("5 lb bag"), but only when asked to.
  const [packs, setPacks] = useState(() => store && sizes.some((s) => !isUnnamed(s.name)));
  const named = multiple || packs;
  const label = (index: number, text: string) =>
    index === 0 ? text : <span className={store ? styles.packLabel : "sr-only"}>{text}</span>;
  // With one price, a refused code is said under its own box, not under the price.
  const plain = !named;
  const sizesError = state.fields?.sizes;
  const codeError = plain && sizesError && /barcode|product code/i.test(sizesError) ? sizesError : undefined;

  /** A scan, wherever the cursor is (ADR-153): the barcode of the box or pack in use, else of the first with none. */
  function scanned(code: string) {
    if (readOnly) return;
    const at = document.activeElement;
    const here = sizes.find((s) => String(s.key) === at?.closest<HTMLElement>("[data-size]")?.dataset.size);
    const inBox = at instanceof HTMLInputElement && at.name === "sizeBarcode";
    const size = here && (inBox || !here.barcode) ? here : sizes.find((s) => !s.barcode);
    const refuse = (why: string) => {
      flash(why, "bad");
      soundRefused();
    };
    if (code.length < 8) return refuse("That scan is too short. Type the number under the bars.");
    const has = byBarcode(sizes, (s) => s.barcode, code);
    if (has && has !== size)
      return refuse(named ? `${has.name || "Another pack"} has it already.` : "It is there already.");
    if (!size) return refuse("There is a barcode already. Click its box, then scan.");
    setSize(size.key, { barcode: code });
  }
  useScanner(scanned);

  const codes = (size: SizeRow, index: number) => (
    <>
      <Field
        className={styles.packBarcode}
        label={label(index, "Barcode")}
        error={codeError && /barcode/i.test(codeError) ? codeError : undefined}
      >
        <Input
          name="sizeBarcode"
          placeholder={plain ? "Scan or type" : "Barcode"}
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
      <Field
        className={styles.packSku}
        label={label(index, "Product code (PLU)")}
        error={codeError && !/barcode/i.test(codeError) ? codeError : undefined}
      >
        <Input
          name="sizeSku"
          placeholder={plain ? "Optional" : "Product code (PLU)"}
          autoComplete="off"
          value={size.sku}
          maxLength={64}
          onChange={(e) => setSize(size.key, { sku: e.target.value })}
        />
      </Field>
    </>
  );

  return (
    <form
      ref={form}
      className={styles.editorPage}
      action={action}
      noValidate
      onSubmit={(event) => {
        // Sent by hand: React clears a form after its action, which would lose what was
        // typed whenever the save is refused (a barcode already in use, a missing price).
        event.preventDefault();
        if (preparing.current || pending) return;
        const data = new FormData(event.currentTarget);
        preparing.current = true;
        setShrinking(true);
        // Every photo goes in this one save, whatever its size.
        void fitPhotos(data, "product")
          .then((fitted) => {
            if (fitted) startTransition(() => action(fitted));
            else flash(PICTURE_UNREADABLE, "bad");
          })
          .finally(() => {
            preparing.current = false;
            setShrinking(false);
          });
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
            <Button
              type="submit"
              variant="primary"
              pending={pending || shrinking}
              pendingLabel="Saving"
              disabled={readOnly}
            >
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

      {region}
      {!access.canPrice && !readOnly ? (
        <Notice tone="warn">Sign in with two-step verification to set prices.</Notice>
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
                {store ? (
                  <Field label="Brand">
                    <BrandField brands={brands} initial={product?.brand ?? ""} />
                  </Field>
                ) : null}
                <Field label="Description">
                  <Textarea name="description" defaultValue={product?.description ?? ""} maxLength={500} rows={3} />
                </Field>
                {plain ? (
                  <div className={styles.codeFields} data-size={sizes[0]!.key}>
                    {codes(sizes[0]!, 0)}
                  </div>
                ) : null}
              </div>
            </Panel>

            <Panel
              className={styles.card}
              title={store && !plain ? "Packs" : "Price"}
              actions={
                <>
                  {byWeight ? (
                    <span id="weight-note" className={styles.cardNote}>
                      By weight: till only
                    </span>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    icon={<Plus aria-hidden="true" />}
                    onClick={() => {
                      // The Store's first press names the price already there; the next ones add packs.
                      if (store && !named) return setPacks(true);
                      setSizes((rows) => [
                        // A dish keeps "Regular" beside its new size; a pack needs a name of its own.
                        ...rows.map((r) =>
                          store && rows.length === 1 && r.name === "Regular" ? { ...r, name: "" } : r,
                        ),
                        { ...NEW_SIZE, key: nextKey() },
                      ]);
                    }}
                  >
                    Add {words.size}
                  </Button>
                </>
              }
            >
              <div className={styles.sizes} data-packs={store || undefined} data-both={otherName ? "" : undefined}>
                {sizes.map((size, index) => (
                  <div
                    key={size.key}
                    className={styles.sizeRow}
                    data-single={!multiple || undefined}
                    data-pack={store || undefined}
                    data-size={size.key}
                    data-plain={(store && plain) || undefined}
                    data-other={otherName ? "" : undefined}
                  >
                    <input type="hidden" name="sizeId" value={size.id} />
                    {multiple ? (
                      // A photo for this size (0034), optional: without one it shows the product's photo.
                      <label
                        className={styles.sizePhoto}
                        data-has-image={size.photo ? true : undefined}
                        title={size.photo ? "Replace photo" : "Add a photo"}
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
                            setPhotoError(null);
                            const url = URL.createObjectURL(file);
                            setSize(size.key, { photo: url });
                          }}
                        />
                      </label>
                    ) : null}
                    {named ? (
                      <Field className={styles.packName} label={label(index, store ? "Pack" : "Size")}>
                        <Input
                          name="sizeName"
                          value={!multiple && size.name === "Regular" ? "" : size.name}
                          placeholder={store && index === 0 ? "5 lb bag" : undefined}
                          maxLength={80}
                          // Just asked for: ready to type in.
                          autoFocus={store && !multiple && isUnnamed(size.name)}
                          onChange={(e) => setSize(size.key, { name: e.target.value })}
                        />
                      </Field>
                    ) : (
                      <input type="hidden" name="sizeName" value={size.name || "Regular"} />
                    )}
                    <Field
                      className={styles.packPrice}
                      label={label(named || store ? index : 1, otherName ? `${words.name} price` : "Price")}
                    >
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
                    {otherName ? (
                      <Field className={styles.packOther} label={label(index, `${otherName} price`)}>
                        <Input
                          name="sizeOtherPrice"
                          prefix="$"
                          inputMode="decimal"
                          placeholder="0.00"
                          value={size.otherPrice}
                          onChange={(e) => setSize(size.key, { otherPrice: e.target.value })}
                        />
                      </Field>
                    ) : null}
                    {store ? null : (
                      <Field className={styles.sizePieces} label={label(named ? index : 0, "Pieces")}>
                        <Input
                          name="sizePieces"
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="Optional"
                          title="How many pieces are in one, so an order says “2 Plates = 4 pcs”."
                          value={size.pieces}
                          maxLength={3}
                          onChange={(e) => setSize(size.key, { pieces: e.target.value })}
                        />
                      </Field>
                    )}
                    {store ? (
                      <>
                        <input type="hidden" name="sizePer" value={size.per} />
                        <Field className={styles.packPer} label={label(index, "Per")}>
                          <Select
                            value={size.per}
                            // Its stock is counted in this, so it stays once saved: remove the row and add another.
                            disabled={Boolean(size.id)}
                            title={size.id ? "To change this, remove the pack and add a new one." : undefined}
                            aria-describedby={size.per === "pack" ? undefined : "weight-note"}
                            onChange={(e) => {
                              const per = e.target.value;
                              setSize(size.key, {
                                per,
                                ...(isUnnamed(size.name) ? { name: per === "lb" ? "Per lb" : "" } : {}),
                              });
                            }}
                          >
                            <option value="pack">{named ? "pack" : "each"}</option>
                            <option value={size.per === "pack" ? "lb" : size.per}>
                              {size.per === "pack" ? "lb" : size.per}
                            </option>
                          </Select>
                        </Field>
                      </>
                    ) : null}
                    {named ? codes(size, index) : null}
                    {multiple ? (
                      <IconButton
                        label={`Remove ${size.name || words.size}`}
                        icon={<X aria-hidden="true" />}
                        onClick={() => setSizes((rows) => rows.filter((r) => r.key !== size.key))}
                      />
                    ) : null}
                  </div>
                ))}
                {sizesError && !codeError ? (
                  <p className={styles.fieldError} role="alert">
                    {sizesError}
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
                  <Field label="Prep time (min)">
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
                  <p className={styles.optionEmpty}>No groups yet</p>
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
                              <span className={styles.optionPickMeta}>{g.options.map((o) => o.name).join(", ")}</span>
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
            <Panel className={styles.card} title={store ? "Photos" : "Photo"}>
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
                      Replace
                    </span>
                  </>
                ) : (
                  <span className={styles.photoPrompt}>
                    <span className={styles.photoIcon}>
                      <ImagePlus aria-hidden="true" />
                    </span>
                    <span className={styles.photoTitle}>Add a photo</span>
                    <span className={styles.photoHint}>JPG, PNG or WebP</span>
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
                    setPhotoError(null);
                    setPreview(URL.createObjectURL(file));
                  }}
                />
              </label>
              {/* The Store's product pages show more photos (ADR-101). */}
              {store ? <MorePhotos photos={product?.photos ?? []} onProblem={setPhotoError} /> : null}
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

            <Panel
              className={styles.card}
              title="Stock"
              actions={
                uncounted ? (
                  <span id="stock-note" className={styles.cardNote}>
                    Sold out until counted
                  </span>
                ) : null
              }
            >
              {/* Stock (M3.7, ADR-080): most dishes are made to order and untracked. */}
              <Select
                className={styles.plainSelect}
                name="inventoryMode"
                aria-label="Stock"
                aria-describedby={uncounted ? "stock-note" : undefined}
                value={inventoryMode}
                onChange={(event) => setInventoryMode(event.target.value as InventoryMode)}
              >
                <option value="untracked">Don&apos;t track</option>
                <option value="tracked">Sold out at zero</option>
                <option value="tracked_allow_negative">Keep selling at zero</option>
              </Select>
            </Panel>

            <Panel className={styles.card} title="Sold on">
              <div className={`${styles.switches} ${styles.plainSwitches}`}>
                <Switch name="online" label="Online" defaultChecked={product?.availableOnline ?? true} />
                <Switch name="pos" label="POS" defaultChecked={product?.availablePos ?? true} />
                <Switch name="featured" label="Featured" defaultChecked={product?.isFeatured ?? false} />
                {store ? (
                  <Switch name="snapEligible" label="EBT eligible" defaultChecked={product?.snapEligible ?? false} />
                ) : null}
              </div>
            </Panel>
          </div>
        </div>
      </fieldset>
    </form>
  );
}
