import type { Metadata } from "next";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { getVerifiedClaims } from "@makola/auth/server";
import { readDeployment } from "@makola/config";
import { readSupabasePublicEnv } from "@makola/database";
import { productImageUrl } from "@/lib/catalogue/catalogue";
import { loadRegister } from "@/lib/pos/session";
import { PosLockGate } from "@/components/pos/PosLock";
import { PosRegister } from "@/components/pos/PosRegister";
import { PosTillRequired } from "@/components/pos/PosTill";
import { openingSide, SIDE_COOKIE } from "@/components/pos/till-side";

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
  const { context, load } = await loadRegister(typeof raw === "string" ? raw : null);
  const { info } = load;
  if (load.kind === "till") {
    return <PosTillRequired state={info.terminal_state} location={info.location?.name ?? null} />;
  }
  if (load.kind === "locked") {
    return <PosLockGate name={info.staff.name} username={info.staff.username} />;
  }
  // The till's own side (Admin → Devices), or the one the cashier chose since signing in (ADR-097).
  const opensOn = info.terminal?.opens_on ?? "order";
  const session = (await getVerifiedClaims(context.client))?.session_id ?? "";
  const stay = `${opensOn}-${createHash("sha256").update(session).digest("hex").slice(0, 12)}`;
  const side = openingSide((await cookies()).get(SIDE_COOKIE)?.value, stay, opensOn);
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
      stay={stay}
      payCodes={load.payCodes}
      catalogue={{ items, categories: load.catalogue.categories ?? [] }}
      live={{ url, publishableKey, topics: info.outlets.map((o) => `outlet:${o.id}`) }}
      site={readDeployment() === "site"}
    />
  );
}
