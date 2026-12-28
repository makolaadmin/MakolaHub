"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Boxes,
  ChevronDown,
  Hammer,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Warehouse,
  Wrench,
  X,
} from "lucide-react";
import { Badge, Button } from "@makola/ui";
import {
  assetsHref,
  EMPTY_QUERY,
  formatDay,
  SHOWS,
  STATUS_LABEL,
  STATUS_TONE,
  type AssetList,
  type AssetQuery,
  type AssetSetup,
  type AssetShow,
  type AssetSort,
} from "@/lib/admin/assets";
import { exportAssets, findAsset } from "@/lib/admin/asset-actions";
import { useAdminFlash } from "../AdminFlash";
import adminStyles from "../admin.module.css";
import { EmptyList } from "../EmptyList";
import { LabelsPanel } from "./LabelsPanel";
import { Overview, type OverviewCard } from "../Overview";
import styles from "./assets.module.css";
import { Pager } from "../Pager";
import { PickBar, PickCell, PickHead, usePicks } from "../Picks";

/** A label as scanned or typed: a tag ("A-0012", "a12") or a label's link (".../A/A-0012"). */
const LOOKS_LIKE_LABEL = /(?:^|\/)A[- ]?\d{1,9}$/i;

/** The cards over the list: each links to the same choice as the Show filter. */
const OVERVIEW: ReadonlyArray<Omit<OverviewCard, "key" | "value" | "lit" | "href" | "active"> & { show: AssetShow }> = [
  { show: "all", label: "Assets", tone: "neutral", icon: <Boxes aria-hidden="true" /> },
  { show: "service", label: "Service due", note: "in 30 days", tone: "warn", icon: <Wrench aria-hidden="true" /> },
  { show: "repair", label: "In repair", tone: "danger", icon: <Hammer aria-hidden="true" /> },
  {
    show: "warranty",
    label: "Warranty ending",
    note: "in 60 days",
    tone: "info",
    icon: <ShieldAlert aria-hidden="true" />,
  },
];

const EMPTY: Record<AssetShow, string> = {
  all: "No assets yet",
  service: "No service due in the next 30 days",
  repair: "Nothing is in repair",
  warranty: "No warranty ends in the next 60 days",
  no_place: "Every asset has a place",
  retired: "Nothing has been retired",
};

const COLUMNS: ReadonlyArray<{ sort: AssetSort; label: string; className: string }> = [
  { sort: "category", label: "Category", className: `${styles.colCategory} ${styles.wide}` },
  { sort: "place", label: "Place", className: `${styles.colPlace} ${styles.narrow}` },
  { sort: "assigned", label: "Assigned to", className: `${styles.colAssigned} ${styles.wide}` },
  { sort: "status", label: "Status", className: `${styles.colStatus}` },
  { sort: "service", label: "Next service", className: `${styles.colService} ${styles.narrow}` },
];

/**
 * The asset register (ADR-108): overview cards, a search that matches every
 * word (tag, name, serial, make, model, category, place, division, person), filters, sortable
 * columns and pages. Everything is in the address and the database does the work, so a
 * register of thousands stays quick. A scanner typing a label and Enter opens that asset.
 */
export function AssetsView({ setup, list, query }: { setup: AssetSetup; list: AssetList; query: AssetQuery }) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const [pending, start] = useTransition();
  const [exporting, startExport] = useTransition();
  const [labels, setLabels] = useState(false);
  const [search, setSearch] = useState(query.q);
  const typed = useRef(query.q);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { can, location } = setup;

  const go = (next: Partial<AssetQuery>) => {
    const target = { ...query, page: 1, ...next };
    start(() => router.replace(assetsHref(target), { scroll: false }));
  };

  // The search follows typing, a moment after the last key.
  useEffect(() => {
    if (search === typed.current) return;
    const timer = (searchTimer.current = setTimeout(() => {
      typed.current = search;
      go({ q: search });
    }, 300));
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const openLabel = (code: string) => {
    start(async () => {
      const found = await findAsset(code);
      if (found.ok && found.id) router.push(`/assets/${found.id}`);
      else flash(found.error ?? "No asset has this label.", "bad");
    });
  };

  const sortBy = (sort: AssetSort) =>
    go({ sort, dir: query.sort === sort && query.dir === "asc" ? "desc" : "asc", page: query.page });

  const filtered = Boolean(query.q) || Boolean(query.category || query.place || query.division || query.supplier);
  const narrowed = filtered || query.show !== "all";
  const supplier = query.supplier ? setup.suppliers.find((s) => s.id === query.supplier) : null;
  const activePlaces = setup.places.filter((p) => p.isActive || p.id === query.place);
  const activeCategories = setup.categories.filter((c) => c.isActive || c.id === query.category);

  // Sorting keeps the ticks; another filter starts again.
  const picks = usePicks(
    assetsHref({ ...query, page: 1, sort: EMPTY_QUERY.sort, dir: EMPTY_QUERY.dir }),
    list.rows.map((row) => row.id),
  );
  const download = () =>
    startExport(async () => {
      const result = await exportAssets({
        locationId: location.id,
        query: asked(query),
        ids: [...picks.ids],
      });
      if (!result.ok) return flash(result.error, "bad");
      const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: result.filename });
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });

  return (
    <>
      <header className={adminStyles.productsHead}>
        <h1 className={adminStyles.productsTitle}>Assets</h1>
        <div className={`${adminStyles.headActions} ${styles.headActions}`}>
          <Button
            className={styles.labelsButton}
            aria-label="Print labels"
            title="Print labels"
            icon={<Printer aria-hidden="true" />}
            onClick={() => setLabels(true)}
          >
            <span className={styles.labelsWord}>Labels</span>
          </Button>
          {can.edit ? (
            <Button variant="primary" onClick={() => router.push("/assets/new")}>
              <Plus aria-hidden="true" />
              Add asset
            </Button>
          ) : null}
        </div>
      </header>

      <Overview
        cards={OVERVIEW.map((card) => {
          // A second click on the chosen card goes back to every asset.
          const active = query.show === card.show && card.show !== "all";
          return {
            ...card,
            key: card.show,
            value: list.counts[card.show],
            lit: list.counts[card.show] > 0,
            active,
            href: assetsHref({ ...query, show: active ? "all" : card.show, page: 1 }),
          };
        })}
      />

      <section className={`${adminStyles.productsCard} ${styles.list}`} aria-label="Assets">
        <PickBar picks={picks} label="Selected assets" pending={exporting} onExport={download}>
          <div className={adminStyles.toolbar} role="search" aria-label="Filter assets">
            <label className={`${adminStyles.filterSearch} ${styles.search}`}>
              <Search aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  const value = search.trim();
                  if (event.key === "Enter" && LOOKS_LIKE_LABEL.test(value)) {
                    event.preventDefault();
                    // A label opens its asset: the search it typed is not run.
                    clearTimeout(searchTimer.current);
                    typed.current = search;
                    openLabel(value);
                  }
                }}
                placeholder="Search or scan a label…"
                aria-label="Search assets"
                maxLength={120}
              />
            </label>
            <span className={adminStyles.filterSelect}>
              <select
                value={query.show}
                aria-label="Show"
                onChange={(event) => go({ show: event.target.value as AssetShow })}
              >
                {SHOWS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            <span className={adminStyles.filterSelect}>
              <select
                value={query.category ?? ""}
                aria-label="Category"
                onChange={(event) => go({ category: event.target.value || null })}
              >
                <option value="">All categories</option>
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            <span className={adminStyles.filterSelect}>
              <select
                value={query.place ?? ""}
                aria-label="Place"
                onChange={(event) => go({ place: event.target.value || null })}
              >
                <option value="">All places</option>
                {activePlaces.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" />
            </span>
            {setup.divisions.length > 1 ? (
              <span className={adminStyles.filterSelect}>
                <select
                  value={query.division ?? ""}
                  aria-label="Division"
                  onChange={(event) => go({ division: event.target.value || null })}
                >
                  <option value="">All divisions</option>
                  {setup.divisions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" />
              </span>
            ) : null}
            {supplier ? (
              <span className={styles.chosen}>
                {supplier.name}
                <button type="button" aria-label={`Show every supplier's`} onClick={() => go({ supplier: null })}>
                  <X aria-hidden="true" />
                </button>
              </span>
            ) : null}
            {narrowed ? (
              <button
                type="button"
                className={adminStyles.filterButton}
                onClick={() => {
                  setSearch("");
                  typed.current = "";
                  go({ ...EMPTY_QUERY });
                }}
              >
                Clear
              </button>
            ) : null}
          </div>
        </PickBar>

        <div className={styles.body} aria-busy={pending}>
          {list.rows.length === 0 ? (
            <EmptyList icon={<Warehouse />}>{filtered ? "No matches" : EMPTY[query.show]}</EmptyList>
          ) : (
            <div className={styles.scroll}>
              <table className={`${adminStyles.table} ${styles.rows}`} aria-label="Assets">
                <colgroup>
                  <col className={adminStyles.colCheck} />
                  <col className={styles.colTag} />
                  <col />
                  {COLUMNS.map((c) => (
                    <col key={c.sort} className={c.className} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <PickHead picks={picks} />
                    <SortHead sort="tag" label="Tag" query={query} onSort={sortBy} />
                    <SortHead sort="name" label="Asset" query={query} onSort={sortBy} />
                    {COLUMNS.map((c) => (
                      <SortHead
                        key={c.sort}
                        sort={c.sort}
                        label={c.label}
                        query={query}
                        onSort={sortBy}
                        className={c.className}
                      />
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.rows.map((row) => {
                    const href = `/assets/${row.id}`;
                    const assigned = row.staff ?? row.division;
                    return (
                      <tr
                        key={row.id}
                        data-chosen={picks.ids.has(row.id) || undefined}
                        onClick={() => router.push(href)}
                      >
                        <PickCell picks={picks} id={row.id} name={`${row.tag} ${row.name}`} />
                        <td className={styles.tag}>{row.tag}</td>
                        <td>
                          <Link href={href} className={styles.rowLink} onClick={(e) => e.stopPropagation()}>
                            {row.name}
                          </Link>
                          {row.quantity > 1 ? <span className={styles.count}>×{row.quantity}</span> : null}
                          <span className={`${styles.sub} ${styles.phone}`}>
                            {[row.place ?? "No place", row.category].join(" · ")}
                          </span>
                        </td>
                        <td className={`${adminStyles.muted} ${styles.wide}`}>{row.category}</td>
                        <td className={`${row.place ? "" : adminStyles.muted} ${styles.narrow}`}>
                          {row.place ?? "No place"}
                        </td>
                        <td className={`${adminStyles.muted} ${styles.wide}`}>{assigned}</td>
                        <td>
                          <Badge tone={STATUS_TONE[row.status]}>{STATUS_LABEL[row.status]}</Badge>
                        </td>
                        <td className={styles.narrow}>
                          {row.nextService && row.status !== "retired" ? (
                            <span className={row.serviceLate ? styles.late : undefined}>
                              {formatDay(row.nextService)}
                              {row.serviceLate ? <span className={styles.srOnly}> (late)</span> : null}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <Pager
          page={list.page}
          size={list.size}
          total={list.total}
          hrefFor={(page) => assetsHref({ ...query, page })}
        />
      </section>
      {labels ? (
        <LabelsPanel
          title="Print labels"
          wanted={{ locationId: location.id, query: asked(query) }}
          onClose={() => setLabels(false)}
        />
      ) : null}
      {region}
    </>
  );
}

/** The register's filters as its address holds them, for the server to read again. */
const asked = (query: AssetQuery) => Object.fromEntries(new URLSearchParams(assetsHref(query).split("?")[1] ?? ""));

function SortHead({
  sort,
  label,
  query,
  onSort,
  className,
}: {
  sort: AssetSort;
  label: string;
  query: AssetQuery;
  onSort: (sort: AssetSort) => void;
  className?: string;
}) {
  const active = query.sort === sort;
  const Arrow = active && query.dir === "desc" ? ArrowDown : ArrowUp;
  return (
    <th
      scope="col"
      className={className}
      aria-sort={active ? (query.dir === "asc" ? "ascending" : "descending") : undefined}
    >
      <button type="button" className={styles.sort} data-idle={active ? undefined : ""} onClick={() => onSort(sort)}>
        {label}
        <Arrow aria-hidden="true" />
      </button>
    </th>
  );
}
