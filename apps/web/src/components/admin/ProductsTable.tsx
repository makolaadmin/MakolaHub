"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, MoreVertical, Package, Search, ShoppingBasket, UtensilsCrossed } from "lucide-react";
import { Badge, Menu, Money, type BadgeTone, type MenuEntry } from "@makola/ui";
import type { AdminAccess, AdminCategory, AdminProduct, OfferingStatus } from "@/lib/admin/catalogue";
import {
  setProductFeatured,
  setProductSoldOut,
  setProductStatus,
  setProductsStatus,
} from "@/lib/admin/catalogue-actions";
import { useDivision } from "./useDivision";
import styles from "./admin.module.css";

type StatusFilter = "listed" | OfferingStatus;
const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "listed", label: "All statuses" },
  { key: "active", label: "Active" },
  { key: "hidden", label: "Hidden" },
  { key: "draft", label: "Drafts" },
  { key: "archived", label: "Archived" },
];
/** What the inline status select offers; archiving stays in the row menu. */
const EDITABLE: OfferingStatus[] = ["active", "hidden", "draft"];

const STATUS: Record<OfferingStatus, { label: string; tone: BadgeTone }> = {
  active: { label: "Active", tone: "good" },
  draft: { label: "Draft", tone: "warn" },
  hidden: { label: "Hidden", tone: "neutral" },
  archived: { label: "Archived", tone: "neutral" },
};

export function ProductsTable({
  products,
  categories,
  access,
  initialQuery,
}: {
  products: AdminProduct[];
  categories: AdminCategory[];
  access: AdminAccess;
  initialQuery: string;
}) {
  const router = useRouter();
  const { code, words, path } = useDivision();
  const store = code === "store";
  const [status, setStatus] = useState<StatusFilter>("listed");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState(initialQuery);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Row changes show at once and save in the background; only that row waits, and a
  // failed save puts it back (owner request, 2026-12-21).
  // A shown value counts only while the server still has the value it replaced: once
  // the refresh brings the saved value (or another change), the server's value shows.
  type Shown<T> = Record<string, { value: T; base: T }>;
  const [shownStatus, setShownStatus] = useState<Shown<OfferingStatus>>({});
  const [shownFeatured, setShownFeatured] = useState<Shown<boolean>>({});
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const saveRow = async <T,>(
    id: string,
    value: T,
    base: T,
    show: (update: (m: Shown<T>) => Shown<T>) => void,
    action: () => Promise<{ error?: string }>,
  ) => {
    show((m) => ({ ...m, [id]: { value, base } }));
    setSaving((s) => new Set(s).add(id));
    const result = await action();
    setSaving((s) => {
      const next = new Set(s);
      next.delete(id);
      return next;
    });
    if (result.error) {
      show((m) => {
        const next = { ...m };
        delete next[id];
        return next;
      });
      setError(result.error);
      return;
    }
    setError(null);
    router.refresh();
  };
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));

  // "All statuses" leaves archived products out, as the menu does.
  const inStatus = (p: AdminProduct, f: StatusFilter) => (f === "listed" ? p.status !== "archived" : p.status === f);
  const term = query.trim().toLowerCase();
  const rows = products.filter(
    (p) =>
      inStatus(p, status) &&
      (!category || p.categoryIds.includes(category)) &&
      (!term ||
        p.name.toLowerCase().includes(term) ||
        // Scanning a pack into the search box finds it (M5.1).
        p.variants.some((v) => v.barcode === term || v.sku?.toLowerCase().includes(term))),
  );
  const filtered = Boolean(term) || Boolean(category) || status !== "listed";
  // Row selection for the bulk bar; only rows still shown count.
  const selectable = access.canEdit;
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const chosen = new Set(rows.map((p) => p.offeringId).filter((id) => picked.has(id)));
  const allChosen = rows.length > 0 && chosen.size === rows.length;
  const someChosen = chosen.size > 0;
  const setChosen = (next: ReadonlySet<string>) => setPicked(next);
  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const bulk = (to: OfferingStatus) => {
    const ids = [...chosen];
    run(() => setProductsStatus(ids, to));
    setPicked(new Set());
  };
  const clear = () => {
    setQuery("");
    setCategory("");
    setStatus("listed");
  };

  const run = (action: () => Promise<{ error?: string }>) =>
    startTransition(async () => {
      const result = await action();
      setError(result.error ?? null);
      router.refresh();
    });

  const menu = (p: AdminProduct): MenuEntry[] => {
    const items: MenuEntry[] = [{ label: "Edit", onSelect: () => router.push(path(`/products/${p.offeringId}`)) }];
    if (access.canEdit && p.status !== "archived") {
      if (p.status !== "active")
        items.push({ label: "Activate", onSelect: () => run(() => setProductStatus(p.offeringId, "active")) });
      if (p.status !== "hidden")
        items.push({ label: "Hide", onSelect: () => run(() => setProductStatus(p.offeringId, "hidden")) });
      if (p.status !== "draft")
        items.push({ label: "Move to drafts", onSelect: () => run(() => setProductStatus(p.offeringId, "draft")) });
    }
    if (access.canToggleAvailability && p.status === "active") {
      items.push(
        p.soldOut
          ? { label: "Back in stock", onSelect: () => run(() => setProductSoldOut(p.offeringId, false)) }
          : { label: "Mark sold out", onSelect: () => run(() => setProductSoldOut(p.offeringId, true)) },
      );
    }
    if (access.canArchive) {
      items.push({ separator: true });
      items.push(
        p.status === "archived"
          ? { label: "Restore as draft", onSelect: () => run(() => setProductStatus(p.offeringId, "draft")) }
          : { label: "Archive", tone: "danger", onSelect: () => run(() => setProductStatus(p.offeringId, "archived")) },
      );
    }
    return items;
  };

  return (
    <>
      {error ? (
        <p className={`${styles.flash} ${styles.flashError}`} role="alert">
          {error}
        </p>
      ) : null}
      <section className={styles.productsCard} aria-label="Product list">
        {/* The filter bar and the selection bar share one slot: the selection bar
            fades in over the filters, so picking a row never moves the table
            (owner request, 2026-12-21). */}
        <div className={styles.barSlot}>
          <div className={styles.toolbar} role="search" aria-label="Filter products" inert={someChosen || undefined}>
            <label className={styles.filterSearch}>
              <Search aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products…"
                aria-label="Search products"
              />
            </label>
            <span className={styles.filterSelect}>
              <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            <span className={styles.filterSelect}>
              <select value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label="Status">
                {STATUS_FILTERS.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label} ({products.filter((p) => inStatus(p, f.key)).length})
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            <button type="button" className={styles.filterButton} onClick={clear} disabled={!filtered}>
              Clear
            </button>
          </div>

          <div
            className={styles.bulkBar}
            role="region"
            aria-label="Selected products"
            data-open={someChosen || undefined}
            aria-hidden={someChosen ? undefined : true}
            inert={!someChosen || undefined}
          >
            <span className={styles.bulkCount}>{chosen.size} selected</span>
            <button type="button" className={styles.filterClear} onClick={() => setPicked(new Set())}>
              Clear selection
            </button>
            <span className={styles.bulkActions}>
              <button type="button" className={styles.bulkButton} onClick={() => bulk("active")} disabled={pending}>
                Activate
              </button>
              <button type="button" className={styles.bulkButton} onClick={() => bulk("hidden")} disabled={pending}>
                Hide
              </button>
              <button type="button" className={styles.bulkButton} onClick={() => bulk("draft")} disabled={pending}>
                Move to drafts
              </button>
              {access.canToggleAvailability ? (
                <button
                  type="button"
                  className={styles.bulkButton}
                  disabled={pending}
                  onClick={() => {
                    const ids = [...chosen];
                    run(async () => {
                      for (const id of ids) {
                        const result = await setProductSoldOut(id, true);
                        if (result.error) return result;
                      }
                      return {};
                    });
                    setPicked(new Set());
                  }}
                >
                  Mark sold out
                </button>
              ) : null}
              {access.canArchive ? (
                <button
                  type="button"
                  className={`${styles.bulkButton} ${styles.bulkDanger}`}
                  onClick={() => bulk("archived")}
                  disabled={pending}
                >
                  Archive
                </button>
              ) : null}
            </span>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <Package />
            </span>
            <h2 className={styles.emptyTitle}>{products.length ? "No matches" : "No products yet"}</h2>
            {filtered ? (
              <button type="button" className={styles.filterClear} onClick={clear}>
                Clear filters
              </button>
            ) : null}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }} aria-busy={pending || undefined}>
            <table className={styles.table}>
              <caption className="sr-only">{words.name} products</caption>
              <thead>
                <tr>
                  {selectable ? (
                    <th scope="col" className={styles.checkCell}>
                      <input
                        type="checkbox"
                        className={styles.check}
                        aria-label="Select all shown products"
                        checked={allChosen}
                        ref={(el) => {
                          if (el) el.indeterminate = someChosen && !allChosen;
                        }}
                        onChange={() => setChosen(allChosen ? new Set() : new Set(rows.map((p) => p.offeringId)))}
                      />
                    </th>
                  ) : null}
                  <th scope="col" className={styles.imageCell}>
                    Image
                  </th>
                  <th scope="col">Product</th>
                  <th scope="col" className={styles.hideSmall}>
                    Category
                  </th>
                  <th scope="col" className={styles.numeric}>
                    Price
                  </th>
                  <th scope="col" className={styles.hideNarrow}>
                    Status
                  </th>
                  <th scope="col" className={styles.hideNarrow}>
                    Featured
                  </th>
                  {store ? null : (
                    <th scope="col" className={`${styles.numeric} ${styles.hideSmall}`}>
                      Prep time
                    </th>
                  )}
                  <th scope="col" className={styles.actionsHead}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const href = path(`/products/${p.offeringId}`);
                  const rowCategory = p.categoryIds.map((id) => categoryName.get(id)).find(Boolean);
                  // No description here (owner request, 2026-12-21): only what changes how it sells.
                  const sub = [
                    p.variants.length > 1 ? `${p.variants.length} ${words.sizes}` : null,
                    p.availableOnline ? null : "Not online",
                    p.availablePos ? null : "Not on POS",
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  const isChosen = chosen.has(p.offeringId);
                  const statusShown = shownStatus[p.offeringId];
                  const featuredShown = shownFeatured[p.offeringId];
                  const rowStatus = statusShown && statusShown.base === p.status ? statusShown.value : p.status;
                  const rowFeatured =
                    featuredShown && featuredShown.base === p.isFeatured ? featuredShown.value : p.isFeatured;
                  return (
                    <tr key={p.offeringId} data-chosen={isChosen || undefined} onClick={() => router.push(href)}>
                      {selectable ? (
                        <td className={styles.checkCell} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            className={styles.check}
                            aria-label={`Select ${p.name}`}
                            checked={isChosen}
                            onChange={() => toggle(p.offeringId)}
                          />
                        </td>
                      ) : null}
                      <td className={styles.imageCell}>
                        <span className={styles.thumb} aria-hidden="true">
                          {p.imageUrl ? (
                            // Storage images are already sized (re-encoded on upload).
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.imageUrl} alt="" width={40} height={40} loading="lazy" />
                          ) : store ? (
                            <ShoppingBasket />
                          ) : (
                            <UtensilsCrossed />
                          )}
                        </span>
                      </td>
                      <td>
                        <span className={styles.productText}>
                          <Link className={styles.productName} href={href} onClick={(e) => e.stopPropagation()}>
                            {p.name}
                          </Link>
                          {sub ? (
                            <span className={styles.productSub} title={sub}>
                              {sub}
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td className={`${styles.muted} ${styles.hideSmall}`}>{rowCategory ?? "—"}</td>
                      <td className={styles.numeric}>
                        {p.fromPriceCents === null ? (
                          "—"
                        ) : (
                          <>
                            <Money cents={p.fromPriceCents} from={p.variants.length > 1} />
                            {p.priceUnit ? ` / ${p.priceUnit}` : ""}
                          </>
                        )}
                      </td>
                      <td className={styles.hideNarrow} onClick={(e) => e.stopPropagation()}>
                        <span className={styles.statusCell}>
                          {access.canEdit && p.status !== "archived" ? (
                            <span className={styles.statusSelect} data-status={rowStatus}>
                              <select
                                value={rowStatus}
                                aria-label={`Status of ${p.name}`}
                                disabled={saving.has(p.offeringId)}
                                onChange={(e) => {
                                  const next = e.target.value as OfferingStatus;
                                  void saveRow(p.offeringId, next, p.status, setShownStatus, () =>
                                    setProductStatus(p.offeringId, next),
                                  );
                                }}
                              >
                                {EDITABLE.map((value) => (
                                  <option key={value} value={value}>
                                    {STATUS[value].label}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown aria-hidden="true" />
                            </span>
                          ) : (
                            <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
                          )}
                          {p.soldOut && p.status === "active" ? <Badge tone="bad">Sold out</Badge> : null}
                        </span>
                      </td>
                      <td className={styles.hideNarrow} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          role="switch"
                          className={styles.toggle}
                          checked={rowFeatured}
                          disabled={!access.canEdit || saving.has(p.offeringId)}
                          aria-label={`Feature ${p.name}`}
                          onChange={(e) => {
                            const on = e.target.checked;
                            void saveRow(p.offeringId, on, p.isFeatured, setShownFeatured, () =>
                              setProductFeatured(p.offeringId, on),
                            );
                          }}
                        />
                      </td>
                      {store ? null : (
                        <td className={`${styles.numeric} ${styles.muted} ${styles.hideSmall}`}>
                          {p.prepMinutes === null ? "—" : `${p.prepMinutes} min`}
                        </td>
                      )}
                      <td className={styles.actionsCell} onClick={(e) => e.stopPropagation()}>
                        <Menu
                          label={`Actions for ${p.name}`}
                          iconOnly
                          trigger={<MoreVertical size={16} />}
                          items={menu(p)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className={styles.tableFoot}>
              <span>
                Showing {rows.length} of {products.length} products
              </span>
              <span>Changes appear on the storefront immediately.</span>
            </p>
          </div>
        )}
      </section>
    </>
  );
}
