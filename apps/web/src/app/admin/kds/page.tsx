import "@makola/ui/tokens/pos.css";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { readSupabasePublicEnv } from "@makola/database";
import { KdsApp } from "@/components/kds/KdsApp";
import { DEVICE_COOKIE, readDeviceBoard } from "@/lib/kds/board";

export const metadata: Metadata = { title: "Display · Makola", referrer: "no-referrer" };

/**
 * A paired Kitchen or Store display (ADR-028, ADR-095, LOCAL_HARDWARE §7.1): no staff session. The
 * screen is identified by its device token in the HttpOnly mk-device cookie.
 */
export default async function KdsPage() {
  const token = (await cookies()).get(DEVICE_COOKIE)?.value;
  if (!token) redirect("/kds/pair");
  const { result } = await readDeviceBoard(token, null);
  const { url, publishableKey } = readSupabasePublicEnv();
  return <KdsApp initial={result} realtime={{ url, publishableKey }} />;
}
