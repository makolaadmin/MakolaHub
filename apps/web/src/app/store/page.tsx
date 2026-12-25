import type { Metadata } from "next";
import { AllGroceries } from "@/components/store/AllGroceries";

export const metadata: Metadata = { title: "Makola Store | African groceries in Houston" };

/** The Store's main page is the whole shop (ADR-104 §4), the same as /shop. */
export default async function StoreHome({ searchParams }: PageProps<"/store">) {
  return <AllGroceries searchParams={await searchParams} />;
}
