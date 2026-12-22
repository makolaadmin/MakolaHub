import { redirect } from "next/navigation";

/**
 * The staff-mode board in Admin is retired (ADR-059): Admin configures Kitchen
 * displays, and the board runs only on a paired screen. Old links land on setup.
 */
export default function RetiredStaffKdsPage() {
  redirect("/kitchen/displays");
}
