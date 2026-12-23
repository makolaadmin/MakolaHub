"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, FolderTree, MoreVertical, Plus } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Button, ConfirmDialog, Field, Input, Menu, Notice, Switch } from "@makola/ui";
import type { AdminAccess } from "@/lib/admin/catalogue";
import type { AdminCategoryRow } from "@/lib/admin/categories";
import { archiveCategory, reorderCategories, saveCategory } from "@/lib/admin/category-actions";
import { CATEGORY_ICONS, CategoryIcon } from "@/components/kitchen/CategoryIcon";
import { useAdminFlash } from "./AdminFlash";
import { PanelSection, SidePanel } from "./SidePanel";
import { DivisionTabs } from "./DivisionTabs";
import { useDivision } from "./useDivision";
import styles from "./admin.module.css";

/**
 * Categories (ADR-068, owner request 2026-12-21): the menu's or the Store's sections in the
 * products page's card. Rows move up and down (the menu's order), a switch hides one
 * from the menu, and one dialog creates or edits a category with its icon.
 */
export function CategoriesManager({
  divisions,
  categories,
  access,
}: {
  /** The divisions whose categories the person sees; with two, Kitchen and Store tabs (ADR-093). */
  divisions: readonly DivisionCode[];
  categories: AdminCategoryRow[];
  access: AdminAccess;
}) {
  const router = useRouter();
  const { code, words } = useDivision();
  const store = code === "store";
  const { flash, region } = useAdminFlash();
  // The order shows at once; the server's order comes back with the refresh.
  const [order, setOrder] = useState<{ base: string; ids: string[] } | null>(null);
  const base = categories.map((c) => c.id).join(",");
  const ids = order && order.base === base ? order.ids : categories.map((c) => c.id);
  const rows = ids.map((id) => categories.find((c) => c.id === id)).filter((c) => c !== undefined);
  const [editing, setEditing] = useState<{ category: AdminCategoryRow | null } | null>(null);
  const [archiving, setArchiving] = useState<AdminCategoryRow | null>(null);
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [pending, start] = useTransition();
  const canEdit = access.canEdit;

  const move = (index: number, by: -1 | 1) => {
    const next = [...ids];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item!);
    setOrder({ base, ids: next });
    start(async () => {
      const result = await reorderCategories(code, next);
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
            {categories.length} {categories.length === 1 ? "category" : "categories"} {words.place}
          </p>
        </div>
        {canEdit ? (
          <Button variant="primary" onClick={() => setEditing({ category: null })}>
            <Plus size={16} aria-hidden="true" /> New category
          </Button>
        ) : null}
      </header>
      <DivisionTabs divisions={divisions} page="categories" />

      <section className={styles.productsCard} aria-label="Categories">
        {rows.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <FolderTree />
            </span>
            <h2 className={styles.emptyTitle}>No categories yet</h2>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className={styles.table} aria-label="Categories">
              <thead>
                <tr>
                  {canEdit ? (
                    <th scope="col" className={styles.orderHead}>
                      <span className="sr-only">Order</span>
                    </th>
                  ) : null}
                  <th scope="col">Category</th>
                  <th scope="col">Products</th>
                  <th scope="col">{code === "store" ? "In the Store" : "On the menu"}</th>
                  <th scope="col" className={styles.actionsHead}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c, index) => {
                  const visible = shown[c.id] ?? c.isVisible;
                  return (
                    <tr key={c.id} onClick={() => setEditing({ category: c })}>
                      {canEdit ? (
                        <td className={styles.orderCell} onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className={styles.orderButton}
                            aria-label={`Move ${c.name} up`}
                            disabled={index === 0 || pending}
                            onClick={() => move(index, -1)}
                          >
                            <ArrowUp aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className={styles.orderButton}
                            aria-label={`Move ${c.name} down`}
                            disabled={index === rows.length - 1 || pending}
                            onClick={() => move(index, 1)}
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
                      <td className={styles.muted}>{c.productCount}</td>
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
                            { label: canEdit ? "Edit" : "Open", onSelect: () => setEditing({ category: c }) },
                            ...(access.canArchive
                              ? [{ label: "Archive…", tone: "danger" as const, onSelect: () => setArchiving(c) }]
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
      </section>

      {editing ? (
        <CategoryDialog
          key={editing.category?.id ?? "new"}
          category={editing.category}
          canEdit={canEdit}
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
            const result = await archiveCategory(code, category.id);
            setArchiving(null);
            if (result.ok) {
              flash(`${category.name} was archived.`);
              router.refresh();
            } else flash(result.error ?? "Something went wrong.", "bad");
          });
        }}
        body={`It leaves the ${store ? "Store" : "menu"}, and its products stay without it.`}
      />
      {region}
    </>
  );
}

function CategoryDialog({
  category,
  canEdit,
  onClose,
  onSaved,
}: {
  category: AdminCategoryRow | null;
  canEdit: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { code, words } = useDivision();
  const store = code === "store";
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState<string | null>(category?.icon ?? (store ? "shopping-basket" : "cooking-pot"));
  const [visible, setVisible] = useState(category?.isVisible ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () => {
    if (!name.trim()) return setError("Give the category a name.");
    start(async () => {
      const result = await saveCategory(code, { id: category?.id ?? null, name, icon, isVisible: visible });
      if (result.ok) onSaved(category ? `${name.trim()} was saved.` : `${name.trim()} was created.`);
      else setError(result.error ?? "Something went wrong.");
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
      {error ? (
        <Notice tone="bad" live>
          {error}
        </Notice>
      ) : null}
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
