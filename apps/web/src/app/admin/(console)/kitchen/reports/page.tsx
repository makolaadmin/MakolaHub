import type { Metadata } from "next";
import { ReportsPage } from "../../_division/reports";

export const metadata: Metadata = { title: "Reports · Makola Admin" };

export default function Page({ searchParams }: PageProps<"/admin/kitchen/reports">) {
  return ReportsPage({ division: "kitchen", searchParams });
}
