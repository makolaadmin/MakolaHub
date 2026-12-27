"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, MoreVertical, Package, Search, ShoppingBasket, UtensilsCrossed } from "lucide-react";
import type { DivisionCode } from "@makola/config";
import { Badge, Menu, Money, type BadgeTone, type MenuEntry } from "@makola/ui";
import { byBarcode } from "@/lib/barcode";
import type { AdminAccess, AdminCategory, AdminProduct, OfferingStatus } from "@/lib/admin/catalogue";
import {
  setProductFeatured,
  setProductSoldOut,
  setProductStatus,
  setProductsStatus,
} from "@/lib/admin/catalogue-actions";
import { DIVISION_WORDS, showOf, type Show } from "@/lib/admin/division";
import { exportProducts } from "@/lib/admin/product-export-actions";
import { productPath, productsPath } from "@/lib/admin/product-paths";
import { EmptyList } from "./EmptyList";
import { DeleteProducts } from "./DeleteProducts";
import { DivisionFilter } from "./DivisionFilter";
import { ExportButton } from "./ExportButton";
import { useAdminFlash } from "./AdminFlash";
import styles from "./admin.module.css";
import { Pager } from "./Pager";
import { saveCsv } from "./saveCsv";
import { usePages } from "./usePages";

type StatusFilter = "listed" | OfferingStatus;
const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "listed", label: "All statuses" },
  { key: "active", label: "Active" },
  { key: "hidden", label: "Hidden" },
  { key: "draft", label: "Drafts" },
  { key: "archived", label: "Archived" },
];
/** Drops the shown values whose base the server no longer has; the same object when none goes. */
function forgetSettled<T>(
  shown: Record<string, { value: T; base: T }>,
  server: (id: string) => T | undefined,
): Record<string, { value: T; base: T }> {
  let next: Record<string, { value: T; base: T }> | null = null;
  for (const [id, entry] of Object.entries(shown)) {
    if (server(id) === entry.base) continue;
    next ??= { ...shown };
    delete next[id];
  }
  return next ?? shown;
}

/** What the inline status select offers; archiving stays in the row menu. */
const EDITABLE: OfferingStatus[] = ["active", "hidden", "draft"];

const STATUS: Record<OfferingStatus, { label: string; tone: BadgeTone }> = {
  active: { label: "Active", tone: "good" },
  draft: { label: "Draft", tone: "warn" },
  hidden: { label: "Hidden", tone: "neutral" },
  archived: { label: "Archived", tone: "neutral" },
};

/** One division's products, with its categories and what the person may do there. */
export interface ProductSide {
  readonly code: DivisionCode;
  readonly products: AdminProduct[];
  readonly categories: AdminCategory[];
  readonly access: AdminAccess;
}

type Row = AdminProduct & { readonly division: DivisionCode };

/** The products of the divisions the person sees, together or one of them (ADR-093). */
export function ProductsTable({ sides, initialQuery }: { sides: readonly ProductSide[]; initialQuery: string }) {
  const router = useRouter();
  const divisions = sides.map((s) => s.code);
  const both = divisions.length > 1;
  // Kept in the address, so a refresh, Back and a product's page keep it.
  const show = showOf(useSearchParams().get("show"), divisions);
  const listed = sides.filter((s) => show === "all" || s.code === show);
  const accessTo = (p: Row) => sides.find((s) => s.code === p.division)!.access;
  const products: Row[] = listed.flatMap((s) => s.products.map((p) => ({ ...p, division: s.code })));
  // Each division's products come by name; together they are sorted again.
  if (listed.length > 1)
    products.sort(
      (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.division.localeCompare(b.division),
    );
  // Dishes only: the column stays for whoever sees the Kitchen, so the filter moves nothing.
  const prep = divisions.includes("kitchen");
  const [status, setStatus] = useState<StatusFilter>("listed");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState(initialQuery);
  const { flash, region } = useAdminFlash();
  /** Archived products about to be deleted (ADR-147). */
  const [deleting, setDeleting] = useState<readonly Row[] | null>(null);
  const [pending, startTransition] = useTransition();
  // Row changes show at once and save in the background; only that row waits, and a
  // failed save puts it back (owner request, 2026-12-21).
  // A shown value counts only while the server still has the value it replaced: once
  // the refresh brings the saved value (or another change), the server's value shows.
  type Shown<T> = Record<string, { value: T; base: T }>;
  const [shownStatus, setShownStatus] = useState<Shown<OfferingStatus>>({});
  const [shownFeatured, setShownFeatured] = useState<Shown<boolean>>({});
  // When a refreshed list arrives, a shown value whose base the server no longer has is
  // forgotten. Kept, it would show again once the server came back to that base: a row moved
  // Active → Hidden → Active by hand and then hidden from the bulk bar kept showing Active
  // (owner report, 2026-12-24).
  const [seenSides, setSeenSides] = useState(sides);
  if (seenSides !== sides) {
    setSeenSides(sides);
    const server = new Map(sides.flatMap((s) => s.products).map((p) => [p.offeringId, p]));
    setShownStatus((m) => forgetSettled(m, (id) => server.get(id)?.status));
    setShownFeatured((m) => forgetSettled(m, (id) => server.get(id)?.isFeatured));
  }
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
      flash(result.error, "bad");
      return;
    }
    router.refresh();
  };
  const categoryName = new Map(sides.flatMap((s) => s.categories).map((c) => [c.id, c.name]));
  const choose = (value: Show) => {
    // A category is one division's: it does not follow to the other.
    if (value !== "all" && !sides.find((s) => s.code === value)?.categories.some((c) => c.id === category)) {
      setCategory("");
    }
    window.history.replaceState(null, "", productsPath(value));
  };

  // "All statuses" leaves archived products out, as the menu does.
  const inStatus = (p: Row, f: StatusFilter) => (f === "listed" ? p.status !== "archived" : p.status === f);
  const term = query.trim().toLowerCase();
  // Scanning a pack into the search box finds it (M5.1), in whichever form its code is saved.
  const packs = products.flatMap((p) => p.variants.map(({ barcode }) => ({ product: p, barcode })));
  const scanned = byBarcode(packs, (pack) => pack.barcode, term)?.product;
  const rows = products.filter(
    (p) =>
      inStatus(p, status) &&
      (!category || p.categoryIds.includes(category)) &&
      (!term ||
        p.name.toLowerCase().includes(term) ||
        p.brand?.toLowerCase().includes(term) ||
        p === scanned ||
        p.variants.some((v) => v.sku?.toLowerCase().includes(term))),
  );
  const filtered = Boolean(term) || Boolean(category) || status !== "listed";
  const { rows: onPage, pager } = usePages(rows, [show, status, category, term].join("|"));
  // Row selection for the bulk bar; only rows still shown count. Everyone may pick rows to
  // export; the bar offers the changes only where every picked row may be edited.
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const chosenRows = rows.filter((p) => picked.has(p.offeringId));
  const chosen = new Set(chosenRows.map((p) => p.offeringId));
  // The box in the head picks the page's rows; what was picked on another page stays picked.
  const pickableHere = onPage.map((p) => p.offeringId);
  const allChosen = pickableHere.length > 0 && pickableHere.every((id) => chosen.has(id));
  const someChosen = chosen.size > 0;
  // Only archived rows picked: there is nothing left to archive, so the bar offers Delete there.
  const allArchived = someChosen && chosenRows.every((p) => p.status === "archived");
  const setChosen = (next: ReadonlySet<string>) => setPicked(next);
  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  // The bar changes every selected row at once on screen, as the row's own select does, and saves
  // them in one call (ADR-127). Each shown value's base is the server's status at the click, so a
  // refreshed list clears it (forgetSettled); a refusal puts every row back. Archiving is not
  // shown ahead: the select has no Archived, so those rows only wait.
  const bulk = (to: OfferingStatus) => {
    const changed = chosenRows.filter((p) => p.status !== to);
    const ids = changed.map((p) => p.offeringId);
    setPicked(new Set());
    if (ids.length === 0) return;
    const forget = (m: Shown<OfferingStatus>) => {
      const next = { ...m };
      for (const id of ids) delete next[id];
      return next;
    };
    if (to !== "archived") {
      setShownStatus((m) => {
        const next = { ...m };
        for (const p of changed) next[p.offeringId] = { value: to, base: p.status };
        return next;
      });
    }
    setSaving((s) => new Set([...s, ...ids]));
    startTransition(async () => {
      const result = await setProductsStatus(ids, to);
      setSaving((s) => new Set([...s].filter((id) => !ids.includes(id))));
      if (result.error) {
        setShownStatus(forget);
        flash(result.error, "bad");
      }
    });
  };
  const exportChosen = () =>
    startTransition(async () => {
      const result = await exportProducts([...chosen]);
      if (!result.ok) return flash(result.error, "bad");
      saveCsv(result.csv, result.filename);
    });
  const clear = () => {
    setQuery("");
    setCategory("");
    setStatus("listed");
  };

  const run = (action: () => Promise<{ error?: string }>) =>
    startTransition(async () => {
      const result = await action();
      if (result.error) flash(result.error, "bad");
      router.refresh();
    });

  const menu = (p: Row): MenuEntry[] => {
    const access = accessTo(p);
    const items: MenuEntry[] = [{ label: "Edit", onSelect: () => router.push(productPath(p.offeringId, show)) }];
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
      if (p.status === "archived") {
        items.push(
          { label: "Restore as draft", onSelect: () => run(() => setProductStatus(p.offeringId, "draft")) },
          { label: "Delete…", tone: "danger", onSelect: () => setDeleting([p]) },
        );
      } else {
        items.push({
          label: "Archive",
          tone: "danger",
          onSelect: () => run(() => setProductStatus(p.offeringId, "archived")),
        });
      }
    }
    return items;
  };

  return (
    <>
      {region}
      <DeleteProducts
        products={deleting}
        flash={flash}
        onClose={() => setDeleting(null)}
        onDeleted={() => setPicked(new Set())}
      />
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
            <DivisionFilter divisions={divisions} all="All products" value={show} onChange={choose} />
            <span className={`${styles.filterSelect} ${styles.setSelect}`}>
              <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
                <option value="">All categories</option>
                {listed.map((s) => {
                  const options = s.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ));
                  return listed.length > 1 ? (
                    <optgroup key={s.code} label={DIVISION_WORDS[s.code].name}>
                      {options}
                    </optgroup>
                  ) : (
                    options
                  );
                })}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            <span className={`${styles.filterSelect} ${styles.setSelect}`}>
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
              <ExportButton onClick={exportChosen} pending={pending} />
              {chosenRows.every((p) => accessTo(p).canEdit) ? (
                <>
                  <button type="button" className={styles.bulkButton} onClick={() => bulk("active")} disabled={pending}>
                    Activate
                  </button>
                  <button type="button" className={styles.bulkButton} onClick={() => bulk("hidden")} disabled={pending}>
                    Hide
                  </button>
                  <button type="button" className={styles.bulkButton} onClick={() => bulk("draft")} disabled={pending}>
                    Move to drafts
                  </button>
                </>
              ) : null}
              {chosenRows.every((p) => accessTo(p).canToggleAvailability) ? (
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
              {chosenRows.every((p) => accessTo(p).canArchive) ? (
                <button
                  type="button"
                  className={`${styles.bulkButton} ${styles.bulkDanger}`}
                  onClick={() => (allArchived ? setDeleting(chosenRows) : bulk("archived"))}
                  disabled={pending}
                >
                  {allArchived ? "Delete…" : "Archive"}
                </button>
              ) : null}
            </span>
          </div>
        </div>

        {rows.length === 0 ? (
          <EmptyList icon={<Package />}>{products.length ? "No matches" : "No products yet"}</EmptyList>
        ) : (
          <div style={{ overflowX: "auto" }} aria-busy={pending || undefined}>
            <table className={`${styles.table} ${styles.productRows}`} data-both={both || undefined}>
              <caption className="sr-only">
                {listed.length > 1 ? "Products" : `${DIVISION_WORDS[listed[0]!.code].name} products`}
              </caption>
              {/* Set widths: a filter changes the rows and moves no column. */}
              <colgroup>
                <col className={styles.colCheck} />
                <col className={styles.colImage} />
                <col />
                {both ? <col className={`${styles.colSoldBy} ${styles.soldByCell}`} /> : null}
                <col className={`${styles.colCategory} ${styles.groupCell} ${styles.hideSmall}`} />
                <col className={styles.colPrice} />
                <col className={`${styles.colStatus} ${styles.hideNarrow}`} />
                <col className={`${styles.colFeatured} ${styles.hideNarrow}`} />
                {prep ? <col className={`${styles.colPrep} ${styles.prepCell} ${styles.hideSmall}`} /> : null}
                <col className={styles.colActions} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className={styles.checkCell}>
                    <input
                      type="checkbox"
                      className={styles.check}
                      aria-label="Select all shown products"
                      checked={allChosen}
                      ref={(el) => {
                        if (el) el.indeterminate = someChosen && !allChosen;
                      }}
                      onChange={() =>
                        setChosen(
                          new Set(
                            allChosen
                              ? [...chosen].filter((id) => !pickableHere.includes(id))
                              : [...chosen, ...pickableHere],
                          ),
                        )
                      }
                    />
                  </th>
                  <th scope="col" className={styles.imageCell}>
                    Image
                  </th>
                  <th scope="col">Product</th>
                  {both ? (
                    <th scope="col" className={styles.soldByCell}>
                      Sold by
                    </th>
                  ) : null}
                  <th scope="col" className={`${styles.groupCell} ${styles.hideSmall}`}>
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
                  {prep ? (
                    <th scope="col" className={`${styles.numeric} ${styles.prepCell} ${styles.hideSmall}`}>
                      Prep time
                    </th>
                  ) : null}
                  <th scope="col" className={styles.actionsHead}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {onPage.map((p) => {
                  const href = productPath(p.offeringId, show);
                  const access = accessTo(p);
                  const words = DIVISION_WORDS[p.division];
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
                      <td className={styles.checkCell} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          className={styles.check}
                          aria-label={`Select ${p.name}`}
                          checked={isChosen}
                          onChange={() => toggle(p.offeringId)}
                        />
                      </td>
                      <td className={styles.imageCell}>
                        <span className={styles.thumb} aria-hidden="true">
                          {p.imageUrl ? (
                            // Storage images are already sized (re-encoded on upload).
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.imageUrl} alt="" width={40} height={40} loading="lazy" />
                          ) : p.division === "store" ? (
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
                          {both ? (
                            <span className={`${styles.productSub} ${styles.onlySmall}`}>{words.name}</span>
                          ) : null}
                        </span>
                      </td>
                      {both ? <td className={`${styles.muted} ${styles.soldByCell}`}>{words.name}</td> : null}
                      <td className={`${styles.muted} ${styles.groupCell} ${styles.hideSmall}`}>
                        {rowCategory ?? "—"}
                      </td>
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
                      {prep ? (
                        <td className={`${styles.numeric} ${styles.muted} ${styles.prepCell} ${styles.hideSmall}`}>
                          {p.prepMinutes === null ? "—" : `${p.prepMinutes} min`}
                        </td>
                      ) : null}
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
          </div>
        )}
        <Pager {...pager} />
      </section>
    </>
  );
}
