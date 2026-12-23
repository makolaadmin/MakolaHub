import { redirect } from "next/navigation";

/** Moved to Devices (ADR-091): old links and bookmarks still arrive. Devices checks access itself. */
export default function MovedPage() {
  redirect("/devices");
}
