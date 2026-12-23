import type { Metadata } from "next";
import { cookies } from "next/headers";
import { readSupabasePublicEnv } from "@makola/database";
import { productImageUrl } from "@/lib/catalogue/catalogue";
import { loadRegister } from "@/lib/pos/session";
import { PosLockGate } from "@/components/pos/PosLock";
import { PosRegister } from "@/components/pos/PosRegister";
import { PosTillRequired } from "@/components/pos/PosTill";
import { SIDE_COOKIE } from "@/components/pos/till-side";

export const metadata: Metadata = { title: "Register · Makola POS" };

/**
 * pos.register (M2.7; SECURITY §12.2, ADR-031). The cashier's register for every
 * division they may sell at this location. Without pos.access and
 * pos.order.create at an outlet: the 403 page. Where the location requires a
 * registered till and this device is not one: the till screen.
 */
export default async function PosHome(props: PageProps<"/pos">) {
  // `?division=` (the landing after sign-in) opens on that division; a division the cashier does not sell is a 403.
  const raw = (await props.searchParams).division;
  const division = raw === "kitchen" || raw === "store" ? raw : null;
  const { load } = await loadRegister(typeof raw === "string" ? raw : null);
  const { info } = load;
  if (load.kind === "till") {
    return <PosTillRequired state={info.terminal_state} location={info.location?.name ?? null} />;
  }
  if (load.kind === "locked") {
    return <PosLockGate name={info.staff.name} username={info.staff.username} />;
  }
  const side = (await cookies()).get(SIDE_COOKIE)?.value === "checkout" ? "checkout" : "order";
  const { url, publishableKey } = readSupabasePublicEnv();
  const items = load.catalogue.items.map((item) => ({
    ...item,
    // JSON from the database gives null for an empty list.
    category_ids: item.category_ids ?? [],
    variants: item.variants ?? [],
    modifier_groups: (item.modifier_groups ?? []).map((g) => ({ ...g, options: g.options ?? [] })),
    image_url: productImageUrl(item.image_path),
  }));
  return (
    <PosRegister
      info={info}
      initialDivision={division}
      initialSide={side}
      catalogue={{ items, categories: load.catalogue.categories ?? [] }}
      live={{ url, publishableKey, topics: info.outlets.map((o) => `outlet:${o.id}`) }}
    />
  );
}
