"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  FolderTree,
  ImagePlus,
  MoreVertical,
  Plus,
  ShoppingBasket,
  UtensilsCrossed,
} from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Button, ConfirmDialog, Field, Input, Menu, Switch } from "@makola/ui";
import type { AdminAccess } from "@/lib/admin/catalogue";
import type { AdminCategoryRow } from "@/lib/admin/categories";
import {
  archiveCategory,
  deleteCategory,
  reorderCategories,
  saveCategory,
  setCategoryPhoto,
} from "@/lib/admin/category-actions";
import { DIVISION_WORDS, showOf } from "@/lib/admin/division";
import { categoriesPath } from "@/lib/admin/product-paths";
import { CATEGORY_ICONS, CategoryIcon } from "@/components/kitchen/CategoryIcon";
import { fitPhotos, PICTURE_UNREADABLE } from "@/lib/admin/shrink-photo";
import { EmptyList } from "./EmptyList";
import { useAdminFlash } from "./AdminFlash";
import { PanelSection, SidePanel } from "./SidePanel";
import { DivisionFilter } from "./DivisionFilter";
import styles from "./admin.module.css";
import { Pager } from "./Pager";
import { usePages } from "./usePages";

const ICONS = { kitchen: <UtensilsCrossed size={18} />, store: <ShoppingBasket size={18} /> };

/** One division's categories in their order, and what the person may do there. */
export interface CategorySide {
  readonly code: DivisionCode;
  readonly categories: readonly AdminCategoryRow[];
  readonly access: AdminAccess;
}

/**
 * Categories (ADR-068, owner request 2026-12-21): the menu's or the Store's sections in the
 * products page's card. Rows move up and down (the menu's order), a switch hides one
 * from the menu, and one panel creates or edits a category with its icon. Whoever sees both
 * divisions has them in one list, the Kitchen's first, with a filter (ADR-093); each keeps
 * its own order.
 */
export function CategoriesManager({ sides }: { sides: readonly CategorySide[] }) {
  const router = useRouter();
  const divisions = sides.map((s) => s.code);
  const both = divisions.length > 1;
  // Kept in the address, so a refresh and Back keep it.
  const show = showOf(useSearchParams().get("show"), divisions);
  const listed = sides.filter((s) => show === "all" || s.code === show);
  const { flash, region } = useAdminFlash();
  // The order shows at once; the server's order comes back with the refresh.
  const [order, setOrder] = useState<{ code: DivisionCode; base: string; ids: string[] } | null>(null);
  const rows = listed.flatMap((side) => {
    const base = side.categories.map((c) => c.id);
    const ids = order?.code === side.code && order.base === base.join(",") ? order.ids : base;
    return ids.map((id, index) => ({
      ...side.categories.find((c) => c.id === id)!,
      division: side.code,
      access: side.access,
      index,
      ids,
    }));
  });
  type Row = (typeof rows)[number];
  const { rows: onPage, pager } = usePages(rows, show);
  const [editing, setEditing] = useState<{ category: Row | null; code: DivisionCode } | null>(null);
  const [archiving, setArchiving] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [pending, start] = useTransition();
  const editable = listed.filter((s) => s.access.canEdit).map((s) => s.code);
  // The columns stay whichever side is chosen, so the filter moves nothing.
  const canOrder = sides.some((s) => s.access.canEdit);

  const move = (row: Row, by: -1 | 1) => {
    const next = [...row.ids];
    const [item] = next.splice(row.index, 1);
    next.splice(row.index + by, 0, item!);
    const base = sides.find((s) => s.code === row.division)!.categories.map((c) => c.id);
    setOrder({ code: row.division, base: base.join(","), ids: next });
    start(async () => {
      const result = await reorderCategories(row.division, next);
      if (!result.ok) {
        setOrder(null);
        flash(result.error ?? "Something went wrong.", "bad");
      } else router.refresh();
    });
  };

  return (
    <>
      <header className={styles.productsHead}>
        <div>
          <h1 className={styles.productsTitle}>Categories</h1>
          <p className={styles.productsCount}>
            {listed
              .map((side, i) => {
                const count = side.categories.length;
                const noun = i > 0 ? "" : count === 1 ? " category" : " categories";
                return `${count}${noun} ${DIVISION_WORDS[side.code].place}`;
              })
              .join(", ")}
          </p>
        </div>
        <div className={styles.headActions}>
          <DivisionFilter
            divisions={divisions}
            all="All categories"
            value={show}
            onChange={(value) => window.history.replaceState(null, "", categoriesPath(value))}
          />
          {editable.length > 1 ? (
            <Menu
              label="New category"
              className={styles.newMenu}
              trigger={
                <>
                  <Plus aria-hidden="true" /> New category
                </>
              }
              items={editable.map((code) => ({
                label: `${DIVISION_WORDS[code].name} category`,
                icon: ICONS[code],
                onSelect: () => setEditing({ category: null, code }),
              }))}
            />
          ) : editable.length === 1 ? (
            <Button
              variant="primary"
              icon={<Plus aria-hidden="true" />}
              onClick={() => setEditing({ category: null, code: editable[0]! })}
            >
              New category
            </Button>
          ) : null}
        </div>
      </header>

      <section className={styles.productsCard} aria-label="Categories">
        {rows.length === 0 ? (
          <EmptyList icon={<FolderTree />}>No categories yet</EmptyList>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className={`${styles.table} ${styles.categoriesTable}`} aria-label="Categories">
              <thead>
                <tr>
                  {canOrder ? (
                    <th scope="col" className={styles.orderHead}>
                      <span className="sr-only">Order</span>
                    </th>
                  ) : null}
                  <th scope="col">Category</th>
                  {both ? <th scope="col">Where</th> : null}
                  <th scope="col" className={styles.hideNarrow}>
                    Products
                  </th>
                  <th scope="col">{both ? "Shown" : divisions[0] === "store" ? "In the Store" : "On the menu"}</th>
                  <th scope="col" className={styles.actionsHead}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {onPage.map((c) => {
                  const code = c.division;
                  const { canEdit, canArchive } = c.access;
                  const visible = shown[c.id] ?? c.isVisible;
                  return (
                    <tr key={c.id} onClick={() => setEditing({ category: c, code })}>
                      {canOrder ? (
                        <td className={styles.orderCell} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className={styles.orderButton}
                            aria-label={`Move ${c.name} up`}
                            disabled={!canEdit || c.index === 0 || pending}
                            onClick={() => move(c, -1)}
                          >
                            <ArrowUp aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={styles.orderButton}
                            aria-label={`Move ${c.name} down`}
                            disabled={!canEdit || c.index === c.ids.length - 1 || pending}
                            onClick={() => move(c, 1)}
                          >
                            <ArrowDown aria-hidden="true" />
                          </button>
                        </td>
                      ) : null}
                      <td>
                        <span className={styles.categoryCell}>
                          <span className={styles.categoryIcon}>
                            <CategoryIcon name={c.icon} division={code} />
                          </span>
                          <span className={styles.optionGroupName}>{c.name}</span>
                        </span>
                      </td>
                      {both ? <td className={styles.muted}>{DIVISION_WORDS[code].name}</td> : null}
                      <td className={`${styles.muted} ${styles.hideNarrow}`}>{c.productCount}</td>
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          role="switch"
                          className={styles.toggle}
                          checked={visible}
                          disabled={!canEdit}
                          aria-label={`Show ${c.name} ${code === "store" ? "in the Store" : "on the menu"}`}
                          onChange={(e) => {
                            const on = e.target.checked;
                            setShown((m) => ({ ...m, [c.id]: on }));
                            void saveCategory(code, { id: c.id, name: c.name, icon: c.icon, isVisible: on }).then(
                              (r) => {
                                if (!r.ok) {
                                  setShown((m) => ({ ...m, [c.id]: !on }));
                                  flash(r.error ?? "Something went wrong.", "bad");
                                } else router.refresh();
                              },
                            );
                          }}
                        />
                      </td>
                      <td className={styles.actionsCell} onClick={(e) => e.stopPropagation()}>
                        <Menu
                          label={`Actions for ${c.name}`}
                          iconOnly
                          trigger={<MoreVertical size={16} />}
                          items={[
                            { label: canEdit ? "Edit" : "Open", onSelect: () => setEditing({ category: c, code }) },
                            ...(canArchive
                              ? [
                                  { label: "Archive…", tone: "danger" as const, onSelect: () => setArchiving(c) },
                                  { label: "Delete…", tone: "danger" as const, onSelect: () => setDeleting(c) },
                                ]
                              : []),
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pager {...pager} quiet />
      </section>

      {editing ? (
        <CategoryDialog
          key={editing.category?.id ?? "new"}
          code={editing.code}
          category={editing.category}
          canEdit={editing.category?.access.canEdit ?? true}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            flash(message);
            router.refresh();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={archiving !== null}
        title={`Archive ${archiving?.name ?? ""}?`}
        confirmLabel="Archive"
        tone="danger"
        pending={pending}
        onCancel={() => setArchiving(null)}
        onConfirm={() => {
          const category = archiving;
          if (!category) return;
          start(async () => {
            const result = await archiveCategory(category.division, category.id);
            setArchiving(null);
            if (result.ok) {
              flash(`${category.name} was archived.`);
              router.refresh();
            } else flash(result.error ?? "Something went wrong.", "bad");
          });
        }}
        body={`It leaves the ${archiving?.division === "store" ? "Store" : "menu"}, and its products stay without it.`}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.name ?? ""}?`}
        confirmLabel="Delete"
        tone="danger"
        pending={pending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const category = deleting;
          if (!category) return;
          start(async () => {
            const result = await deleteCategory(category.division, category.id);
            setDeleting(null);
            if (result.ok) {
              flash(`${category.name} was deleted.`);
              router.refresh();
            } else flash(result.error ?? "Something went wrong.", "bad");
          });
        }}
        body="It goes for good. Only a category that never had products or promotions can be deleted; any other is archived instead."
      />
      {region}
    </>
  );
}

function CategoryDialog({
  code,
  category,
  canEdit,
  onClose,
  onSaved,
}: {
  /** Whose category it is; it cannot change. */
  code: DivisionCode;
  category: AdminCategoryRow | null;
  canEdit: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const words = DIVISION_WORDS[code];
  const store = code === "store";
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState<string | null>(category?.icon ?? (store ? "shopping-basket" : "cooking-pot"));
  const [visible, setVisible] = useState(category?.isVisible ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // The Store's tile photo (ADR-101): a new file, or the stored one taken away.
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(category?.imageUrl ?? null);
  const [removePhoto, setRemovePhoto] = useState(false);

  const save = () => {
    if (!name.trim()) return setError("Give the category a name.");
    start(async () => {
      const result = await saveCategory(code, { id: category?.id ?? null, name, icon, isVisible: visible });
      if (!result.ok) return setError(result.error ?? "Something went wrong.");
      const done = category ? `${name.trim()} was saved.` : `${name.trim()} was created.`;
      const id = category?.id ?? result.id;
      if (store && id && (photo || removePhoto)) {
        const form = new FormData();
        form.set("categoryId", id);
        if (photo) form.set("photo", photo);
        else form.set("removePhoto", "1");
        const fitted = await fitPhotos(form, "product");
        const pictured = fitted
          ? await setCategoryPhoto(code, fitted)
          : { ok: false as const, error: PICTURE_UNREADABLE };
        // The category itself is saved: say what happened to the photo rather than keep the panel open.
        if (!pictured.ok) return onSaved(`${done} Its photo was not saved: ${pictured.error ?? "please try again."}`);
      }
      onSaved(done);
    });
  };

  return (
    <SidePanel
      title={category ? category.name : "New category"}
      description={
        category
          ? `${category.productCount} ${category.productCount === 1 ? "product" : "products"} · ${
              category.isVisible ? words.place : "hidden"
            }`
          : `A section ${store ? "of the Store" : "of the Kitchen menu"}.`
      }
      onClose={onClose}
      error={error}
      dismissOnBackdrop={false}
      footer={
        canEdit ? (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
              {category ? "Save category" : "Create category"}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Done</Button>
        )
      }
    >
      <PanelSection title="Category">
        <Field label="Name" required>
          <Input
            value={name}
            maxLength={60}
            placeholder={store ? "e.g. Rice & grains" : "e.g. Small chops"}
            readOnly={!canEdit}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <span className={styles.categoryPreview} aria-hidden="true">
          <span className={styles.categoryIcon}>
            <CategoryIcon name={icon} division={code} />
          </span>
          {name.trim() || "Category name"}
        </span>
      </PanelSection>
      {store ? (
        <PanelSection title="Photo">
          <label className={`${styles.photo} ${styles.categoryPhoto}`} data-has-image={preview ? true : undefined}>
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
                <span className={styles.photoHint}>For the Store&apos;s category tile · JPG, PNG or WebP</span>
              </span>
            )}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Category photo"
              disabled={!canEdit}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setError(null);
                setPhoto(file);
                setRemovePhoto(false);
                setPreview(URL.createObjectURL(file));
              }}
            />
          </label>
          {preview && canEdit ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setPhoto(null);
                setPreview(null);
                setRemovePhoto(Boolean(category?.imageUrl));
              }}
            >
              Remove photo
            </Button>
          ) : null}
        </PanelSection>
      ) : null}
      <PanelSection title="Icon">
        <fieldset className={styles.iconPicker} disabled={!canEdit}>
          <legend className="sr-only">Icon</legend>
          <div className={styles.iconGrid}>
            {Object.keys(CATEGORY_ICONS).map((key) => (
              <label key={key} className={styles.iconChoice} title={key.replace(/-/g, " ")}>
                <input
                  type="radio"
                  name="category-icon"
                  value={key}
                  checked={icon === key}
                  onChange={() => setIcon(key)}
                  aria-label={key.replace(/-/g, " ")}
                />
                <CategoryIcon name={key} />
              </label>
            ))}
          </div>
        </fieldset>
      </PanelSection>
      <PanelSection title={store ? "Store" : "Menu"}>
        <Switch
          label={store ? "Show in the Store" : "Show on the menu"}
          hint={visible ? `Customers see it ${words.place}.` : "Hidden from customers; its products stay."}
          checked={visible}
          disabled={!canEdit}
          onChange={(e) => setVisible(e.target.checked)}
        />
      </PanelSection>
    </SidePanel>
  );
}
