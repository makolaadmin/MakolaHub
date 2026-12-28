import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TabletApp } from "@/components/tablet/TabletApp";
import { forgetTablet } from "@/lib/tablet/actions";
import { readTablet } from "@/lib/tablet/session";
import { StaffCard } from "@/components/staff/StaffCard";
import staff from "@/components/staff/staff.module.css";
import { Button } from "@makola/ui";

export const metadata: Metadata = { title: "Stock tablet · Makola", referrer: "no-referrer" };

/**
 * The stock tablet (ADR-156): no staff session. The tablet is known by its device token, the person
 * at it by their PIN's session, each in its own HttpOnly cookie for this page alone.
 */
export default async function TabletPage() {
  const read = await readTablet();
  if (read.kind === "unpaired") redirect("/tablet/pair");
  if (read.kind === "ready") return <TabletApp initial={read.state} />;
  return (
    <main className={staff.centered}>
      {read.kind === "revoked" ? (
        <StaffCard appLabel="Stock tablet" title="This tablet was disconnected">
          <form action={forgetTablet}>
            <Button type="submit" variant="action" size="lg" fullWidth>
              Pair again
            </Button>
          </form>
        </StaffCard>
      ) : (
        <StaffCard appLabel="Stock tablet" title="Makola can't be reached" lead="Check the internet, then reload." />
      )}
    </main>
  );
}
