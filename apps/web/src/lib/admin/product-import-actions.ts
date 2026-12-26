"use server";

import type { Json } from "@makola/database";
import { makolaErrorCode } from "@makola/domain";
import { adminDivision, refreshDivisions, type AdminDivision } from "./division-server";
import { batches, readImport, type ImportProduct, type RowProblem } from "./product-import";
import { reportUnexpected } from "@/lib/observability/report";

/**
 * Admin → Products → Import (M5.7, ADR-098). The file is read here, on the server; the
 * database checks every product again through api.import_products, with the importer's
 * own session: catalogue.edit, catalogue.price with two-step verification, and
 * inventory.adjust for stock. A chosen file is checked by a dry run that writes nothing.
 */

export interface PreviewRow {
  readonly row: number;
  readonly name: string;
  readonly packs: readonly { readonly name: string; readonly price_cents: number; readonly stock?: number }[];
  readonly category?: string;
  readonly tax?: string;
  readonly outcome: "new" | "skipped" | "problem";
  readonly message?: string;
}

export type ImportResult =
  | { readonly kind: "error"; readonly error: string }
  | {
      readonly kind: "preview";
      readonly rows: readonly PreviewRow[];
      readonly newCategories: readonly string[];
      readonly counts: { readonly new: number; readonly skipped: number; readonly problems: number };
    }
  | { readonly kind: "done"; readonly imported: number; readonly skipped: number }
  | { readonly kind: "partial"; readonly imported: number; readonly error: string };

interface DbResult {
  readonly products: readonly { row: number; name: string; outcome: PreviewRow["outcome"]; message?: string }[];
  readonly new_categories: readonly string[];
  readonly counts: { new: number; skipped: number; problems: number };
}

const MAX_BYTES = 1_000_000;

function sentence(text: string): string {
  return text ? text[0]!.toUpperCase() + text.slice(1) + (/[.!?]$/.test(text) ? "" : ".") : text;
}

function refused(message: string): string {
  switch (makolaErrorCode(message)) {
    case "FORBIDDEN":
      return message.includes("catalogue.price") || message.includes("price")
        ? "Prices need a manager signed in with two-step verification."
        : message.includes("stock")
          ? "Stock counts need permission to adjust stock at the Store."
          : "You don't have permission to import Store products.";
    case "MFA_REQUIRED":
      return "Prices need a manager signed in with two-step verification.";
    case "INVALID_INPUT":
      return sentence(message.split(": ").slice(1).join(": ")) || "Check the file.";
    default:
      reportUnexpected("admin/product-import-actions", message);
      return "Something went wrong. Please try again.";
  }
}

async function readForm(form: FormData) {
  const scope = await adminDivision("store");
  if ("error" in scope) return { error: scope.error } as const;
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the spreadsheet, saved as CSV." } as const;
  if (file.size > MAX_BYTES) return { error: "The file is over 1 MB. Split it into smaller files." } as const;
  if (!/\.(csv|txt)$/i.test(file.name) && !/csv|text\/plain/.test(file.type)) {
    return { error: "Not a CSV file. In your spreadsheet, choose Save as or Download, then CSV." } as const;
  }
  const status = form.get("status") === "active" ? "active" : "draft";
  const read = readImport(await file.text());
  if (!read.ok) return { error: read.error } as const;
  return { scope, status, products: read.products, problems: read.problems } as const;
}

async function call(
  scope: AdminDivision,
  status: string,
  products: readonly ImportProduct[],
  dryRun: boolean,
): Promise<DbResult> {
  const p = { division_id: scope.divisionId, status, dry_run: dryRun, products } as unknown as Json;
  const { data, error } = await scope.client.rpc("import_products", { p });
  if (error) throw new Error(error.message);
  return data as unknown as DbResult;
}

/** The preview: the file's own problems first, then what the database says of each product. */
function preview(
  products: readonly ImportProduct[],
  problems: readonly RowProblem[],
  results: DbResult[],
): ImportResult {
  const byRow = new Map(results.flatMap((r) => r.products).map((p) => [p.row, p]));
  const rows: PreviewRow[] = [
    ...problems.map((p) => ({ row: p.row, name: p.name, packs: [], outcome: "problem" as const, message: p.message })),
    ...products.map((p) => {
      const said = byRow.get(p.row);
      return {
        row: p.row,
        name: p.name,
        packs: p.packs.map((k) => ({
          name: k.name,
          price_cents: k.price_cents,
          ...(k.stock !== undefined ? { stock: k.stock } : {}),
        })),
        ...(p.category ? { category: p.category } : {}),
        ...(p.tax ? { tax: p.tax } : {}),
        outcome: said?.outcome ?? "problem",
        ...(said?.message ? { message: sentence(said.message) } : {}),
      };
    }),
  ].sort((a, b) => a.row - b.row);
  const count = (o: PreviewRow["outcome"]) => rows.filter((r) => r.outcome === o).length;
  return {
    kind: "preview",
    rows,
    newCategories: [...new Set(results.flatMap((r) => r.new_categories))],
    counts: { new: count("new"), skipped: count("skipped"), problems: count("problem") },
  };
}

/** Checks a chosen file: reads it and asks the database, which writes nothing. */
export async function checkImport(form: FormData): Promise<ImportResult> {
  const read = await readForm(form);
  if ("error" in read) return { kind: "error", error: read.error! };
  try {
    const results: DbResult[] = [];
    for (const batch of batches(read.products)) {
      results.push(await call(read.scope, read.status, batch, true));
    }
    return preview(read.products, read.problems, results);
  } catch (error) {
    return { kind: "error", error: refused(error instanceof Error ? error.message : "") };
  }
}

/**
 * "Import": checks the whole file again, and imports only when no row has a problem. The
 * database takes a batch at a time, each all or nothing; products already in the Store are
 * skipped, so if a later batch fails the same file can be imported again.
 */
export async function runImport(form: FormData): Promise<ImportResult> {
  const read = await readForm(form);
  if ("error" in read) return { kind: "error", error: read.error! };
  let imported = 0;
  let skipped = 0;
  try {
    const checked: DbResult[] = [];
    for (const batch of batches(read.products)) {
      checked.push(await call(read.scope, read.status, batch, true));
    }
    const shown = preview(read.products, read.problems, checked);
    if (shown.kind === "preview" && shown.counts.problems > 0) return shown;

    for (const batch of batches(read.products)) {
      const result = await call(read.scope, read.status, batch, false);
      if (result.counts.problems > 0) {
        const first = result.products.find((p) => p.outcome === "problem");
        throw new Error(
          `MAKOLA_INVALID_INPUT: ${first?.name ?? "a product"}: ${first?.message ?? "could not be saved"}`,
        );
      }
      imported += result.counts.new;
      skipped += result.counts.skipped;
    }
  } catch (error) {
    const message = refused(error instanceof Error ? error.message : "");
    if (imported > 0) {
      refreshDivisions();
      return { kind: "partial", imported, error: message };
    }
    return { kind: "error", error: message };
  }
  if (imported > 0) refreshDivisions();
  return { kind: "done", imported, skipped };
}
