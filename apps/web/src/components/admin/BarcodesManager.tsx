"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, CircleCheck, Package, ScanBarcode, X } from "lucide-react";
import { Button, IconButton } from "@makola/ui";
import { soundRefused, useScanner } from "@/components/staff/useScanner";
import { setBarcode } from "@/lib/admin/barcode-actions";
import { productPath } from "@/lib/admin/product-paths";
import { byBarcode, isWholeBarcode } from "@/lib/barcode";
import { useAdminFlash } from "./AdminFlash";
import { EmptyList } from "./EmptyList";
import { Pager } from "./Pager";
import { usePages } from "./usePages";
import { ViewTiles } from "./ViewTiles";
import styles from "./admin.module.css";
import own from "./barcodes.module.css";

/** One pack the Store sells, or the product itself when it has no packs. */
export interface BarcodeRow {
  readonly id: string;
  readonly offeringId: string;
  readonly name: string;
  readonly brand: string | null;
  readonly pack: string | null;
  readonly imageUrl: string | null;
  readonly barcode: string | null;
}

type View = "missing" | "done";

const label = (row: BarcodeRow) => (row.pack ? `${row.name}, ${row.pack}` : row.name);

/** Every word is in the brand, the name or the pack. */
function matches(row: BarcodeRow, words: readonly string[]) {
  const text = `${row.brand ?? ""} ${row.name} ${row.pack ?? ""}`.toLowerCase();
  return words.every((word) => text.includes(word));
}

/**
 * Barcodes (ADR-153). Scan a pack and choose what it is, or choose first and then scan: with both
 * known it is saved, and the page is ready for the next pack. One box takes a barcode typed by hand
 * and a product's name.
 */
export function BarcodesManager({ rows: saved }: { rows: readonly BarcodeRow[] }) {
  const router = useRouter();
  const { flash, region } = useAdminFlash();
  const box = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [view, setView] = useState<View>("missing");
  /** Scanned, and waiting for its product. */
  const [code, setCode] = useState<string | null>(null);
  /** Chosen, and waiting for its barcode. */
  const [chosen, setChosen] = useState<string | null>(null);
  /** The scanned barcode's own product, when it has one already. */
  const [known, setKnown] = useState<{ row: BarcodeRow; code: string } | null>(null);
  const [last, setLast] = useState<{ row: BarcodeRow; code: string } | null>(null);
  /** What was saved here, until the page has read it back. */
  const [given, setGiven] = useState<Readonly<Record<string, string | null>>>({});
  const [pending, start] = useTransition();

  const rows = saved.map((row) => (row.id in given ? { ...row, barcode: given[row.id]! } : row));
  const missing = rows.filter((row) => !row.barcode);
  const typed = text.trim();
  const words = /^\d+$/.test(typed) ? [] : typed.toLowerCase().split(/\s+/).filter(Boolean);
  const found = (view === "missing" ? missing : rows.filter((row) => row.barcode)).filter((row) => matches(row, words));
  const { rows: onPage, pager } = usePages(found, `${view}|${words.join(" ")}`);
  const target = missing.find((row) => row.id === chosen) ?? null;

  const next = () => {
    setCode(null);
    setChosen(null);
    setText("");
    box.current?.focus();
  };

  const save = (row: BarcodeRow, barcode: string | null) => {
    if (pending) return;
    start(async () => {
      const result = await setBarcode({ variantId: row.id, barcode, was: row.barcode });
      if (result.error) {
        soundRefused();
        flash(result.error, "bad");
        router.refresh();
        return;
      }
      setGiven((all) => ({ ...all, [row.id]: barcode }));
      setLast(barcode ? { row: { ...row, barcode }, code: barcode } : null);
      next();
      router.refresh();
    });
  };

  const take = (scanned: string) => {
    setText("");
    setKnown(null);
    if (pending) return soundRefused();
    const owner = byBarcode(rows, (row) => row.barcode, scanned);
    if (owner) {
      soundRefused();
      setCode(null);
      setKnown({ row: owner, code: scanned });
      return;
    }
    if (scanned.length < 8) {
      soundRefused();
      flash("That is only part of a barcode. Type all the digits under it.", "bad");
      return;
    }
    setView("missing");
    // A misread is asked about, not saved: its last digit does not fit the others.
    if (target && isWholeBarcode(scanned)) return save(target, scanned);
    setCode(scanned);
    box.current?.focus();
  };
  useScanner(take);

  const choose = (row: BarcodeRow) => {
    setKnown(null);
    if (code) save(row, code);
    else setChosen(row.id === chosen ? null : row.id);
  };

  const enter = () => {
    if (/^[\d\s-]+$/.test(typed)) take(typed.replace(/\D/g, "").slice(0, 14));
    // One product answers to it: no need to reach for the mouse.
    else if (view === "missing" && found.length === 1) choose(found[0]!);
  };

  return (
    <>
      <header className={styles.productsHead}>
        <div>
          <h1 className={styles.productsTitle}>Barcodes</h1>
          <p className={styles.productsCount}>
            {rows.length - missing.length} of {rows.length} Store products have one
          </p>
        </div>
      </header>

      <section className={own.scan} aria-label="Scan">
        <form
          className={own.box}
          onSubmit={(event) => {
            event.preventDefault();
            enter();
          }}
        >
          <ScanBarcode aria-hidden="true" />
          <input
            ref={box}
            // The page is for scanning: a name can be typed at once.
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-label={code ? "Find the product" : "Scan a pack or find a product"}
            placeholder={code ? "Find the product" : "Scan a pack or find a product"}
            autoComplete="off"
            spellCheck={false}
          />
        </form>
        <div className={own.line} role="status">
          {code ? (
            <>
              <span className={own.code}>{code}</span>
              <span>
                {isWholeBarcode(code) ? "Which product is it?" : "Check it with the pack: its last digit does not fit."}
              </span>
              <IconButton label="Forget this barcode" icon={<X />} onClick={next} />
            </>
          ) : target ? (
            <>
              <strong>{label(target)}</strong>
              <span>Now scan it.</span>
              <IconButton label="Choose another product" icon={<X />} onClick={next} />
            </>
          ) : known ? (
            <>
              <CircleAlert className={own.bad} aria-hidden="true" />
              <span className={own.code}>{known.code}</span>
              <span>
                is already on <Link href={productPath(known.row.offeringId, "store")}>{label(known.row)}</Link>
              </span>
            </>
          ) : last ? (
            <>
              <CircleCheck className={own.good} aria-hidden="true" />
              <strong>{label(last.row)}</strong>
              <span className={own.code}>{last.code}</span>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => save(last.row, null)}>
                Undo
              </Button>
            </>
          ) : (
            <span>Scan a pack, then choose its product.</span>
          )}
        </div>
      </section>

      <ViewTiles<View>
        label="Products"
        value={view}
        onChange={(to) => {
          setView(to);
          setCode(null);
          setChosen(null);
        }}
        tiles={[
          { value: "missing", label: "No barcode", icon: <Package />, count: missing.length },
          { value: "done", label: "With barcode", icon: <CircleCheck />, count: rows.length - missing.length },
        ]}
      />

      <section
        className={styles.productsCard}
        aria-label={view === "missing" ? "Products without a barcode" : "Products with a barcode"}
      >
        {onPage.length === 0 ? (
          <EmptyList icon={<ScanBarcode />}>
            {words.length
              ? "No product here has that name"
              : view === "missing"
                ? "Every product has a barcode"
                : "No barcodes yet"}
          </EmptyList>
        ) : (
          <ul className={own.list}>
            {onPage.map((row) => {
              const inside = (
                <>
                  <span className={own.photo} aria-hidden="true">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {row.imageUrl ? <img src={row.imageUrl} alt="" loading="lazy" /> : <Package />}
                  </span>
                  <span className={own.name}>
                    {row.name}
                    {row.pack || row.brand ? <small>{[row.brand, row.pack].filter(Boolean).join(" · ")}</small> : null}
                  </span>
                  {row.barcode ? <span className={own.code}>{row.barcode}</span> : null}
                </>
              );
              return (
                <li key={row.id}>
                  {row.barcode ? (
                    <Link href={productPath(row.offeringId, "store")}>{inside}</Link>
                  ) : (
                    <button
                      type="button"
                      aria-pressed={row.id === chosen}
                      disabled={pending}
                      onClick={() => choose(row)}
                    >
                      {inside}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <Pager {...pager} quiet />
      </section>
      {region}
    </>
  );
}
