"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Award, ImagePlus, MoreVertical, Plus, Search } from "lucide-react";
import { Button, ConfirmDialog, Field, Input, Menu, Switch } from "@makola/ui";
import type { AdminAccess } from "@/lib/admin/catalogue";
import type { AdminBrandRow } from "@/lib/admin/brands";
import { deleteBrand, saveBrand, showBrand } from "@/lib/admin/brand-actions";
import { productsPath } from "@/lib/admin/product-paths";
import { fitPhotos, PICTURE_UNREADABLE } from "@/lib/admin/shrink-photo";
import { useAdminFlash } from "./AdminFlash";
import { EmptyList } from "./EmptyList";
import { Pager } from "./Pager";
import { PanelSection, SidePanel } from "./SidePanel";
import { usePages } from "./usePages";
import styles from "./admin.module.css";
import own from "./brands.module.css";

const DIVISION = "store";

/** The logo, or the name's first letter. */
function Logo({ url, name }: { url: string | null; name: string }) {
  return (
    <span className={own.logo} data-has-image={url ? "" : undefined} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="" loading="lazy" /> : name.charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * Brands (ADR-150): Categories' list, for the makers of the Store's groceries. A to Z, as there
 * are many, so a search in place of the order arrows. A brand typed on a product or in an import
 * is already here.
 */
export function BrandsManager({ brands, access }: { brands: readonly AdminBrandRow[]; access: AdminAccess }) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const { rows, pager } = usePages(
    brands.filter((b) => b.name.toLowerCase().includes(words)),
    words,
  );
  const [editing, setEditing] = useState<{ brand: AdminBrandRow | null } | null>(null);
  const [deleting, setDeleting] = useState<AdminBrandRow | null>(null);
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [pending, start] = useTransition();

  const show = (brand: AdminBrandRow, on: boolean) => {
    setShown((m) => ({ ...m, [brand.id]: on }));
    start(async () => {
      const result = await showBrand(DIVISION, { id: brand.id, name: brand.name, isVisible: on });
      if (result.ok) return router.refresh();
      setShown((m) => ({ ...m, [brand.id]: !on }));
      flash(result.error ?? "Something went wrong.", "bad");
    });
  };

  return (
    <>
      <header className={styles.productsHead}>
        <div>
          <h1 className={styles.productsTitle}>Brands</h1>
          <p className={styles.productsCount}>
            {brands.length} {brands.length === 1 ? "brand" : "brands"} in the Store
          </p>
        </div>
        {access.canEdit ? (
          <div className={styles.headActions}>
            <Button variant="primary" icon={<Plus aria-hidden="true" />} onClick={() => setEditing({ brand: null })}>
              New brand
            </Button>
          </div>
        ) : null}
      </header>

      <section className={styles.productsCard} aria-label="Brands">
        <div className={styles.toolbar} role="search" aria-label="Filter brands">
          <label className={styles.filterSearch}>
            <Search aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search brands…"
              aria-label="Search brands"
            />
          </label>
        </div>
        {rows.length === 0 ? (
          <EmptyList icon={<Award />}>{words ? "No brand has that name" : "No brands yet"}</EmptyList>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className={styles.table} aria-label="Brands">
              <thead>
                <tr>
                  <th scope="col">Brand</th>
                  <th scope="col" className={styles.hideNarrow}>
                    Products
                  </th>
                  <th scope="col">In the Store</th>
                  <th scope="col" className={styles.actionsHead}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.id} onClick={() => setEditing({ brand: b })}>
                    <td>
                      <span className={styles.categoryCell}>
                        <Logo url={b.logoUrl} name={b.name} />
                        <span className={styles.optionGroupName}>{b.name}</span>
                      </span>
                    </td>
                    <td className={`${styles.muted} ${styles.hideNarrow}`}>{b.productCount}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        role="switch"
                        className={styles.toggle}
                        checked={shown[b.id] ?? b.isVisible}
                        disabled={!access.canEdit}
                        aria-label={`Show ${b.name} in the Store`}
                        onChange={(e) => show(b, e.target.checked)}
                      />
                    </td>
                    <td className={styles.actionsCell} onClick={(e) => e.stopPropagation()}>
                      <Menu
                        label={`Actions for ${b.name}`}
                        iconOnly
                        trigger={<MoreVertical size={16} />}
                        items={[
                          { label: access.canEdit ? "Edit" : "Open", onSelect: () => setEditing({ brand: b }) },
                          {
                            label: "See its products",
                            onSelect: () => router.push(productsPath(DIVISION, { q: b.name })),
                          },
                          ...(access.canArchive
                            ? [{ label: "Delete…", tone: "danger" as const, onSelect: () => setDeleting(b) }]
                            : []),
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pager {...pager} quiet />
      </section>

      {editing ? (
        <BrandPanel
          key={editing.brand?.id ?? "new"}
          brand={editing.brand}
          canEdit={access.canEdit}
          onClose={() => setEditing(null)}
          onSaved={(message, tone) => {
            // The saved values show from here on, not what the row's switch last said.
            setShown({});
            setEditing(null);
            flash(message, tone);
            router.refresh();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.name ?? ""}?`}
        confirmLabel="Delete"
        tone="danger"
        pending={pending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const brand = deleting;
          if (!brand) return;
          start(async () => {
            const result = await deleteBrand(DIVISION, brand.id);
            setDeleting(null);
            if (result.ok) {
              flash(`${brand.name} was deleted.`);
              router.refresh();
            } else flash(result.error ?? "Something went wrong.", "bad");
          });
        }}
        body="It goes for good. Only a brand with no products can be deleted; hide any other."
      />
      {region}
    </>
  );
}

function BrandPanel({
  brand,
  canEdit,
  onClose,
  onSaved,
}: {
  brand: AdminBrandRow | null;
  canEdit: boolean;
  onClose: () => void;
  onSaved: (message: string, tone?: "bad") => void;
}) {
  const [name, setName] = useState(brand?.name ?? "");
  const [visible, setVisible] = useState(brand?.isVisible ?? true);
  const [logo, setLogo] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(brand?.logoUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () => {
    if (!name.trim()) return setError("Give the brand a name.");
    const form = new FormData();
    if (brand) form.set("id", brand.id);
    form.set("name", name);
    if (visible) form.set("visible", "1");
    if (logo) form.set("logo", logo);
    else if (brand?.logoUrl && !preview) form.set("removeLogo", "1");
    start(async () => {
      const fitted = await fitPhotos(form, "logo");
      if (!fitted) return setError(PICTURE_UNREADABLE);
      const result = await saveBrand(DIVISION, fitted);
      if (!result.ok) return setError(result.error ?? "Something went wrong.");
      const done = `${name.trim()} was ${brand ? "saved" : "added"}.`;
      if (result.logoError) onSaved(`${done} Its logo was not: ${result.logoError}`, "bad");
      else onSaved(done);
    });
  };

  return (
    <SidePanel
      title={brand ? brand.name : "New brand"}
      description={
        brand
          ? `${brand.productCount} ${brand.productCount === 1 ? "product" : "products"} · ${
              brand.isVisible ? "in the Store" : "hidden"
            }`
          : "A maker of the Store's groceries."
      }
      onClose={onClose}
      error={error}
      dismissOnBackdrop={false}
      footer={
        canEdit ? (
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" pending={pending} pendingLabel="Saving…" onClick={save}>
              {brand ? "Save brand" : "Add brand"}
            </Button>
          </>
        ) : (
          <Button onClick={onClose}>Done</Button>
        )
      }
    >
      <PanelSection title="Brand">
        <Field label="Name" required hint={brand?.productCount ? "A new name shows on all its products." : undefined}>
          <Input
            value={name}
            maxLength={80}
            placeholder="e.g. Mama Gold"
            readOnly={!canEdit}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
      </PanelSection>
      <PanelSection title="Logo">
        <label className={`${styles.photo} ${own.logoPhoto}`} data-has-image={preview ? true : undefined}>
          {preview ? (
            <>
              {/* A local preview (blob URL) or the stored logo. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="" />
              <span className={styles.photoChange}>
                <ImagePlus aria-hidden="true" />
                Replace logo
              </span>
            </>
          ) : (
            <span className={styles.photoPrompt}>
              <span className={styles.photoIcon}>
                <ImagePlus aria-hidden="true" />
              </span>
              <span className={styles.photoTitle}>Add a logo</span>
              <span className={styles.photoHint}>JPG, PNG or WebP</span>
            </span>
          )}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Brand logo"
            disabled={!canEdit}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setError(null);
              setLogo(file);
              setPreview(URL.createObjectURL(file));
            }}
          />
        </label>
        {preview && canEdit ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setLogo(null);
              setPreview(null);
            }}
          >
            Remove logo
          </Button>
        ) : null}
      </PanelSection>
      <PanelSection title="Store">
        <Switch
          label="Show in the Store"
          hint={visible ? "It has a page, and customers can filter by it." : "No page or filter; its products stay."}
          checked={visible}
          disabled={!canEdit}
          onChange={(e) => setVisible(e.target.checked)}
        />
      </PanelSection>
    </SidePanel>
  );
}
