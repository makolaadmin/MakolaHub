/**
 * What deleting products answered (ADR-147). The database decides: a product goes only when it
 * is archived everywhere and nothing ever used it; the others are kept, each with a reason.
 */

const WHY = {
  not_archived: "Not archived everywhere it is sold",
  other_division: "The Kitchen and the Store both list it, so someone who manages both must delete it",
  ordered: "Ordered before",
  stock: "Has stock history",
  purchase_order: "On a purchase order",
  promotion: "Used by a promotion or an advert",
} as const;

export interface KeptProduct {
  readonly id: string;
  readonly name: string;
  /** In plain words, for the list. */
  readonly why: string;
}

export interface DeletedProducts {
  readonly deleted: readonly { readonly id: string; readonly name: string }[];
  readonly kept: readonly KeptProduct[];
  /** Files in the storage that belonged only to the deleted products. */
  readonly photos: readonly string[];
}

const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value : []);

/** `api.delete_products`' answer. A reason this version does not know still reads well. */
export function toDeletedProducts(data: unknown): DeletedProducts {
  const answer = (data ?? {}) as Record<string, unknown>;
  const deleted = list(answer.deleted);
  return {
    deleted: deleted.map((d) => ({ id: String(d.id), name: String(d.name) })),
    kept: list(answer.kept).map((k) => ({
      id: String(k.id),
      name: String(k.name),
      why: WHY[k.why as keyof typeof WHY] ?? "Something still uses it",
    })),
    photos: deleted.flatMap((d) => (Array.isArray(d.photos) ? d.photos.map(String) : [])),
  };
}

const count = (n: number) => `${n} ${n === 1 ? "product" : "products"}`;

/** "Chin Chin was deleted.", "3 products were deleted." */
export function deletedLine(deleted: DeletedProducts["deleted"]): string {
  if (deleted.length === 0) return "Already deleted.";
  return deleted.length === 1 ? `${deleted[0]!.name} was deleted.` : `${count(deleted.length)} were deleted.`;
}

/** The head of the list of kept ones: "2 deleted, 1 kept", or "1 product was kept". */
export function keptTitle({ deleted, kept }: Pick<DeletedProducts, "deleted" | "kept">): string {
  if (deleted.length > 0) return `${deleted.length} deleted, ${kept.length} kept`;
  return kept.length === 1 ? `${kept[0]!.name} was kept` : `${count(kept.length)} were kept`;
}
