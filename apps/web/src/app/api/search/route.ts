import { NextResponse } from "next/server";
import { APPS } from "@makola/config";
import { getCurrentApp } from "@/lib/current-app";
import { listOnlineCatalogue } from "@/lib/catalogue/catalogue";
import { formatCents, productUrl } from "@/lib/catalogue/paths";
import type { SearchItem } from "@/lib/catalogue/search";

/**
 * Everything sold online, for the landing search (UI_UX §2.10). The browser asks once
 * and searches it there, so what people type is never sent. Public catalogue data with
 * no session, the same for every visitor, so it may be cached for a minute like the
 * landing page itself. Staff hosts answer 404.
 */
export async function GET() {
  if (APPS[await getCurrentApp()].audience === "staff") {
    return NextResponse.json({ error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
  }
  try {
    const items = (await listOnlineCatalogue()).map((item): SearchItem => {
      const unit = item.orderableOnline ? null : item.variants[0]?.unit;
      return {
        id: item.offeringId,
        division: item.division,
        name: item.name,
        description: item.description,
        imageUrl: item.imageUrl,
        href: productUrl(item.division, item.slug),
        price: `${item.variants.length > 1 ? "From " : ""}${formatCents(item.fromPriceCents)}${unit ? ` / ${unit}` : ""}`,
      };
    });
    return NextResponse.json(
      { items },
      { headers: { "cache-control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300" } },
    );
  } catch (error) {
    console.error("search: catalogue unavailable", error);
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
